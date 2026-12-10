// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatFAB from '@/components/chat/ChatFAB';
import { ChatVisibilityProvider } from '@/contexts/ChatVisibilityContext';
import type { ChatEvent, ChatRequest } from '@/services/chatService';

const mocks = vi.hoisted(() => ({
  route: '/instituicoes/teste',
  auth: { user: null as { id: string } | null, session: null as { access_token: string } | null, loading: false },
  authModal: vi.fn(),
  stream: vi.fn<(request: ChatRequest, token: string, signal?: AbortSignal) => AsyncGenerator<ChatEvent>>(),
}));

vi.mock('@/services/chatService', () => ({ streamChat: mocks.stream }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...mocks.auth, setShowAuthModal: mocks.authModal }),
}));
vi.mock('@/contexts/ProfileContext', () => ({ useProfile: () => ({ activeProfileId: null }) }));
vi.mock('@/hooks/useConversationStarters', () => ({ useConversationStarters: () => ({ intro_message: '', starters: [] }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          neq: () => ({
            order: async () => ({ data: [{ id: 'history', sender: 'model', content: 'Histórico existente', created_at: '2026-01-01' }], error: null }),
          }),
        }),
      }),
    }),
  },
}));
vi.mock('next/image', () => ({
  default: ({ alt, src, width, height, sizes, className }: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={src} width={width} height={height} sizes={sizes} className={className} />
  ),
}));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.route, useRouter: () => ({ push: vi.fn() }) }));

const offer = 'Conheça a Cloudinha';
const open = 'Abrir Cloudinha';
const dismiss = 'Dispensar convite da Cloudinha';
const close = 'Fechar chat';
const drawer = () => screen.queryByRole('button', { name: close });
const tutorialCalls = () => mocks.stream.mock.calls.filter(([request]) => request.chatInput === 'tutorial');
const respondWith = (...events: ChatEvent[]) => mocks.stream.mockImplementation(async function* () { yield* events; });
const autoOpen: ChatEvent = { type: 'intent_metadata', open_drawer: true, delay_ms: 16_000 };

function authenticate(userId: string, token = 'token-' + userId) {
  mocks.auth = { user: { id: userId }, session: { access_token: token }, loading: false };
}

function chat() {
  return <StrictMode><ChatVisibilityProvider><ChatFAB /></ChatVisibilityProvider></StrictMode>;
}

