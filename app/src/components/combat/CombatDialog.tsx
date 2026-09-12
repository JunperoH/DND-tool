import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { combatButton } from './styles';

export function CombatDialog({ title, closeLabel, onClose, children }: { title: string; closeLabel: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { dialog?.close(); }; }, []);
  return <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className="combat-dialog fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl border border-[#b9b3a9] bg-[#fffdfa] p-0 text-[#242320] shadow-2xl backdrop:bg-[#171717]/55">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[#d6d0c7] bg-[#fffdfa] px-5 py-3">
      <h2 className="text-lg font-bold [overflow-wrap:anywhere]">{title}</h2>
      <button type="button" className={`${combatButton} min-w-11 border-transparent px-2`} aria-label={closeLabel} onClick={onClose}><X className="size-5" /></button>
    </div>
    <div className="space-y-5 p-5">{children}</div>
  </dialog>;
}
