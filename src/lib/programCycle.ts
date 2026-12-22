// De qual ciclo do MEC vêm as notas de corte e as vagas exibidas (NUB-SUP-98).

import type { SupabaseClient } from '@supabase/supabase-js';
import type { IUnifiedOpportunity } from '@/types/opportunities';

export interface ProgramCycle {
  id: string;
  type: string;
  cycle_year: number;
  cycle_semester: string;
  status?: string | null;
  prev_program_id?: string | null;
  cutoff_source_program_id?: string | null;
  vacancies_source_program_id?: string | null;
}

export const cycleLabel = (p: Pick<ProgramCycle, 'cycle_year' | 'cycle_semester'>): string =>
  `${p.cycle_year}.${p.cycle_semester}`;

/**
 * Ciclo (ex.: "2026.1") de onde o dado foi clonado, ou undefined se é do próprio ciclo.
 * Enquanto a migration 20261222193316 não estiver no banco a coluna não existe, e vale
 * prev_program_id, como antes.
 */
export function inheritedCycle(
  program: ProgramCycle,
  programs: ProgramCycle[],
  data: 'cutoff' | 'vacancies',
): string | undefined {
  const recorded = data === 'cutoff' ? program.cutoff_source_program_id : program.vacancies_source_program_id;
  const sourceId = recorded === undefined ? program.prev_program_id : recorded;
  const source = sourceId ? programs.find((p) => p.id === sourceId) : undefined;
  return source && cycleLabel(source);
}

type CatalogCard = Pick<
  IUnifiedOpportunity,
  'type' | 'min_cutoff_score_current' | 'max_cutoff_score_current' | 'min_cutoff_score_prev' | 'max_cutoff_score_prev'
>;

/**
 * Ciclo da nota mostrada no card do catálogo. A v_unified_opportunities só traz o programa
 * não inativo de cada tipo; sem exatamente um, não dá para afirmar o ciclo.
 */
export function cardCutoffCycle(opp: CatalogCard, programs: ProgramCycle[]): string | undefined {
  const active = programs.filter((p) => p.type === opp.type && p.status !== 'inactive');
  if (active.length !== 1) return undefined;
  if (opp.min_cutoff_score_current != null || opp.max_cutoff_score_current != null) {
    return inheritedCycle(active[0], programs, 'cutoff') ?? cycleLabel(active[0]);
  }
  // A view guarda a nota anterior por ano, sem o semestre.
  if (opp.min_cutoff_score_prev != null || opp.max_cutoff_score_prev != null) return String(active[0].cycle_year - 1);
  return undefined;
}

/** Para telas que montam os cards direto da view. Se a consulta falhar, o card fica sem o ciclo. */
export async function withCutoffCycle<T extends CatalogCard>(
  supabase: Pick<SupabaseClient, 'from'>,
  opportunities: T[],
): Promise<(T & { cutoff_cycle?: string })[]> {
  if (!opportunities.some((o) => o.type === 'sisu' || o.type === 'prouni')) return opportunities;
  // '*' porque as colunas de origem podem ainda não existir no banco.
  const { data } = await supabase.from('programs').select('*').in('type', ['sisu', 'prouni']);
  return opportunities.map((o) => ({ ...o, cutoff_cycle: cardCutoffCycle(o, (data ?? []) as ProgramCycle[]) }));
}
