"use client";

// Ô nhập tiền: hiện "150.000" + hậu tố "đ", gửi số nguyên trong FormData qua <input type="hidden" name>.
// Dùng được kiểu uncontrolled (defaultValue + name, đọc bằng FormData) hoặc controlled (value + onValueChange).
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { caretAfterFormat, formatMoneyInput, parseMoneyInput } from "@/lib/money";
import { Field } from "./field";
import { FIELD, FIELD_ERROR } from "./styles";

export interface MoneyInputProps {
  id?: string;
  name?: string;
  label?: string;
  hint?: string;
  error?: string;
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  suffix?: string;
  className?: string;
  "aria-label"?: string;
}

export function MoneyInput({
  id,
  name,
  label,
  hint,
  error,
  value,
  defaultValue = null,
  onValueChange,
  placeholder,
  required,
  disabled,
  suffix = "đ",
  className,
  "aria-label": ariaLabel,
}: MoneyInputProps) {
  const isControlled = value !== undefined;
  const [inner, setInner] = useState<number | null>(defaultValue);
  const current = isControlled ? value : inner;

  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (pendingCaret.current !== null && inputRef.current) {
      inputRef.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBefore = raw.slice(0, caret).replace(/\D/g, "").length;
    const next = parseMoneyInput(raw);
    pendingCaret.current = caretAfterFormat(formatMoneyInput(next), digitsBefore);
    if (!isControlled) setInner(next);
    onValueChange?.(next);
  }

  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={formatMoneyInput(current)}
          onChange={handleChange}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={!!error}
          aria-describedby={error && id ? `${id}-error` : undefined}
          // Chừa chỗ cho hậu tố theo độ dài thực ("đ" hay "đ/kWh") thay vì một class pr-* cố định.
          style={{ paddingRight: `calc(${suffix.length}ch + 1.25rem)` }}
          className={cn(FIELD, "text-right tabular-nums", error && FIELD_ERROR, className)}
        />
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-neutral-500">
          {suffix}
        </span>
        {name && <input type="hidden" name={name} value={current ?? ""} />}
      </div>
    </Field>
  );
}
