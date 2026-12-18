import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { AppLanguage } from '../shared/types.ts';
import { t } from '../lib/i18n.ts';

interface ConfirmDialogProps {
  open: boolean;
  lang: AppLanguage;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  lang,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#E5E1EC] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E1EC] px-5 py-4">
          <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#1E1B2E]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg p-1.5 text-[#766F89] transition-colors hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
            aria-label={t(lang, 'إغلاق', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm leading-relaxed text-[#534D66]">{message}</p>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E1EC] bg-[#F8F7FA] px-5 py-3.5 rounded-b-xl">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-[#D4CEE0] bg-white px-4 py-2 text-sm font-medium text-[#1E1B2E] transition-colors hover:bg-[#F3F1F6] whitespace-nowrap shrink-0"
          >
            {cancelLabel ?? t(lang, 'إلغاء', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
              danger
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#714B67] hover:bg-[#5C3B54]'
            }`}
          >
            {busy
              ? t(lang, 'جارٍ التنفيذ...', 'Processing...')
              : confirmLabel ?? t(lang, 'تأكيد', 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
