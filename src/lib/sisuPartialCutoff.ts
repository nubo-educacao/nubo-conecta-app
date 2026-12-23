// Nota de corte parcial do SiSU, coletada durante as inscrições (NUB-RD-102, RF-11.9).
// Sempre exibida com fonte e idade: um número velho sem data é pior que nenhum.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface PartialCutoff {
  score: number;
  /** Ex.: "Parcial de hoje, 14h" */
  label: string;
  collectedAt: string;
  source: string;
}

const TZ = 'America/Sao_Paulo';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });

export function partialLabel(collectedAt: string, now: Date = new Date()): string {
  const at = new Date(collectedAt);
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(at))) / 86_400_000);
  const [hour, minute] = at.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).split(':');
  const time = `${Number(hour)}h${minute === '00' ? '' : minute}`;
  if (days <= 0) return `Parcial de hoje, ${time}`;
  if (days === 1) return `Parcial de ontem, ${time}`;
  const date = at.toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
  return `Parcial de ${date}, há ${days} dias`;
}

/** Por opportunities.id. Se a consulta falhar, a página segue com a nota do ciclo. */
export async function getPartialCutoffs(
  supabase: Pick<SupabaseClient, 'rpc'>,
  opportunityIds: string[],
): Promise<Record<string, PartialCutoff>> {
  if (opportunityIds.length === 0) return {};
  const { data, error } = await supabase.rpc('get_sisu_partial_cutoffs', { p_opportunity_ids: opportunityIds });
  if (error) {
    console.error('[getPartialCutoffs]', error.message);
    return {};
  }
  const now = new Date();
  return Object.fromEntries(
    (data as { opportunity_id: string; cutoff_score: number | string; collected_at: string; source: string }[] ?? []).map((r) => [
      r.opportunity_id,
      { score: Number(r.cutoff_score), label: partialLabel(r.collected_at, now), collectedAt: r.collected_at, source: r.source },
    ]),
  );
}

/** Menor e maior parcial do curso, só entre as opções da coleta mais recente, para não misturar dias. */
export function latestPartialRange(
  opportunities: { partial_cutoff?: PartialCutoff }[],
): { min: number; max: number; label: string } | undefined {
  const partials = opportunities.flatMap((o) => (o.partial_cutoff ? [o.partial_cutoff] : []));
  if (partials.length === 0) return undefined;
  const latest = partials.reduce((a, b) => (Date.parse(b.collectedAt) > Date.parse(a.collectedAt) ? b : a));
  const scores = partials.filter((p) => p.collectedAt === latest.collectedAt).map((p) => p.score);
  return { min: Math.min(...scores), max: Math.max(...scores), label: latest.label };
}
