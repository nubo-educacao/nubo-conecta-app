// NUB-RD-102: idade da nota parcial no fuso de Brasília e degradação quando a consulta falha.
import { describe, it, expect, vi } from 'vitest';
import { getPartialCutoffs, latestPartialRange, partialLabel } from '@/lib/sisuPartialCutoff';

const NOW = new Date('2027-01-21T01:30:00Z'); // 20/01, 22h30 em Brasília

describe('partialLabel', () => {
  it.each([
    ['2027-01-20T17:00:00Z', 'Parcial de hoje, 14h'],
    ['2027-01-20T03:05:00Z', 'Parcial de hoje, 0h05'],
    ['2027-01-20T02:59:00Z', 'Parcial de ontem, 23h59'],
    ['2027-01-18T12:30:00Z', 'Parcial de 18/01, há 2 dias'],
  ])('%s → %s', (at, label) => expect(partialLabel(at, NOW)).toBe(label));
});

describe('getPartialCutoffs', () => {
  it('sem opções do SiSU não consulta', async () => {
    const rpc = vi.fn();
    expect(await getPartialCutoffs({ rpc } as never, [])).toEqual({});
    expect(rpc).not.toHaveBeenCalled();
  });
  it('se a consulta falhar, segue sem parcial', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'função não existe' } });
    expect(await getPartialCutoffs({ rpc } as never, ['a'])).toEqual({});
    log.mockRestore();
  });
  it('devolve por opção, com nota numérica e fonte', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ opportunity_id: 'a', cutoff_score: '701.25', collected_at: '2020-01-20T17:00:00Z', source: 'MEC' }], error: null });
    expect((await getPartialCutoffs({ rpc } as never, ['a'])).a).toMatchObject({ score: 701.25, source: 'MEC' });
  });
});

it('latestPartialRange não mistura coletas de dias diferentes', () => {
  const p = (score: number, collectedAt: string, label: string) => ({ partial_cutoff: { score, collectedAt, label, source: 'MEC' } });
  expect(latestPartialRange([{}])).toBeUndefined();
  expect(latestPartialRange([
    p(500, '2027-01-19T17:00:00Z', 'ontem'), p(700, '2027-01-20T17:00:00Z', 'hoje'), p(720, '2027-01-20T17:00:00Z', 'hoje'), {},
  ])).toEqual({ min: 700, max: 720, label: 'hoje' });
});
