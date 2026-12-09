'use client';

import { useRef, useEffect, useLayoutEffect, useSyncExternalStore, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import Image from 'next/image';
import ChatDrawer from './ChatDrawer';
import { useSystemIntents } from '@/hooks/useSystemIntents';
import { useAuth } from '@/contexts/AuthContext';
import { useChatVisibility } from '@/contexts/ChatVisibilityContext';
import {
  bindCloudinhaSession, cloudinhaAuthSessionClaim, getCloudinhaSession, getServerCloudinhaSession,
  readCloudinhaSession, subscribeToCloudinhaSession, writeCloudinhaSession,
} from '@/lib/cloudinhaSession';

const INVITE_DISMISSED = 'nubo_cloudinha_invite_dismissed';
const INVITE_CHANGED = 'cloudinha-invite-changed';
const cloudinhaLabels = {
  open: 'Abrir Cloudinha',
  close: 'Fechar Cloudinha',
  invite: 'Conheça a Cloudinha',
  dismiss: 'Dispensar convite da Cloudinha',
};

function subscribeToInvite(onChange: () => void) {
  window.addEventListener(INVITE_CHANGED, onChange);
  return () => window.removeEventListener(INVITE_CHANGED, onChange);
}

function isInviteDismissed() {
  return Boolean(readCloudinhaSession(INVITE_DISMISSED));
}

function hideInvite() {
  writeCloudinhaSession(INVITE_DISMISSED, 'true');
  window.dispatchEvent(new Event(INVITE_CHANGED));
}

export default function ChatFAB() {
  const { user, session, loading } = useAuth();
  const userId = user?.id ?? '';
  const accessToken = session?.access_token ?? '';
  const claim = cloudinhaAuthSessionClaim(accessToken);
  const scope = JSON.stringify([userId, claim ?? accessToken]);
  const owner = userId ? (claim && 'authenticated:' + claim) : 'anonymous';
  const authReady = !loading && Boolean(userId) === Boolean(accessToken);
  const boundSession = useSyncExternalStore(subscribeToCloudinhaSession, getCloudinhaSession, getServerCloudinhaSession);
  useLayoutEffect(() => {
    if (authReady) bindCloudinhaSession(scope, owner);
  }, [scope, owner, authReady]);
  const sessionId = authReady && boundSession?.scope === scope ? boundSession.id : '';
  const inviteDismissed = useSyncExternalStore(subscribeToInvite, isInviteDismissed, () => true);
  const fab = useRef<HTMLButtonElement>(null);

  const { isOpen, setIsOpen } = useChatVisibility();

  const {
    pendingMessages, 
    unreadCount, 
    hasPriorityMessage, 
    shouldOpenDrawer, 
    clearDrawerRequest,
    onDrawerClosed,
    voluntaryLanding,
    requestTutorial,
    tutorialMessage,
  } = useSystemIntents({
    userId,
    profileId: userId,
    sessionId,
    accessToken,
    isDrawerOpen: isOpen,
    authLoading: loading,
  });

  useEffect(() => {
    if (shouldOpenDrawer) {
      setIsOpen(true);
      clearDrawerRequest();
    }
  }, [shouldOpenDrawer, clearDrawerRequest, setIsOpen]);

  function dismissInvite(event: MouseEvent<HTMLButtonElement>) {
    if (document.activeElement === event.currentTarget) fab.current?.focus();
    hideInvite();
  }

  function closeDrawer() {
    onDrawerClosed();
    setIsOpen(false);
    if (voluntaryLanding) fab.current?.focus();
  }

  function openDrawer() {
    setIsOpen(true);
    if (voluntaryLanding) {
      hideInvite();
      requestTutorial();
    }
  }

  function handleToggle() {
    if (isOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  }

  return (
    <>
      {voluntaryLanding && !isOpen && !inviteDismissed && (
        <div
          className="fixed right-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-1 rounded-2xl border border-nubo-line bg-white p-1 text-nubo-primary-dark shadow-md"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 172px)' }}
        >
          <button
            type="button"
            className="min-h-11 rounded-xl px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-nubo-primary-dark"
            onClick={openDrawer}
          >
            {cloudinhaLabels.invite}
          </button>
          <button
            type="button"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-nubo-primary-dark"
            aria-label={cloudinhaLabels.dismiss}
            onClick={dismissInvite}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Background Pulse Animation */}
      {!isOpen && hasPriorityMessage && (
        <div
          className="fixed z-20 pointer-events-none flex items-center justify-center"
          style={{
            bottom: 'calc(env(safe-area-inset-bottom) + 112px)',
            right: '16px',
            width: 52,
            height: 52,
          }}
        >
          <div
            className="absolute w-full h-full rounded-full bg-[#3092bb] animate-ping opacity-75"
            style={{ animationDuration: '3s' }}
          />
          <div
            className="absolute w-full h-full rounded-full bg-[#3092bb] animate-ping opacity-50"
            style={{ animationDuration: '3s', animationDelay: '1.5s' }}
          />
        </div>
      )}

      {/* FAB button */}
      <button
        ref={fab}
        type="button"
        onClick={handleToggle}
        className="fixed z-30 flex items-center justify-center rounded-full shadow-lg transition-all hover:scale-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nubo-primary-dark"
        style={{
          bottom: 'calc(env(safe-area-inset-bottom) + 112px)',
          right: '16px',
          width: 52,
          height: 52,
          background: isOpen
            ? 'rgba(255,255,255,0.9)'
            : 'linear-gradient(135deg, #3092bb 0%, #024F86 100%)',
          border: isOpen ? '2px solid rgba(56,177,228,0.4)' : (!isOpen && hasPriorityMessage ? '2px solid rgba(56,177,228,0.7)' : 'none'),
          boxShadow: !isOpen && hasPriorityMessage
            ? '0 8px 32px rgba(56,177,228,0.55)'
            : '0 8px 24px rgba(2,79,134,0.35)',
        }}
        aria-label={isOpen ? cloudinhaLabels.close : cloudinhaLabels.open}
        aria-expanded={isOpen}
      >
        {isOpen ? (
          <X size={22} style={{ color: '#3092bb' }} />
        ) : (
          <div className="relative w-full h-full rounded-full overflow-hidden">
            <Image
              src="/assets/cloudinha.jpeg"
              alt="Cloudinha"
              fill
              className="object-cover"
            />
          </div>
        )}

        {/* Badge de notificação */}
        {!isOpen && unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 18,
              height: 18,
              borderRadius: 9,
              background: '#ef4444',
              color: 'white',
              fontSize: 10,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 4px',
              border: '2px solid white',
            }}
            aria-label={`${unreadCount} mensagens não lidas`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <ChatDrawer
          key={sessionId || 'pending-auth'}
          onClose={closeDrawer}
          sessionId={sessionId}
          initialMessages={pendingMessages}
          tutorialMessage={tutorialMessage}
          manageFocus={voluntaryLanding}
        />
      )}
    </>
  );
}
