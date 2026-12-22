import { describe, it, expect } from 'vitest';
import { cardCutoffCycle, inheritedCycle, withCutoffCycle, type ProgramCycle } from '@/lib/programCycle';

const source: ProgramCycle = { id: 'a', type: 'sisu', cycle_year: 2026, cycle_semester: '1' };
const target = (over: Partial<ProgramCycle>): ProgramCycle =>
  ({ id: 'b', type: 'sisu', cycle_year: 2027, cycle_semester: '1', prev_program_id: 'a', ...over });
const of = (p: ProgramCycle, data: 'cutoff' | 'vacancies') => inheritedCycle(p, [source, p], data);

describe('inheritedCycle', () => {
  it('ciclo clonado: nota e vagas vêm de 2026.1', () => {
    const p = target({ cutoff_source_program_id: 'a', vacancies_source_program_id: 'a' });
    expect([of(p, 'cutoff'), of(p, 'vacancies')]).toEqual(['2026.1', '2026.1']);
  });
  it('depois da importação real, prev_program_id preenchido não conta', () => {
    const p = target({ cutoff_source_program_id: null, vacancies_source_program_id: null });
    expect([of(p, 'cutoff'), of(p, 'vacancies')]).toEqual([undefined, undefined]);
  });
  it('vagas já importadas e notas ainda clonadas', () => {
    const p = target({ cutoff_source_program_id: 'a', vacancies_source_program_id: null });
    expect([of(p, 'cutoff'), of(p, 'vacancies')]).toEqual(['2026.1', undefined]);
  });
  it('sem a migration, mantém o comportamento por prev_program_id', () => {
    expect(of(target({}), 'cutoff')).toBe('2026.1');
    expect(of(target({ prev_program_id: null }), 'cutoff')).toBeUndefined();
  });
});

describe('cardCutoffCycle', () => {
  const past = { ...source, status: 'inactive' };
  const now = target({ status: 'incoming', cutoff_source_program_id: null });
  const card = { type: 'sisu' as const, min_cutoff_score_current: 700, max_cutoff_score_current: 800 };

  it('nota do ciclo ativo: clonada diz 2026.1, importada diz 2027.1', () => {
    expect(cardCutoffCycle(card, [past, { ...now, cutoff_source_program_id: 'a' }])).toBe('2026.1');
    expect(cardCutoffCycle(card, [past, now])).toBe('2027.1');
  });
  it('ciclo ativo sem nota: usa o ano anterior, que é o que a view mostra', () => {
    expect(cardCutoffCycle({ type: 'sisu', min_cutoff_score_prev: 700 }, [past, now])).toBe('2026');
  });
  it('não afirma o ciclo sem nota, sem programa ativo, com dois ativos ou de outro tipo', () => {
    expect(cardCutoffCycle({ type: 'sisu' }, [past, now])).toBeUndefined();
    expect(cardCutoffCycle(card, [past])).toBeUndefined();
    expect(cardCutoffCycle(card, [{ ...past, status: 'closed' }, now])).toBeUndefined();
    expect(cardCutoffCycle({ ...card, type: 'prouni' }, [past, now])).toBeUndefined();
  });
  it('falha ao ler programs não derruba a tela', async () => {
    const client = { from: () => ({ select: () => ({ in: async () => ({ data: null }) }) }) };
    expect(await withCutoffCycle(client as never, [card])).toEqual([{ ...card, cutoff_cycle: undefined }]);
  });
});
