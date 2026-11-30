// Checkbox native + label bấm được toàn dòng + mô tả phụ (tuỳ chọn).
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  description?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, id, ...props }, ref) => (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input
        ref={ref}
        id={id}
        type="checkbox"
        aria-describedby={description && id ? `${id}-desc` : undefined}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-neutral-300 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      />
      <div className="min-w-0">
        <label htmlFor={id} className="cursor-pointer text-sm text-neutral-900">
          {label}
        </label>
        {description && (
          <p id={id ? `${id}-desc` : undefined} className="mt-0.5 text-xs text-neutral-500">
            {description}
          </p>
        )}
      </div>
    </div>
  )
);
Checkbox.displayName = "Checkbox";
