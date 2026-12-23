// @vitest-environment jsdom
// NUB-RD-102: a parcial nunca se passa por nota final, e o ciclo anterior continua à vista.
import { it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import OpportunitiesListCard, { type Opportunity } from '@/components/opportunities/OpportunitiesListCard';
import SisuProuniCard from '@/components/opportunities/SisuProuniCard';

vi.mock('@/hooks/useProgram', () => ({ useProgram: () => ({ title: 'SiSU', description: '' }) }));

const partial = { score: 712.34, label: 'Parcial de hoje, 14h', collectedAt: '2027-01-20T17:00:00Z', source: 'MEC (SiSU)' };
const row = (over: Partial<Opportunity> = {}): Opportunity => ({
  id: 'mec_x', shift: 'Noturno', cutoff_score: 700.5, opportunity_type: 'sisu', year: 2027, semester: '1', ...over,
});

it('mostra a parcial com horário e fonte, e a nota anterior com o ciclo dela', () => {
  render(<OpportunitiesListCard cutoffCycleLabel="2026.1" opportunities={[row({ partial_cutoff: partial }), row({ id: 'mec_y' })]} />);
  expect(screen.getByText('712.3')).toBeInTheDocument();
  expect(screen.getByText('Parcial de hoje, 14h')).toBeInTheDocument();
  expect(screen.getByText('2026.1: 700.5')).toBeInTheDocument();
  expect(screen.getByText('Nota de corte 2026.1')).toBeInTheDocument(); // linha sem parcial
  expect(screen.getByText(/não é a nota final.*Fonte: MEC \(SiSU\)/)).toBeInTheDocument();
});

it('curso novo, sem nota anterior, mostra só a parcial', () => {
  render(<OpportunitiesListCard opportunities={[row({ cutoff_score: null, partial_cutoff: partial })]} />);
  expect(screen.getByText('712.3')).toBeInTheDocument();
  expect(screen.queryByText('Sem nota de corte')).not.toBeInTheDocument();
});

it.each(['sisu', 'prouni'])('sem parcial nada muda — %s', (type) => {
  render(<OpportunitiesListCard opportunities={[row({ opportunity_type: type }), row({ id: 'z', opportunity_type: type, cutoff_score: 0 })]} />);
  expect(screen.queryByText(/parcial/i)).not.toBeInTheDocument();
  expect(screen.getByText('700.5')).toBeInTheDocument();
  expect(screen.queryByText('0.0')).not.toBeInTheDocument();
});

it('Métricas do Curso dizem que a nota é parcial e que o resto é do ciclo anterior', () => {
  render(<SisuProuniCard opportunity_type="sisu" min_cutoff_score={700} max_cutoff_score={720} partial_label="Parcial de hoje, 14h" source_cycle_label="2026.1" />);
  expect(screen.getByText('700.0 a 720.0')).toBeInTheDocument();
  expect(screen.getByText('Parcial de hoje, 14h')).toBeInTheDocument();
  expect(screen.getByText(/Demais dados baseados no ciclo 2026\.1/)).toBeInTheDocument();
});
