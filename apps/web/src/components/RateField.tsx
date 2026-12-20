import { useTranslation } from "react-i18next";

interface Props {
  value: number | undefined;
  max: number;
  min?: number;
  placeholder?: string;
  onChange: (n: number | undefined) => void;
  testId?: string;
}

/** An optional decimal number with comma or point, saved on leaving the field; empty clears it, a bad value goes back. */
export function RateField({ value, max, min = 0, placeholder, onChange, testId }: Props) {
  const { t } = useTranslation();
  const shown = value === undefined ? "" : String(value).replace(".", t("print.decimal"));
  return (
    <input
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      defaultValue={shown}
      key={shown}
      onBlur={(e) => {
        const raw = e.target.value.trim().replace(",", ".");
        const n = raw === "" ? undefined : Number(raw);
        if (n === value) return;
        if (n === undefined || (Number.isFinite(n) && n >= min && n <= max)) onChange(n);
        else e.target.value = shown;
      }}
      // Enter saves the value first and sends a form around it only afterwards, so the form sees the new value.
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const form = e.currentTarget.form;
        e.currentTarget.blur();
        if (form) setTimeout(() => form.requestSubmit());
      }}
      data-testid={testId}
    />
  );
}
