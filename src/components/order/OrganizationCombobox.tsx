import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, PlusCircle, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { filterOrganizationOptions, type OrganizationOption } from './organizationSearch';

export const OTHER_ORGANIZATION = 'other';

interface OrganizationComboboxProps {
  id: string;
  value: string;
  options: readonly OrganizationOption[];
  onSelect: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  tText: (en: string, bm: string) => string;
}

/**
 * Organization picker: the whole list still scrolls, and a search field on
 * top narrows it by name, address or PETRONAS code. The list opens in the
 * page flow (not as an overlay) so no clipped scroll container can hide it.
 */
export function OrganizationCombobox({
  id, value, options, onSelect, invalid = false, describedBy, tText,
}: OrganizationComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  // The "other" entry is always offered last, whatever was typed.
  const results = useMemo(() => filterOrganizationOptions(options, query), [options, query]);
  const choices = useMemo(() => [...results.map((option) => option.value), OTHER_ORGANIZATION], [results]);
  const selected = options.find((option) => option.value === value);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    setQuery('');
    if (returnFocus) trigger.current?.focus();
  };
  const choose = (next: string) => {
    onSelect(next);
    close(true);
  };
  const openList = () => {
    const current = choices.indexOf(value);
    setActive(current >= 0 ? current : 0);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    search.current?.focus({ preventScroll: true });
    // Bring the search field near the top so results stay above the keyboard.
    // Instant, not smooth: an animated scroll would still be moving the
    // options when the person taps one.
    root.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const outside = (event: PointerEvent) => {
      if (root.current?.contains(event.target as Node)) return;
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // Keep the keyboard's active option visible by scrolling the list only.
  // scrollIntoView would also scroll the page and move options under a finger.
  const keyboardMoved = useRef(false);
  useEffect(() => {
    if (!open || !keyboardMoved.current) return;
    keyboardMoved.current = false;
    const box = list.current;
    const option = box?.querySelector<HTMLElement>('[data-active]');
    if (!box || !option) return;
    if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight;
    }
  }, [active, open]);

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      keyboardMoved.current = true;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (index + step + choices.length) % choices.length);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      keyboardMoved.current = true;
      setActive(event.key === 'Home' ? 0 : choices.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(choices[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const renderOption = (option: OrganizationOption, index: number) => {
    const isSelected = option.value === value;
    return (
      <li
        key={`${option.group}-${option.value}`}
        id={optionId(index)}
        role="option"
        aria-selected={isSelected}
        data-active={index === active || undefined}
        onPointerDown={(event) => event.preventDefault()}
        onPointerMove={() => setActive(index)}
        onClick={() => choose(option.value)}
        className="flex items-center gap-2 py-2.5 px-2.5 my-0.5 rounded-lg cursor-pointer text-left text-deep-forest dark:text-[var(--ui-legacy-white)] data-[active]:bg-amber-500/10 dark:data-[active]:bg-amber-500/15"
      >
        {option.code ? (
          <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">{option.code}</span>
        ) : null}
        <span className="flex flex-col min-w-0 flex-1">
          <span className="font-semibold text-xs sm:text-sm text-stone-900 dark:text-stone-100 leading-snug truncate">{option.title}</span>
          {option.detail ? (
            <span className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5 leading-tight">{option.detail}</span>
          ) : null}
        </span>
        {isSelected ? <Check className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" /> : null}
      </li>
    );
  };

  const panels = results.filter((option) => option.group === 'panel');
  const petronas = results.filter((option) => option.group === 'petronas');
  const otherIndex = choices.length - 1;
  const triggerLabel = value === OTHER_ORGANIZATION
    ? tText('Other Organization (Type Manually)', 'Syarikat Lain (Taip Manual)')
    : selected
      ? [selected.code, selected.title].filter(Boolean).join(' · ')
      : value;

  return (
    <div ref={root} className="scroll-mt-44">
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onClick={() => (open ? close(true) : openList())}
        className="flex w-full h-11 items-center justify-between gap-2 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-950/60 px-3 text-left text-sm font-medium text-deep-forest dark:text-[var(--ui-legacy-white)] shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/25 focus-visible:border-amber-500 aria-[invalid=true]:border-red-500"
      >
        <span className={cn('truncate', !triggerLabel && 'text-muted-foreground')}>
          {triggerLabel || `-- ${tText('Select Organization', 'Pilih Jabatan')} --`}
        </span>
        <ChevronDown className={cn('w-4 h-4 shrink-0 opacity-60 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open ? (
        <div className="mt-1.5 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-900 shadow-2xl p-1.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <input
              ref={search}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={optionId(active)}
              aria-label={tText('Search organizations', 'Cari organisasi')}
              placeholder={tText('Type a name or company code', 'Taip nama atau kod syarikat')}
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setActive(0); if (list.current) list.current.scrollTop = 0; }}
              onKeyDown={onSearchKey}
              className="w-full h-11 rounded-lg border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-stone-950/60 pl-9 pr-10 text-base sm:text-sm text-deep-forest dark:text-[var(--ui-legacy-white)] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                aria-label={tText('Clear search', 'Kosongkan carian')}
                onClick={() => { setQuery(''); setActive(0); search.current?.focus(); }}
                className="absolute right-1 top-1/2 -translate-y-1/2 grid place-items-center w-9 h-9 rounded-md text-muted-foreground hover:bg-amber-500/10"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <ul ref={list} id={listId} role="listbox" aria-label={tText('Organizations', 'Organisasi')} className="relative max-h-72 overflow-y-auto overscroll-contain mt-1.5">
            {panels.length > 0 ? (
              <li role="presentation" className="px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {tText('Select Registered Panel / Agency', 'Pilih Panel / Agensi Berdaftar')}
              </li>
            ) : null}
            {panels.map((option) => renderOption(option, results.indexOf(option)))}
            {petronas.length > 0 ? (
              <li role="presentation" className="px-2.5 py-1.5 mt-1 border-t border-stone-100 dark:border-stone-800/70 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {tText('PETRONAS Group Entities', 'Entiti Kumpulan PETRONAS')}
              </li>
            ) : null}
            {petronas.map((option) => renderOption(option, results.indexOf(option)))}
            {results.length === 0 ? (
              <li role="presentation" className="px-2.5 py-3 text-sm text-muted-foreground" aria-live="polite">
                {tText('No organization matches. Choose “Other” to type it.', 'Tiada organisasi sepadan. Pilih “Lain” untuk menaipnya.')}
              </li>
            ) : null}
            <li
              id={optionId(otherIndex)}
              role="option"
              aria-selected={value === OTHER_ORGANIZATION}
              data-active={active === otherIndex || undefined}
              onPointerDown={(event) => event.preventDefault()}
              onPointerMove={() => setActive(otherIndex)}
              onClick={() => choose(OTHER_ORGANIZATION)}
              className="flex items-center gap-2 mt-1 border-t border-stone-100 dark:border-stone-800/70 py-2.5 px-2.5 rounded-lg cursor-pointer text-sm font-bold text-amber-600 dark:text-amber-400 data-[active]:bg-amber-500/10 dark:data-[active]:bg-amber-500/15"
            >
              <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tText('Other Organization (Type Manually)', 'Syarikat Lain (Taip Manual)')}</span>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
