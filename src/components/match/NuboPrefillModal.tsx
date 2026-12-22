'use client';

// Modal que oferece aproveitar os dados da lista de alunos Nubo (NUB-RD-99).
// Bottom sheet no celular, centralizada no desktop. Só diz quais campos existem:
// os valores chegam depois do aceite. Mudou o texto? Atualize PREFILL_TEXT_VERSION.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { respondNuboPrefill, type PrefillData, type PrefillField } from '@/services/nuboPrefillService';

const FIELD_LABELS: Record<PrefillField, string> = {
  full_name: 'nome completo',
  birth_date: 'data de nascimento',
  education: 'escolaridade',
  school_type: 'tipo de escola',
};

const listFormat = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

interface NuboPrefillModalProps {
  fields: PrefillField[];
  onAccept: (data: PrefillData) => void;
  /** Recusou, fechou ou a oferta deixou de valer: segue no preenchimento manual. */
  onDismiss: () => void;
}

export default function NuboPrefillModal({ fields, onAccept, onDismiss }: NuboPrefillModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    acceptRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) onDismiss();
    if (e.key !== 'Tab') return;
    const buttons = [...(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    if (buttons.length === 0) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const accept = async () => {
    setBusy(true);
    setError(false);
    try {
      const data = await respondNuboPrefill(true);
      if (data) onAccept(data);
      else onDismiss();
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  const decline = () => {
    // A recusa não pode prender ninguém: se o registro falhar, a pergunta volta outro dia.
    respondNuboPrefill(false).catch(() => {});
    onDismiss();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-end md:items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onDismiss(); }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nubo-prefill-title"
        aria-describedby="nubo-prefill-text"
        className="relative w-full md:w-[440px] rounded-t-3xl md:rounded-3xl bg-white px-6 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pb-6 shadow-2xl"
        style={{ fontFamily: 'Montserrat, sans-serif' }}
      >
        <button
          type="button"
          onClick={onDismiss}
          disabled={busy}
          aria-label="Fechar"
          className="absolute top-4 right-4 flex items-center justify-center w-9 h-9 rounded-xl text-[#707A7E] hover:bg-black/5 transition-colors"
        >
          <X size={18} />
        </button>

        <h2 id="nubo-prefill-title" className="pr-10 text-lg font-bold text-[#024F86]">
          Você já é aluno Nubo?
        </h2>
        <div id="nubo-prefill-text" className="mt-3 space-y-3 text-[14px] leading-relaxed text-[#3A424E]">
          <p>
            Seu telefone está na lista de alunos da Nubo. Podemos usar os dados que já temos para
            adiantar seu cadastro: {listFormat.format(fields.map((f) => FIELD_LABELS[f]))}.
          </p>
          <p>Você confere e pode mudar tudo antes de salvar.</p>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-[13px] text-red-600">
            Não foi possível buscar seus dados. Tente de novo ou preencha você mesmo.
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2">
          <button
            ref={acceptRef}
            type="button"
            onClick={accept}
            disabled={busy}
            className="flex items-center justify-center gap-2 w-full rounded-2xl bg-[#3092bb] py-3 text-[14px] font-bold text-white hover:bg-[#024F86] disabled:opacity-60 transition-colors"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            Usar meus dados
          </button>
          <button
            type="button"
            onClick={decline}
            disabled={busy}
            className="w-full rounded-2xl py-3 text-[14px] font-bold text-[#3092bb] hover:bg-[#E6F4F9] disabled:opacity-60 transition-colors"
          >
            Prefiro preencher
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
