import { activateCloudinhaTutorial } from './cloudinhaTutorial';

const unavailableStorage = new Map<string, string>();

export function readCloudinhaSession(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(key) ?? unavailableStorage.get(key) ?? null;
  } catch {
    return unavailableStorage.get(key) ?? null;
  }
}

export function writeCloudinhaSession(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
    unavailableStorage.delete(key);
  } catch {
    unavailableStorage.set(key, value);
  }
}

export function cloudinhaAuthSessionClaim(accessToken: string): string | null {
  try {
    const payload = accessToken.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    const sessionId: unknown = payload && JSON.parse(atob(payload)).session_id;
    if (typeof sessionId === 'string' && sessionId) return sessionId;
  } catch {
    // An unrecognized token can only be used as an in-memory identity.
  }
  return null;
}

type ChatSession = { scope: string; id: string };
const CHAT_SESSION_KEY = 'nubo_chat_session';
export const TUTORIAL_STARTED_KEY = 'nubo_tutorial_shown';
export const TUTORIAL_COMPLETED_KEY = 'nubo_tutorial_completed';
let activeSession: ChatSession | null = null;
let draft = '';
const listeners = new Set<() => void>();

export function subscribeToCloudinhaSession(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function getCloudinhaSession() {
  return activeSession;
}

export function getServerCloudinhaSession() {
  return null;
}

export function readCloudinhaDraft(sessionId: string) {
  return activeSession?.id === sessionId ? draft : '';
}

export function writeCloudinhaDraft(sessionId: string, value: string) {
  if (activeSession?.id === sessionId) draft = value;
}

export function bindCloudinhaSession(scope: string, owner: string | null) {
  let stored: { id?: string; owner?: string | null } | null = null;
  try {
    stored = JSON.parse(readCloudinhaSession(CHAT_SESSION_KEY) ?? 'null');
  } catch {
    // IDs created before ownership was stored cannot be assigned to the current session.
  }
  if (activeSession?.scope === scope && activeSession.id === stored?.id) return;

  const restored = !activeSession && owner && stored?.owner === owner && stored.id;
  const id = restored || crypto.randomUUID();
  activeSession = { scope, id };
  draft = '';
  writeCloudinhaSession(CHAT_SESSION_KEY, JSON.stringify({ id, owner }));
  activateCloudinhaTutorial(id);
  listeners.forEach((notify) => notify());
}
