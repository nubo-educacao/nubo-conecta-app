// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChatEvent } from '@/services/chatService';

const simulated = vi.hoisted(() => ({
  pathname: '/instituicoes/teste',
  release: undefined as undefined | ((event: ChatEvent) => void),
  calls: [] as Array<{ chatInput: string; userId: string }>,
  delivered: [] as ChatEvent[],
  user: null as { id: string } | null,
}));
vi.mock('@/services/chatService', () => ({
  streamChat: vi.fn(async function* (request: { chatInput: string; userId: string }) {
    simulated.calls.push(request);
    const event = await new Promise<ChatEvent>((resolve) => { simulated.release = resolve; });
    yield { type: 'text', content: 'Ola! Eu sou a Cloudinha.' };
    simulated.delivered.push(event);
    yield event;
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: simulated.user,
    session: simulated.user ? { access_token: 'mock-token' } : null,
    setShowAuthModal: vi.fn(),
  }),
}));
vi.mock('@/contexts/ProfileContext', () => ({ useProfile: () => ({ activeProfileId: null }) }));
vi.mock('@/hooks/useConversationStarters', () => ({
  useConversationStarters: () => ({ intro_message: '', starters: [] }),
}));
vi.mock('@/hooks/useChat', () => ({
  useChat: ({ initialMessages }: { initialMessages: unknown[] }) => ({
    messages: initialMessages, isStreaming: false, activeTool: null, suggestions: [], sendMessage: vi.fn(),
  }),
}));
vi.mock('next/image', () => ({ default: ({ alt }: { alt: string }) => <span>{alt}</span> }));
vi.mock('next/navigation', () => ({
  usePathname: () => simulated.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

import ChatFAB from '@/components/chat/ChatFAB';
import { ChatVisibilityProvider } from '@/contexts/ChatVisibilityContext';

beforeEach(() => {
  sessionStorage.clear();
  simulated.pathname = '/instituicoes/teste';
  simulated.calls = [];
  simulated.delivered = [];
  simulated.user = null;
  simulated.release = undefined;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState({}, '', '/instituicoes/teste?utm_source=meta');
});
afterEach(cleanup);

it('makes no automatic tutorial request on an anonymous campaign landing', async () => {
  render(<ChatVisibilityProvider><ChatFAB /></ChatVisibilityProvider>);
  expect(screen.getByRole('button', { name: 'Abrir Cloudinha' })).toBeTruthy();
  await act(async () => {});
  expect(simulated.calls).toEqual([]);
  expect(simulated.delivered).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Fechar chat' })).toBeNull();
});

it('keeps an authenticated campaign landing unobstructed after passive metadata is delivered', async () => {
  simulated.user = { id: 'mock-user' };
  const metadata: ChatEvent = { type: 'intent_metadata', open_drawer: true, delay_ms: 16000 };
  render(<ChatVisibilityProvider><ChatFAB /></ChatVisibilityProvider>);
  await waitFor(() => expect(simulated.release).toBeDefined());
  expect(simulated.calls.map((call) => call.chatInput)).toEqual(['page_context']);
  await act(async () => { simulated.release!(metadata); });
  expect(simulated.delivered).toEqual([metadata]);
  expect(screen.queryByRole('button', { name: 'Fechar chat' })).toBeNull();
});

it('shows an unread badge without opening when backend requests pulsation only', async () => {
  simulated.pathname = '/';
  render(<ChatVisibilityProvider><ChatFAB /></ChatVisibilityProvider>);
  await waitFor(() => expect(simulated.release).toBeDefined());
  const metadata: ChatEvent = { type: 'intent_metadata', open_drawer: false, pulsate: true };
  await act(async () => { simulated.release!(metadata); });
  expect(simulated.delivered).toEqual([metadata]);
  await waitFor(() => expect(screen.getByLabelText('1 mensagens não lidas')).toBeTruthy());
  expect(screen.queryByRole('button', { name: 'Fechar chat' })).toBeNull();
});
