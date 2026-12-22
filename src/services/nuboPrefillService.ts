// Dados da lista de alunos Nubo para adiantar o cadastro (NUB-RD-99).
// As RPCs usam auth.uid() e o telefone confirmado por OTP; o app não envia telefone.

import { supabase } from '@/lib/supabase';

export const PREFILL_FIELDS = ['full_name', 'birth_date', 'education', 'school_type'] as const;
export type PrefillField = (typeof PREFILL_FIELDS)[number];
export type PrefillData = Partial<Record<PrefillField, string>>;

// Mude ao alterar o texto da NuboPrefillModal: fica registrado junto com a resposta.
export const PREFILL_TEXT_VERSION = '2026-12-22';

/** Campos que a Nubo tem para esta pessoa, sem os valores. Vazio = não oferecer. */
export async function getNuboPrefillOffer(): Promise<PrefillField[]> {
  const { data, error } = await supabase.rpc('get_my_nubo_prefill_offer');
  if (error) throw new Error(`getNuboPrefillOffer: ${error.message}`);
  const fields: unknown = data?.fields;
  return Array.isArray(fields) ? PREFILL_FIELDS.filter((f) => fields.includes(f)) : [];
}

/** Registra a resposta. No aceite devolve os valores; null se a oferta não valer mais. */
export async function respondNuboPrefill(accept: boolean): Promise<PrefillData | null> {
  const { data, error } = await supabase.rpc('respond_my_nubo_prefill', {
    p_accept: accept,
    p_text_version: PREFILL_TEXT_VERSION,
  });
  if (error) throw new Error(`respondNuboPrefill: ${error.message}`);
  return (data as PrefillData | null) ?? null;
}