function defer<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  sessionStorage.clear();
  mocks.route = '/instituicoes/teste';
  mocks.auth = { user: null, session: null, loading: false };
  mocks.authModal.mockReset();
  mocks.stream.mockReset();
  respondWith();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('convite voluntário nas páginas de detalhe', () => {
  const arrivals = ['/instituicoes/teste', '/oportunidades/teste'].flatMap((route) =>
    [false, true].flatMap((authenticated) => [false, true].map((campaign) => ({ route, authenticated, campaign }))),
  );

  it.each(arrivals)('mantém o drawer fechado na chegada em $route (auth=$authenticated, campanha=$campaign)', async ({ route, authenticated, campaign }) => {
    mocks.route = route;
    if (authenticated) authenticate('aluno');
    window.history.replaceState({}, '', route + (campaign ? route.includes('instituicoes') ? '?utm_source=meta' : '?fbclid=test' : ''));
    respondWith({ type: 'text', content: 'Contexto disponível' }, autoOpen);
    await act(async () => { render(chat()); });

    expect(screen.getByRole('button', { name: offer })).toBeVisible();
    expect(drawer()).toBeNull();
    expect(tutorialCalls()).toHaveLength(0);
    expect(mocks.stream.mock.calls.filter(([request]) => request.chatInput === 'page_context')).toHaveLength(authenticated ? 1 : 0);
  });

  it('exibe o ícone oficial no FAB preservando área, proporção e nome acessível', async () => {
    await act(async () => { render(chat()); });
    const fab = screen.getByRole('button', { name: open });
    const icon = fab.querySelector('img');
    expect(fab).toHaveStyle({ width: '52px', height: '52px' });
    expect(fab).toHaveClass('rounded-full', 'bg-nubo-primary-dark', 'hover:scale-105', 'focus-visible:outline');
    expect(icon).toHaveAttribute('src', '/assets/cloudinha-oficial.png');
    expect(icon).toHaveAttribute('width', '1122');
    expect(icon).toHaveAttribute('height', '850');
    expect(icon).toHaveAttribute('sizes', '40px');
    expect(icon).toHaveAttribute('alt', '');
    expect(icon).toHaveClass('aspect-[1122/850]', 'h-auto', 'w-10', 'object-contain');
  });

  it('reexibe o ícone oficial após fechar o chat e mantém o avatar do cabeçalho', async () => {
    await act(async () => { render(chat()); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: open })); });
    const fab = screen.getByRole('button', { name: 'Fechar Cloudinha' });
    expect(fab).toHaveAttribute('aria-expanded', 'true');
    expect(fab.querySelector('img')).toBeNull();
    expect(screen.getByAltText('Cloudinha Avatar')).toHaveAttribute('src', '/assets/cloudinha.jpeg');
    fireEvent.click(drawer()!);
    expect(fab).toHaveAccessibleName(open);
    expect(fab.querySelector('img')).toHaveAttribute('src', '/assets/cloudinha-oficial.png');
  });

  it('espera a autenticação e aplica a proteção também ao page_context', async () => {
    mocks.auth.loading = true;
    respondWith({ type: 'text', content: 'Contexto disponível' }, autoOpen);
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: offer }));
    expect(drawer()).toBeInTheDocument();
    expect(tutorialCalls()).toHaveLength(0);

    authenticate('aluno');
    await act(async () => { view.rerender(chat()); });
    expect(tutorialCalls()).toHaveLength(1);
    expect(tutorialCalls()[0]?.[0]).toMatchObject({ userId: 'aluno', ui_context: { current_page: mocks.route } });
    expect(tutorialCalls()[0]?.[1]).toBe('token-aluno');
    fireEvent.click(drawer()!);
    await act(async () => { view.rerender(chat()); });
    expect(drawer()).toBeNull();
    expect(tutorialCalls()).toHaveLength(1);
  });

  it('dispensa por aba e devolve o foco ao FAB, que continua acessível', async () => {
    const view = render(chat());
    const button = screen.getByRole('button', { name: dismiss });
    button.focus();
    fireEvent.click(button);
    const fab = screen.getByRole('button', { name: open });
    expect(fab).toHaveFocus();
    expect(screen.queryByRole('button', { name: offer })).toBeNull();
    expect(mocks.stream).not.toHaveBeenCalled();
    view.unmount();
    mocks.route = '/oportunidades/segunda';
    render(chat());
    expect(screen.queryByRole('button', { name: offer })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: open }));
    const dialog = await screen.findByRole('dialog', { name: 'Cloudinha' });
    expect(within(dialog).getByRole('button', { name: close })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(drawer()).toBeNull();
    expect(screen.getByRole('button', { name: open })).toHaveFocus();
    expect(tutorialCalls()).toHaveLength(1);
    expect(tutorialCalls()[0]?.[0].userId).toBe('00000000-0000-0000-0000-000000000000');
  });

  it('agrega os fragmentos em uma mensagem e mantém histórico e rascunho durante o stream', async () => {
    const first = defer<void>();
    const last = defer<void>();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      await first.promise;
      yield { type: 'text', content: 'Olá, ' };
      await last.promise;
      yield { type: 'text', content: 'sou a Cloudinha.' };
      yield autoOpen;
    });

    render(chat());
    fireEvent.click(screen.getByRole('button', { name: offer }));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Meu rascunho' } });
    await screen.findByText('Histórico existente');
    await act(async () => first.resolve());
    await waitFor(() => expect(screen.getByText('Olá,')).toBeVisible());
    await act(async () => last.resolve());
    expect(screen.getAllByText('Olá, sou a Cloudinha.')).toHaveLength(1);
    expect(screen.getByText('Histórico existente')).toBeVisible();
    expect(screen.getByRole('textbox')).toBe(input);
    expect(input).toHaveValue('Meu rascunho');

    fireEvent.click(drawer()!);
    fireEvent.click(screen.getByRole('button', { name: open }));
    expect(tutorialCalls()).toHaveLength(1);
    expect(screen.getAllByText('Olá, sou a Cloudinha.')).toHaveLength(1);
    expect(screen.getByRole('textbox')).toHaveValue('Meu rascunho');
  });

  it('respeita o fechamento durante o tutorial e ignora uma resposta de outra sessão', async () => {
    const done = defer<void>();
    authenticate('aluno');
    mocks.stream.mockImplementation(async function* (request: ChatRequest, token) {
      if (request.chatInput !== 'tutorial') return;
      if (token === 'outra-sessao') {
        yield { type: 'text', content: 'Tutorial da nova sessão' };
        return;
      }
      yield { type: 'text', content: 'Primeira sessão' };
      await done.promise;
      yield { type: 'text', content: ' confidencial' };
      yield autoOpen;
    });
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Primeira sessão');
    const oldSignal = tutorialCalls()[0]?.[2];
    fireEvent.click(drawer()!);
    authenticate('aluno', 'outra-sessao');
    view.rerender(chat());
    await act(async () => done.resolve());
    expect(drawer()).toBeNull();
    expect(tutorialCalls()).toHaveLength(1);
    expect(oldSignal?.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: open }));
    await waitFor(() => expect(screen.getByText('Tutorial da nova sessão')).toBeInTheDocument());
    expect(screen.queryByText(/Primeira sessão|confidencial/)).toBeNull();
    expect(tutorialCalls().map(([, token]) => token)).toEqual(['token-aluno', 'outra-sessao']);
  });

  it('ignora metadata tardia após fechar, mesmo sem mudança de autenticação', async () => {
    const done = defer<void>();
    const delivered = vi.fn();
    mocks.stream.mockImplementation(async function* () {
      await done.promise;
      yield { type: 'text', content: 'Tutorial disponível' };
      delivered(autoOpen);
      yield autoOpen;
    });
    render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    fireEvent.click(drawer()!);
    await act(async () => done.resolve());
    expect(delivered).toHaveBeenCalledExactlyOnceWith(autoOpen);
    expect(drawer()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: open }));
    await waitFor(() => expect(screen.getByText('Tutorial disponível')).toBeInTheDocument());
    expect(tutorialCalls()).toHaveLength(1);
  });

  it('invalida texto de page_context já recebido e ignora o fragmento tardio na troca de usuário', async () => {
    const finish = defer<void>();
    const delivered = vi.fn();
    authenticate('aluno-A');
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'page_context' || request.userId !== 'aluno-A') return;
      delivered('first');
      yield { type: 'text', content: 'Fragmento exclusivo de A' };
      await finish.promise;
      delivered('late');
      yield { type: 'text', content: ' fragmento tardio' };
      yield autoOpen;
    });
    const view = render(chat());
    await waitFor(() => expect(delivered).toHaveBeenCalledWith('first'));
    const oldChat = mocks.stream.mock.calls[0][0].sessionId;
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Fragmento exclusivo de A');
    fireEvent.click(drawer()!);
    authenticate('aluno-B');
    await act(async () => view.rerender(chat()));
    await act(async () => finish.resolve());
    expect(delivered).toHaveBeenCalledWith('late');
    expect(drawer()).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(screen.queryByText(/Fragmento exclusivo de A|fragmento tardio/)).toBeNull();
    const current = mocks.stream.mock.calls.find(([request]) => request.userId === 'aluno-B');
    expect(current?.[0].sessionId).not.toBe(oldChat);
  });

  it.each(['login', 'logout'])('limpa conversa e rascunho na transição de %s', async (transition) => {
    if (transition === 'logout') authenticate('aluno');
    const finish = defer<void>();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      yield { type: 'text', content: 'Mensagem da sessão anterior' };
      await finish.promise;
      yield { type: 'text', content: ' resposta tardia' };
    });
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Mensagem da sessão anterior');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Rascunho da sessão anterior' } });
    if (transition === 'login') authenticate('aluno');
    else mocks.auth = { loading: false, user: null, session: null };
    await act(async () => view.rerender(chat()));
    await act(async () => finish.resolve());
    if (!drawer()) fireEvent.click(screen.getByRole('button', { name: open }));
    expect(screen.queryByText(/Mensagem da sessão anterior|resposta tardia/)).toBeNull();
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('retoma o tutorial em andamento após remontagem sem duplicar a chamada ou a mensagem', async () => {
    const finish = defer<void>();
    const delivered = vi.fn();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      delivered('first');
      yield { type: 'text', content: 'Tutorial em' };
      await finish.promise;
      delivered('last');
      yield { type: 'text', content: ' andamento' };
      yield autoOpen;
    });
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Tutorial em');
    expect(delivered).toHaveBeenCalledWith('first');
    view.unmount();
    render(chat());
    expect(drawer()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: open }));
    await act(async () => finish.resolve());
    expect(delivered).toHaveBeenCalledWith('last');
    expect(tutorialCalls()).toHaveLength(1);
    expect(screen.getAllByText('Tutorial em andamento')).toHaveLength(1);
  });

  it('recupera uma solicitação interrompida com uma nova abertura explícita e sem retries automáticos', async () => {
    const delivered = vi.fn();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      const attempt = tutorialCalls().length;
      if (attempt === 1) {
        yield { type: 'text', content: 'Fragmento da tentativa interrompida' };
        delivered('error');
        yield { type: 'error', message: 'Conexão interrompida' };
        return;
      }
      delivered('success');
      yield { type: 'text', content: 'Tutorial recuperado' };
    });
    render(chat());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(delivered).toHaveBeenCalledExactlyOnceWith('error');
    expect(tutorialCalls()).toHaveLength(1);
    expect(screen.queryByText('Fragmento da tentativa interrompida')).toBeNull();
    fireEvent.click(drawer()!);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(delivered).toHaveBeenLastCalledWith('success');
    expect(screen.getAllByText('Tutorial recuperado')).toHaveLength(1);
    fireEvent.click(drawer()!);
    fireEvent.click(screen.getByRole('button', { name: open }));
    expect(tutorialCalls()).toHaveLength(2);
    expect(screen.getAllByText('Tutorial recuperado')).toHaveLength(1);
  });

  it('limita a recuperação a uma nova tentativa por sessão mesmo com várias aberturas', async () => {
    const delivered = vi.fn();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      delivered();
      yield { type: 'error', message: 'Interrompido' };
    });
    render(chat());
    for (let opening = 0; opening < 4; opening += 1) {
      await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
      expect(drawer()).toBeInTheDocument();
      fireEvent.click(drawer()!);
    }
    expect(delivered).toHaveBeenCalledTimes(2);
    expect(tutorialCalls()).toHaveLength(2);
  });

  it.each([[], [{ type: 'error', message: 'Sem conexão' } as ChatEvent]])('preserva a abertura e o login com retorno vazio ou erro do tutorial (%j)', async (...events) => {
    respondWith(...events);
    render(chat());
    fireEvent.click(screen.getByRole('button', { name: offer }));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Quero conversar' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mocks.authModal).toHaveBeenCalledWith(true);
    expect(drawer()).toBeInTheDocument();
  });

  it('mantém o contexto de origem e a abertura de Entender Match', async () => {
    authenticate('aluno');
    mocks.route = '/oportunidades/teste';
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'explain_match') return;
      yield { type: 'text', content: request.ui_context?.page_data?.opportunity_id
        ? 'Explicação do Match'
        : 'Contexto sem interação' };
      yield autoOpen;
    });
    await act(async () => { render(chat()); });
    expect(drawer()).toBeNull();
    await act(async () => {
      window.dispatchEvent(new CustomEvent('cloudinha-intent', { detail: { type: 'explain_match' } }));
    });
    expect(drawer()).toBeNull();
    await act(async () => {
      window.dispatchEvent(new CustomEvent('cloudinha-intent', {
        detail: { type: 'explain_match', source: 'user_action', metadata: { opportunity_id: 'teste' } },
      }));
    });
    expect(drawer()).toBeInTheDocument();
    expect(screen.getAllByText('Explicação do Match')).toHaveLength(1);
    expect(tutorialCalls()).toHaveLength(0);
  });

  it('mantém o tutorial em curso durante a renovação do token da mesma sessão', async () => {
    const finish = defer<void>();
    const token = (exp: number) => 'test.' + btoa(JSON.stringify({ session_id: 'same-session', exp })) + '.test';
    authenticate('aluno', token(1));
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      yield { type: 'text', content: 'Primeiro fragmento' };
      await finish.promise;
      yield { type: 'text', content: ' e continuação' };
    });
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Primeiro fragmento');
    authenticate('aluno', token(2));
    view.rerender(chat());
    await act(async () => finish.resolve());
    expect(screen.getAllByText('Primeiro fragmento e continuação')).toHaveLength(1);
    expect(tutorialCalls()).toHaveLength(1);
  });

  it('mantém o comportamento do tutorial de chegada fora das rotas de detalhe', async () => {
    mocks.route = '/';
    respondWith({ type: 'text', content: 'Tutorial na Home' }, autoOpen);
    render(chat());
    await waitFor(() => expect(drawer()).toBeInTheDocument());
    expect(tutorialCalls()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: offer })).toBeNull();
  });

  it.each([
    { legacy: true, completed: false },
    { legacy: false, completed: true },
    { legacy: true, completed: true },
    { legacy: false, completed: false },
  ])('respeita os marcadores na chegada, navegação e remontagem (legado=$legacy, completo=$completed)', async ({ legacy, completed }) => {
    if (legacy) sessionStorage.setItem('nubo_tutorial_shown', 'true');
    if (completed) sessionStorage.setItem('nubo_tutorial_completed', 'true');
    mocks.route = '/perfil';
    const metadata = vi.fn();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      yield { type: 'text', content: 'Tutorial compatível' };
      metadata(request.ui_context?.current_page);
      yield autoOpen;
    });

    const view = render(chat());
    await act(async () => {});
    const automatic = !legacy && !completed;
    expect(tutorialCalls()).toHaveLength(automatic ? 1 : 0);
    expect(metadata).toHaveBeenCalledTimes(automatic ? 1 : 0);
    if (automatic) {
      expect(drawer()).toBeInTheDocument();
      fireEvent.click(drawer()!);
    } else {
      expect(drawer()).toBeNull();
      if (!completed) expect(sessionStorage.getItem('nubo_tutorial_completed')).toBeNull();
    }

    mocks.route = '/instituicoes/teste';
    await act(async () => view.rerender(chat()));
    expect(drawer()).toBeNull();
    expect(tutorialCalls()).toHaveLength(automatic ? 1 : 0);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(drawer()).toBeInTheDocument();
    if (legacy && !completed) {
      expect(metadata).toHaveBeenCalledExactlyOnceWith('/instituicoes/teste');
      expect(screen.getAllByText('Tutorial compatível')).toHaveLength(1);
    }
    expect(tutorialCalls()).toHaveLength(completed ? 0 : 1);
    expect(sessionStorage.getItem('nubo_tutorial_completed')).toBe('true');

    view.unmount();
    authenticate('aluno');
    mocks.route = '/perfil';
    await act(async () => { render(chat()); });
    expect(drawer()).toBeNull();
    expect(screen.queryByText('Tutorial compatível')).toBeNull();
    expect(tutorialCalls()).toHaveLength(completed ? 0 : 1);
  });

  it('permite recuperar um tutorial interrompido apenas por uma ação explícita com o marcador legado', async () => {
    sessionStorage.setItem('nubo_tutorial_shown', 'true');
    const events = vi.fn();
    mocks.stream.mockImplementation(async function* (request: ChatRequest) {
      if (request.chatInput !== 'tutorial') return;
      if (tutorialCalls().length === 1) {
        yield { type: 'text', content: 'Fragmento interrompido' };
        events('erro');
        yield { type: 'error', message: 'Interrompido' };
      } else {
        events('resposta');
        yield { type: 'text', content: 'Tutorial recuperado após atualização' };
      }
    });
    const view = render(chat());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(events).toHaveBeenCalledExactlyOnceWith('erro');
    expect(sessionStorage.getItem('nubo_tutorial_completed')).toBeNull();
    expect(screen.queryByText('Fragmento interrompido')).toBeNull();
    view.unmount();

    mocks.route = '/perfil';
    authenticate('aluno');
    const next = render(chat());
    await act(async () => {});
    expect(drawer()).toBeNull();
    expect(tutorialCalls()).toHaveLength(1);
    mocks.route = '/oportunidades/teste';
    await act(async () => next.rerender(chat()));
    expect(tutorialCalls()).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: open })));
    expect(events.mock.calls).toEqual([['erro'], ['resposta']]);
    expect(tutorialCalls()).toHaveLength(2);
    expect(screen.getAllByText('Tutorial recuperado após atualização')).toHaveLength(1);
    expect(sessionStorage.getItem('nubo_tutorial_completed')).toBe('true');
  });

  it('persiste a supressão automática da aba quando a primeira solicitação é interrompida', async () => {
    mocks.route = '/perfil';
    respondWith({ type: 'error', message: 'Interrompido' });
    const view = render(chat());
    await act(async () => {});
    expect(tutorialCalls()).toHaveLength(1);
    expect(sessionStorage.getItem('nubo_tutorial_shown')).toBe('true');
    expect(sessionStorage.getItem('nubo_tutorial_completed')).toBeNull();
    view.unmount();
    authenticate('aluno');
    await act(async () => { render(chat()); });
    expect(tutorialCalls()).toHaveLength(1);
    expect(drawer()).toBeNull();
  });

  it('abre o chat e evita repetir o tutorial em remontagem com sessionStorage indisponível', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    respondWith({ type: 'text', content: 'Tutorial sem storage' });
    const view = render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    await screen.findByText('Tutorial sem storage');
    view.unmount();
    render(chat());
    fireEvent.click(screen.getByRole('button', { name: open }));
    expect(drawer()).toBeInTheDocument();
    expect(tutorialCalls()).toHaveLength(1);
  });
});
