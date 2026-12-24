import { useRef, useState, type InputHTMLAttributes } from "react";
import { plain } from "../num";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max"> & {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  /** Round to whole numbers. */
  integer?: boolean;
};

/** Parses "12", "12.5" and "12,5"; anything else (empty, "1.", "-") is not a number yet. */
export function parseNumber(raw: string): number | undefined {
  const s = raw.trim().replace(",", ".");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Number field that may be empty or half-typed while editing. Valid numbers are passed on as they are typed
 * (clamped to min/max); leaving the field shows the current value again.
 */
export function NumField({ value, onChange, min, max, integer, onFocus, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState<string>();
  // The buttons next to the field keep it focused: a value that was not typed here replaces the typed text.
  const [seen, setSeen] = useState(value);
  const typed = useRef<number>(undefined);
  if (value !== seen) {
    setSeen(value);
    if (draft !== undefined && value !== typed.current) {
      setDraft(plain(value));
      typed.current = undefined; // back at the typed number later on is a change from outside too
    }
  }
  // While focused the typed text is shown; otherwise the value, so slider moves and resets show up at once.

  const commit = (raw: string) => {
    let n = parseNumber(raw);
    if (n === undefined) return;
    if (integer) n = Math.round(n);
    if (min !== undefined && n < min) return; // e.g. "1" on the way to "15" with min 5: wait for more digits
    if (max !== undefined && n > max) n = max;
    typed.current = n;
    if (n !== value) onChange(n);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      value={draft ?? plain(value)}
      onFocus={(e) => {
        setDraft(plain(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        commit(e.target.value);
      }}
      onBlur={(e) => {
        // A value below the minimum that was never committed snaps to the minimum.
        const n = parseNumber(e.target.value);
        if (n !== undefined && min !== undefined && n < min && value !== min) onChange(integer ? Math.ceil(min) : min);
        setDraft(undefined);
        onBlur?.(e);
      }}
    />
  );
}
