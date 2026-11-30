// Style: .claude/skills/ui-design/references/components.md § Input
import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { Field } from "./field";
import { FIELD, FIELD_ERROR } from "./styles";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, hint, error, id, ...props }, ref) => {
    return (
      <Field id={id} label={label} hint={hint} error={error}>
        <input
          ref={ref}
          id={id}
          aria-invalid={!!error}
          aria-describedby={error && id ? `${id}-error` : undefined}
          className={cn(
            FIELD,
            // readOnly: giá trị hệ thống tự điền (VD chỉ số cũ) — vẫn đọc rõ, nhưng trông "khoá".
            "read-only:bg-neutral-50 read-only:text-neutral-600 read-only:focus:ring-0",
            error && FIELD_ERROR,
            className
          )}
          {...props}
        />
      </Field>
    );
  }
);
Input.displayName = "Input";
