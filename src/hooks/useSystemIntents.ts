'use client';

/**
 * useSystemIntents — Dispara system intents contextuais ao backend da Cloudinha.
 *
 * Em QUALQUER mudança de rota (ou quando auth ficar disponível), envia um
 * system intent "page_context" ao backend. O backend decide (via tabela
 * system_intents no DB) se responde ou não.
 *
 * Quando o backend responde:
 *   - A resposta da Cloudinha (real, gerada pelo LLM) é armazenada como pendingMessage
 *   - O FAB exibe um badge com o contador de mensagens não lidas
 *   - open_drawer só é aceito quando a origem do intent permite abrir o painel
 *   - Se pulsate=true, o FAB exibe animação de pulso
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { streamChat, type ChatMessage } from '@/services/chatService';
import {
  cloudinhaAuthSessionClaim, getCloudinhaSession, readCloudinhaSession,
  TUTORIAL_COMPLETED_KEY, TUTORIAL_STARTED_KEY, writeCloudinhaSession,
} from '@/lib/cloudinhaSession';
import {
  getCloudinhaTutorial, getServerCloudinhaTutorial, requestCloudinhaTutorial, subscribeToCloudinhaTutorial,
} from '@/lib/cloudinhaTutorial';

const ANON_UUID = '00000000-0000-0000-0000-000000000000';
interface Inbox {
  messages: ChatMessage[];
  unread: number;
  priority: boolean;
}
const emptyInbox: Inbox = { messages: [], unread: 0, priority: false };

function isVoluntaryLanding(pathname: string) {
  return /^\/(instituicoes|oportunidades)\/[^/]+\/?$/.test(pathname);
}

function genId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

interface UseSystemIntentsOptions {
  userId: string;
  profileId: string;
  sessionId: string;
  accessToken: string;
  isDrawerOpen: boolean;
  authLoading?: boolean;
}

interface UseSystemIntentsReturn {
  pendingMessages: ChatMessage[];
  unreadCount: number;
  hasPriorityMessage: boolean;
  shouldOpenDrawer: boolean;
  clearDrawerRequest: () => void;
  onDrawerClosed: () => void;
  voluntaryLanding: boolean;
  requestTutorial: () => void;
  tutorialMessage: ChatMessage | null;
}

/**
 * Shared helper to stream a system intent and update state.
 */
async function streamIntent(
  params: Parameters<typeof streamChat>[0],
  token: string,
  {
    isDrawerOpen,
    onMessage,
    requestDrawerOpen,
    onPriority,
    isCurrent,
  }: {
    isDrawerOpen: boolean;
    onMessage: (message: ChatMessage, first: boolean) => void;
    requestDrawerOpen: () => void;
    onPriority: () => void;
    isCurrent: () => boolean;
  }
) {
  const stream = streamChat(params, token);
  const message: ChatMessage = { id: genId(), sender: 'model', content: '', timestamp: new Date() };

  for await (const event of stream) {
    if (!isCurrent()) break;

    if (event.type === 'text' && event.content) {
      const first = !message.content;
      message.content += event.content;
      onMessage({ ...message }, first);
    }

    if (event.type === 'intent_metadata') {
      console.log('[SystemIntent] intent_metadata recebido:', event);
      if (event.open_drawer && !isDrawerOpen) {
        requestDrawerOpen();
      } else if (event.pulsate && !isDrawerOpen) {
        onPriority();
      }
    }
  }
}

