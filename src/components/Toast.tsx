import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import type { AppLanguage } from '../shared/types.ts';
import { t } from '../lib/i18n.ts';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  lang: AppLanguage;
  onDismiss: () => void;
}

export function Toast({ toast, lang, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isSuccess = toast.type === 'success';

  return (
    <div
      className="fixed bottom-5 start-5 z-50 flex max-w-sm items-start gap-3 rounded-lg border border-[#E5E1EC] bg-white px-4 py-3 shadow-lg"
      role="status"
      aria-live="polite"
    >
      {isSuccess ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
      )}
      <p className="text-sm font-medium text-[#1E1B2E]">{toast.text}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="ms-1 rounded p-0.5 text-[#766F89] hover:bg-[#F3F1F6] hover:text-[#1E1B2E]"
        aria-label={t(lang, 'إغلاق الإشعار', 'Dismiss notification')}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
