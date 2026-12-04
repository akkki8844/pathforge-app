import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cleanDomain, suggestOrgs, type OrgSuggestion } from "@/lib/orgLogo";
import { cn } from "@/lib/utils";
import type { RecordKind } from "@/lib/outcomesRecord";
import { OrgLogo } from "@/components/outcomes/profile/parts";

/**
 * An organisation field that offers matching organisations, with their logos,
 * as the student types, the way LinkedIn's company field does. Picking one
 * keeps its website (`orgDomain` on the entry), so the profile shows that
 * organisation's logo for certain. Anything can still be typed freely; the
 * profile then finds a logo from the name on its own when it can.
 */
export function OrgField({
  id,
  kind,
  value,
  domain,
  placeholder,
  onChange,
}: {
  id: string;
  kind: RecordKind;
  value: string;
  domain: unknown;
  placeholder?: string;
  onChange: (name: string, domain: string | null) => void;
}) {
  const reduced = useReducedMotion();
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState(false);
  const [items, setItems] = useState<OrgSuggestion[]>([]);
  const [active, setActive] = useState(0);
  const timer = useRef<number>();
  // The logo beside the field follows the name once typing settles and the
  // field is left (or at once for a picked organisation), so a half-typed
  // name is never looked up.
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), 700);
    return () => window.clearTimeout(t);
  }, [value]);

  // Ask for suggestions a moment after typing stops, and only for what was typed.
  useEffect(() => {
    if (!typed || value.trim().length < 2) {
      setItems([]);
      return;
    }
    const ctrl = new AbortController();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const found = await suggestOrgs(value, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setItems(found.slice(0, 6));
        setActive(0);
      }
    }, 220);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer.current);
    };
  }, [value, typed]);

  const open = focused && typed && items.length > 0;

  const pick = (s: OrgSuggestion) => {
    onChange(s.name, s.domain);
    setTyped(false);
    setItems([]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setTyped(false);
    }
  };

  const linked = cleanDomain(domain);

  return (
    <Popover open={open} onOpenChange={(o) => !o && setTyped(false)}>
      <PopoverAnchor asChild>
        <div className="relative mt-1.5">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2">
            <OrgLogo name={linked || !focused ? settled : ""} kind={kind} explicit={linked} size="xs" />
          </span>
          <Input
            id={id}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open ? `${listId}-${active}` : undefined}
            autoComplete="off"
            className="pl-10"
            placeholder={placeholder}
            value={value}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
            onChange={(e) => {
              setTyped(true);
              onChange(e.target.value, null);
            }}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="rec-scope w-[max(var(--radix-popover-trigger-width),19rem)] max-w-[calc(100vw-2rem)] p-1"
      >
        <ul id={listId} role="listbox" aria-label="Organisations">
          <AnimatePresence initial={false}>
            {items.map((s, i) => (
              <motion.li
                key={s.domain}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: reduced ? 0 : i * 0.025, ease: [0.22, 1, 0.36, 1] }}
                // Keep focus in the field, so picking does not blur it first.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(s)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5",
                  i === active && "bg-muted",
                )}
              >
                <OrgLogo name={s.name} kind={kind} explicit={s.domain} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold leading-tight">{s.name}</span>
                  <span className="block truncate text-[12px] leading-tight text-muted-foreground">{s.domain}</span>
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </PopoverContent>
    </Popover>
  );
}
