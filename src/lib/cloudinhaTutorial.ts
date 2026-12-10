import { streamChat, type ChatEvent, type ChatMessage, type ChatRequest } from '@/services/chatService';

type TutorialState =
  | { phase: 'idle' | 'interrupted'; message: null }
  | { phase: 'receiving'; message: ChatMessage | null }
  | { phase: 'received'; message: ChatMessage };

const initialState: TutorialState = { phase: 'idle', message: null };
let activeSession = '';
let snapshot: { sessionId: string; state: TutorialState } = { sessionId: '', state: initialState };
let controller: AbortController | null = null;
let attempts = 0;
const listeners = new Set<() => void>();

function publish(state: TutorialState) {
  snapshot = { sessionId: activeSession, state };
  listeners.forEach((notify) => notify());
}

export function activateCloudinhaTutorial(sessionId: string) {
  if (activeSession === sessionId) return;
  controller?.abort();
  controller = null;
  activeSession = sessionId;
  attempts = 0;
  publish(initialState);
}

export function subscribeToCloudinhaTutorial(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function getCloudinhaTutorial() {
  return snapshot;
}

const serverSnapshot = { sessionId: '', state: initialState };
export function getServerCloudinhaTutorial() {
  return serverSnapshot;
}

interface TutorialOptions {
  allowRetry: boolean;
  onReceived: () => void;
  onFirstText?: () => void;
  onMetadata?: (event: ChatEvent) => void;
}

// The session owns the stream, so a component remount can subscribe to its existing result.
export async function requestCloudinhaTutorial(request: ChatRequest, token: string, options: TutorialOptions) {
  const { sessionId } = request;
  if (activeSession !== sessionId || controller || snapshot.state.phase === 'received') return;
  if (attempts >= 2 || (attempts > 0 && !options.allowRetry)) return;

  attempts += 1;
  const attempt = new AbortController();
  controller = attempt;
  publish({ phase: 'receiving', message: null });
  const message: ChatMessage = {
    id: crypto.randomUUID(), sender: 'model', content: '', timestamp: new Date(),
  };
  let failed = false;
  try {
    for await (const event of streamChat(request, token, attempt.signal)) {
      if (controller !== attempt) return;
      if (event.type === 'error') {
        failed = true;
        break;
      }
      if (event.type === 'text' && event.content) {
        const firstText = !message.content;
        message.content += event.content;
        publish({ phase: 'receiving', message: { ...message } });
        if (firstText) options.onFirstText?.();
      }
      if (event.type === 'intent_metadata') options.onMetadata?.(event);
    }
  } catch {
    failed = true;
  } finally {
    if (controller === attempt) {
      controller = null;
      if (!failed && message.content.trim()) {
        options.onReceived();
        publish({ phase: 'received', message });
      } else {
        publish({ phase: 'interrupted', message: null });
      }
    }
  }
}
