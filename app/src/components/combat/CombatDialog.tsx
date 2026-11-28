import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';
import { combatButton } from './styles';

export function CombatDialog({ title, closeLabel, onClose, children, variant, initialFocusRef }: { title: string; closeLabel: string; onClose: () => void; children: ReactNode; variant?: 'lookup'; initialFocusRef?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    initialFocusRef?.current?.focus();
    return () => { dialog?.close(); };
  }, [initialFocusRef]);
  return <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className={`combat-dialog fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground  ${variant ? 'v3-lookup-dialog' : ''}`}>
    <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-frame bg-popover px-5 py-3">
      <h2 className="text-lg font-bold [overflow-wrap:anywhere]">{title}</h2>
      <button type="button" className={`${combatButton} min-w-11 px-2`} aria-label={closeLabel} onClick={onClose}><X className="size-5" /></button>
    </div>
    <div className="space-y-5 p-5">{children}</div>
  </dialog>;
}
