import { cn } from '@/lib/utils';

export const combatButton = 'forge-button min-h-11 min-w-0 px-3 disabled:cursor-not-allowed';
export const combatPrimary = cn(combatButton, 'forge-button--primary');
export const combatInput = 'min-h-11 w-full min-w-0 rounded-sm border border-input bg-recess px-3 py-2 text-sm text-foreground shadow-[inset_0_1px_4px_#0c0a08a6] placeholder:text-muted-foreground disabled:opacity-50';

// Keep focused form controls clear of the sticky sheet tabs and mobile navigation.
export const combatFocusSpacing = '[&_:is(input,select,button,summary)]:scroll-mt-36 [&_:is(input,select,button,summary)]:scroll-mb-24';
