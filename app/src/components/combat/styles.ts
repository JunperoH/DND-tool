import { cn } from '../../lib/utils';

export const combatButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[#c9c2b8] bg-[#fffdfa] px-3 text-sm font-semibold text-[#34332f] transition-colors duration-150 hover:border-[#767168] hover:bg-[#f0ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a81f2b] active:bg-[#e5dfd3] disabled:cursor-not-allowed disabled:opacity-40';
export const combatPrimary = cn(combatButton, 'border-[#a81f2b] bg-[#a81f2b] text-[#fffdfa] hover:border-[#851b24] hover:bg-[#851b24] active:bg-[#721720]');
export const combatInput = 'min-h-11 w-full min-w-0 rounded-md border border-[#8c867c] bg-[#fffdfa] px-3 py-2 text-sm text-[#242320] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a81f2b] disabled:opacity-50';

// Keep focused form controls clear of the sticky sheet tabs and mobile navigation.
export const combatFocusSpacing = '[&_:is(input,select,button,summary)]:scroll-mt-36 [&_:is(input,select,button,summary)]:scroll-mb-24';

