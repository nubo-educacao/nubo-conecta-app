/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import MatchOnboardingForm from '@/components/match/MatchOnboardingForm';
import { getUserOnboardingData } from '@/services/profileService';
import { getNuboPrefillOffer, respondNuboPrefill } from '@/services/nuboPrefillService';

vi.mock('@/services/profileService', () => ({
  saveUserData: vi.fn(),
  saveUserIncome: vi.fn(),
  saveUserEnemScore: vi.fn(),
  saveUserPreferences: vi.fn(),
  markOnboardingComplete: vi.fn(),
  getUserOnboardingData: vi.fn(),
}));
vi.mock('@/services/matchService', () => ({ generateMatch: vi.fn(), generateMatchAsync: vi.fn(), getMatchStatus: vi.fn() }));
vi.mock('@/lib/availableCategories', () => ({ fetchAvailableCategories: vi.fn().mockResolvedValue([]) }));
vi.mock('@/services/nuboPrefillService', () => ({ getNuboPrefillOffer: vi.fn(), respondNuboPrefill: vi.fn() }));

const loadProfile = vi.mocked(getUserOnboardingData);
const getOffer = vi.mocked(getNuboPrefillOffer);
const respond = vi.mocked(respondNuboPrefill);
const DATA = { full_name: 'Maria Souza', birth_date: '2005-03-10', education: 'Ensino Médio Completo', school_type: 'Escola pública' };
const ALL = ['full_name', 'birth_date', 'education', 'school_type'] as const;

const renderForm = () => render(<MatchOnboardingForm userId="u1" onComplete={vi.fn()} />);
const formReady = () => screen.findByLabelText(/Nome Completo/i);

describe('Modal de dados do aluno Nubo no cadastro', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadProfile.mockResolvedValue({} as never);
    getOffer.mockResolvedValue([...ALL]);
    respond.mockResolvedValue(DATA);
  });

  it('não abre para quem não está na lista', async () => {
    getOffer.mockResolvedValue([]);
    renderForm();
    await formReady();
    await waitFor(() => expect(getOffer).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('diz quais dados existem e só busca os valores no aceite', async () => {
    renderForm();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('nome completo, data de nascimento, escolaridade e tipo de escola');
    expect(respond).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Usar meus dados'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(respond).toHaveBeenCalledWith(true);
    expect(screen.getByLabelText(/Nome Completo/i)).toHaveValue('Maria Souza');
    expect(screen.getByLabelText(/Data de Nascimento/i)).toHaveValue('2005-03-10');
    expect(screen.getByLabelText(/Escolaridade/i)).toHaveValue('Ensino Médio Completo');
    expect(screen.getByDisplayValue('Escola pública')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nome Completo/i), { target: { value: 'Maria S. Lima' } });
    expect(screen.getByLabelText(/Nome Completo/i)).toHaveValue('Maria S. Lima');
  });

  it('preserva o que a pessoa já tinha salvo e só cita o que falta', async () => {
    loadProfile.mockResolvedValue({ profile: { full_name: 'Nome Salvo', education: 'Ensino Superior Completo' } } as never);
    renderForm();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).not.toHaveTextContent('nome completo');
    fireEvent.click(screen.getByText('Usar meus dados'));
    await waitFor(() => expect(screen.getByLabelText(/Data de Nascimento/i)).toHaveValue('2005-03-10'));
    expect(screen.getByLabelText(/Nome Completo/i)).toHaveValue('Nome Salvo');
    expect(screen.getByLabelText(/Escolaridade/i)).toHaveValue('Ensino Superior Completo');
  });

  it('não abre quando o perfil já tem tudo que a lista oferece', async () => {
    loadProfile.mockResolvedValue({ profile: { ...DATA } } as never);
    renderForm();
    await formReady();
    await waitFor(() => expect(getOffer).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('registra a recusa e segue com o formulário vazio', async () => {
    respond.mockResolvedValue(null);
    renderForm();
    fireEvent.click(await screen.findByText('Prefiro preencher'));
    expect(respond).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Nome Completo/i)).toHaveValue('');
  });

  it('fechar ou apertar Esc não conta como recusa', async () => {
    const { unmount } = renderForm();
    fireEvent.click(await screen.findByLabelText('Fechar'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();
    renderForm();
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(respond).not.toHaveBeenCalled();
  });

  it('erro na consulta não impede o cadastro; erro no aceite permite seguir', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    getOffer.mockRejectedValueOnce(new Error('fora do ar'));
    const { unmount } = renderForm();
    await formReady();
    await waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    respond.mockRejectedValueOnce(new Error('fora do ar'));
    renderForm();
    fireEvent.click(await screen.findByText('Usar meus dados'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível buscar');
    fireEvent.click(screen.getByText('Prefiro preencher'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