export function useSystemIntents({
  userId,
  profileId,
  sessionId,
  accessToken,
  isDrawerOpen,
  authLoading = false,
}: UseSystemIntentsOptions): UseSystemIntentsReturn {
  const pathname = usePathname();
  const voluntaryLanding = isVoluntaryLanding(pathname);
  const sessionKey = cloudinhaAuthSessionClaim(accessToken) ?? accessToken;
  const identity = useMemo(() => ({ userId, sessionKey, sessionId }), [userId, sessionKey, sessionId]);
  const current = useRef({ pathname, identity });
  useLayoutEffect(() => {
    current.current = { pathname, identity };
  }, [pathname, identity]);
  const closeRevision = useRef(0);
  const [inbox, setInbox] = useState<Inbox & { owner: typeof identity }>(() => ({ ...emptyInbox, owner: identity }));
  const visibleInbox = inbox.owner === identity ? inbox : emptyInbox;
  const [openRequest, setOpenRequest] = useState<{ pathname: string; identity: typeof identity } | null>(null);
  const [tutorialIntent, setTutorialIntent] = useState<{ pathname: string; sessionId: string } | null>(null);
  const handledTutorial = useRef<typeof tutorialIntent>(null);
  const legacyEntry = useRef(!voluntaryLanding);
  const legacyDispatched = useRef(false);
  const tutorial = useSyncExternalStore(subscribeToCloudinhaTutorial, getCloudinhaTutorial, getServerCloudinhaTutorial);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const clearDrawerRequest = useCallback(() => setOpenRequest(null), []);
  const onDrawerClosed = useCallback(() => {
    closeRevision.current += 1;
    clearDrawerRequest();
  }, [clearDrawerRequest]);

  const isCurrent = () => mounted.current && current.current.identity === identity;
  const shouldOpenDrawer = openRequest?.pathname === pathname && openRequest.identity === identity;

  function requestPassiveOpen() {
    if (!voluntaryLanding && !isVoluntaryLanding(current.current.pathname)) {
      setOpenRequest(current.current);
    }
  }

  function updateInbox(update: (previous: Inbox) => Inbox) {
    setInbox((previous) => ({
      ...update(previous.owner === identity ? previous : emptyInbox),
      owner: identity,
    }));
  }

  function onMessage(message: ChatMessage, first: boolean) {
    updateInbox((previous) => ({
      ...previous,
      messages: first
        ? [...previous.messages, message]
        : previous.messages.map((old) => old.id === message.id ? message : old),
      unread: first && !isDrawerOpen ? previous.unread + 1 : previous.unread,
    }));
  }

  function onPriority() {
    updateInbox((previous) => ({ ...previous, priority: true }));
  }

  // Rastreia qual rota+userId já foi disparado para evitar duplicatas
  const dispatchedRef = useRef<string>('');

  // Zerar badge e prioridade quando drawer é aberto
  useEffect(() => {
    if (isDrawerOpen) {
      setInbox((previous) => ({ ...previous, unread: 0, priority: false }));
      setOpenRequest(null);
    }
  }, [isDrawerOpen]);

  // Disparar page_context quando pathname OU auth mudam
  useEffect(() => {
    if (!sessionId || !userId || !accessToken) {
      console.log('[SystemIntent] Aguardando auth...', { userId: !!userId, token: !!accessToken });
      return;
    }

    // Chave única: só dispara 1x por rota+usuário
    const dispatchKey = `${sessionId}::${userId}::${pathname}`;
    const cancelled = { current: false };

    async function run() {
      if (cancelled.current || dispatchedRef.current === dispatchKey) return;
      dispatchedRef.current = dispatchKey;
      console.log('[SystemIntent] Disparando page_context para:', pathname);
      try {
        const segments = pathname.split('/').filter(Boolean);
        const resourceId = segments[segments.length - 1] || '';

        await streamIntent(
          {
            chatInput: 'page_context',
            userId,
            active_profile_id: profileId,
            sessionId,
            intent_type: 'system_intent',
            ui_context: {
              current_page: pathname,
              page_data: { opportunity_id: resourceId },
            },
          },
          accessToken,
          {
            isDrawerOpen, onMessage, requestDrawerOpen: requestPassiveOpen,
            onPriority, isCurrent: () => !cancelled.current && isCurrent(),
          }
        );
      } catch (e) {
        console.warn('[SystemIntent] Falha ao disparar page_context:', e);
      }
    }

    queueMicrotask(() => { void run(); });
    return () => { cancelled.current = true; };
  // Intencionalmente inclui userId e accessToken para retentar quando auth carrega
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, userId, accessToken, sessionId]);

  // Escutar CustomEvents do PartnerFormEngine e outros componentes
  // Tipos aceitos: step_change, validation_error, welcome_back, submit, on_error
  useEffect(() => {
    if (!sessionId || !userId || !accessToken) return;

    const handleCloudinhaIntent = async (e: Event) => {
      const { type: intentType, metadata, source } = (e as CustomEvent).detail ?? {};
      if (!intentType || !['step_change', 'validation_error', 'welcome_back', 'submit', 'explain_match', 'phase_updated'].includes(intentType)) return;

      console.log('[SystemIntent] CustomEvent recebido:', intentType, metadata);
      const originalCloseRevision = closeRevision.current;
      const explicit = intentType === 'explain_match' && source === 'user_action';

      try {
        await streamIntent(
          {
            chatInput: intentType,
            userId,
            active_profile_id: profileId,
            sessionId,
            intent_type: 'system_intent',
            ui_context: { current_page: pathname, page_data: metadata ?? {} },
          },
          accessToken,
          {
            isDrawerOpen, onMessage, onPriority,
            isCurrent: () => isCurrent() && current.current.pathname === pathname,
            requestDrawerOpen: () => {
              if (voluntaryLanding ? explicit && closeRevision.current === originalCloseRevision : !isVoluntaryLanding(current.current.pathname)) {
                setOpenRequest({ pathname, identity });
              }
            },
          }
        );
      } catch (err) {
        console.warn('[SystemIntent] Falha ao processar CustomEvent:', err);
      }
    };

    window.addEventListener('cloudinha-intent', handleCloudinhaIntent);
    return () => window.removeEventListener('cloudinha-intent', handleCloudinhaIntent);
  // isDrawerOpen precisa estar nas deps: sem isso, handleCloudinhaIntent fica com um
  // closure "congelado" do valor de isDrawerOpen de quando o efeito rodou pela última
  // vez, e a checagem `!isDrawerOpen` em intent_metadata nunca mais reflete o estado
  // real do drawer (bug: abrir o drawer manualmente uma vez bloqueia open_drawer
  // automático pra sempre nessa rota).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, accessToken, pathname, isDrawerOpen, sessionId]);

  function tutorialRequest(path: string) {
    return {
      chatInput: 'tutorial',
      userId: userId || ANON_UUID,
      active_profile_id: profileId || ANON_UUID,
      sessionId,
      intent_type: 'system_intent' as const,
      ui_context: { current_page: path },
    };
  }

  function markTutorialReceived() {
    writeCloudinhaSession(TUTORIAL_COMPLETED_KEY, 'true');
  }

  // A previous start suppresses automatic entry for the tab; only completion suppresses a voluntary request.
  useEffect(() => {
    if (!legacyEntry.current || legacyDispatched.current || voluntaryLanding || authLoading || !sessionId) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || legacyDispatched.current || getCloudinhaSession()?.id !== sessionId ||
          readCloudinhaSession(TUTORIAL_STARTED_KEY) || readCloudinhaSession(TUTORIAL_COMPLETED_KEY)) return;
      legacyDispatched.current = true;
      writeCloudinhaSession(TUTORIAL_STARTED_KEY, 'true');
      const closeAtStart = closeRevision.current;
      void requestCloudinhaTutorial(tutorialRequest(pathname), accessToken, {
        allowRetry: false,
        onReceived: markTutorialReceived,
        onFirstText: () => {
          if (isCurrent() && !isDrawerOpen) updateInbox((previous) => ({ ...previous, unread: previous.unread + 1 }));
        },
        onMetadata: (event) => {
          if (!isCurrent() || isDrawerOpen || closeRevision.current !== closeAtStart) return;
          if (event.open_drawer) requestPassiveOpen();
          else if (event.pulsate) onPriority();
        },
      });
    });
    return () => { cancelled = true; };
  // Entry must start once for the first resolved chat session.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, sessionId, voluntaryLanding]);

  useEffect(() => {
    if (authLoading || !sessionId || !tutorialIntent || handledTutorial.current === tutorialIntent ||
        getCloudinhaSession()?.id !== sessionId || pathname !== tutorialIntent.pathname ||
        (tutorialIntent.sessionId && tutorialIntent.sessionId !== sessionId)) return;

    handledTutorial.current = tutorialIntent;
    if (readCloudinhaSession(TUTORIAL_COMPLETED_KEY)) return;
    writeCloudinhaSession(TUTORIAL_STARTED_KEY, 'true');
    void requestCloudinhaTutorial(tutorialRequest(pathname), accessToken, {
      allowRetry: true,
      onReceived: markTutorialReceived,
    });
  // The intent is consumed once per gesture, including when auth resolves after the click.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, tutorialIntent, pathname, sessionId, accessToken]);

  return { 
    pendingMessages: visibleInbox.messages,
    unreadCount: visibleInbox.unread,
    hasPriorityMessage: visibleInbox.priority,
    shouldOpenDrawer,
    clearDrawerRequest,
    onDrawerClosed,
    voluntaryLanding,
    requestTutorial: () => setTutorialIntent({ pathname, sessionId }),
    tutorialMessage: tutorial.sessionId === sessionId ? tutorial.state.message : null,
  };
}
