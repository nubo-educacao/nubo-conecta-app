// @vitest-environment jsdom
// NUB-SUP-98: toda nota de corte diz de qual ciclo é.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import OpportunitiesListCard, { type Opportunity } from '@/components/opportunities/OpportunitiesListCard';
import OpportunityCard from '@/components/opportunities/OpportunityCard';
import type { IUnifiedOpportunity } from '@/types/opportunities';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, setShowAuthModal: vi.fn() }) }));
vi.mock('@/contexts/FavoritesContext', () => ({ useFavorites: () => ({ isFavorited: () => false, toggleFavorite: vi.fn() }) }));
vi.mock('@/hooks/useCardView', () => ({ useViewSubject: () => null, useCardView: () => ({ current: null }) }));
vi.mock('@/services/partnersClickService', () => ({ registerPartnerClick: vi.fn() }));

describe.each(['sisu', 'prouni'])('Opções Disponíveis — %s', (type) => {
  const row = (over: Partial<Opportunity> = {}): Opportunity => ({
    id: 'mec_x', shift: 'Noturno', cutoff_score: 700.5, opportunity_type: type, year: 2027, semester: '1', ...over,
  });

  it('nota clonada mostra o ciclo de origem, nunca "final"', () => {
    render(<OpportunitiesListCard opportunities={[row()]} cutoffCycleLabel="2026.1" />);
    expect(screen.getByText('Nota de corte 2026.1')).toBeInTheDocument();
    expect(screen.queryByText(/final/)).not.toBeInTheDocument();
  });
  it('nota do próprio ciclo mostra o ciclo vigente', () => {
    render(<OpportunitiesListCard opportunities={[row()]} />);
    expect(screen.getByText('Nota de corte 2027.1')).toBeInTheDocument();
  });
  it('nota buscada em ciclo mais antigo prevalece sobre a origem do ciclo', () => {
    render(<OpportunitiesListCard opportunities={[row({ cutoff_score_year: 2025, cutoff_score_semester: '2' })]} cutoffCycleLabel="2026.1" />);
    expect(screen.getByText('Nota de corte 2025.2')).toBeInTheDocument();
  });
  it('linha sem nota não atribui ciclo a ela', () => {
    render(<OpportunitiesListCard opportunities={[row(), row({ id: 'mec_y', cutoff_score: null })]} cutoffCycleLabel="2026.1" />);
    expect(screen.getByText('Sem nota de corte')).toBeInTheDocument();
  });
});

describe('Card do catálogo', () => {
  const opp = (over: Partial<IUnifiedOpportunity>) => ({
    id: 'mec_1', title: 'Medicina', institution_name: 'UFX', is_partner: false, type: 'sisu', opportunity_type: 'sisu',
    category: 'public_universities', category_label: '', location: 'Recife', education_level: '', badges: [], created_at: '',
    min_cutoff_score_current: 700, max_cutoff_score_current: 800, ...over,
  }) as IUnifiedOpportunity;

  it('diz o ciclo da nota', () => {
    render(<OpportunityCard opportunity={opp({ cutoff_cycle: '2026.1' })} />);
    expect(screen.getByText('Corte 2026.1: 700.0 a 800.0')).toBeInTheDocument();
  });
  it('sem o ciclo conhecido, não inventa', () => {
    render(<OpportunityCard opportunity={opp({})} />);
    expect(screen.getByText('Corte: 700.0 a 800.0')).toBeInTheDocument();
  });
});
