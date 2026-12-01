// Style: .claude/skills/ui-design/references/components.md § Button
import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "./styles";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700 disabled:hover:bg-brand-600",
  secondary:
    "border border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50 active:bg-neutral-100",
  ghost: "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900",
  // Hành động phá huỷ (Từ chối, Thu hồi...) — luôn đi kèm ConfirmDialog.
  danger: "bg-error-600 text-white hover:bg-error-700 active:bg-error-700 disabled:hover:bg-error-600",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  isLoading?: boolean;
  /** Bỏ độ rộng tối thiểu 6rem + padding ngang nhỏ hơn — cho nút icon/chữ ngắn trong hàng chật. */
  compact?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", isLoading, compact, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(
          // min-h-10: vùng bấm tối thiểu 40px trên cảm ứng (issue #12).
          "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium transition-colors duration-150 ease-out",
          compact ? "px-3" : "min-w-[6rem] px-4",
          FOCUS_RING,
          "disabled:cursor-not-allowed disabled:opacity-50",
          VARIANT_CLASSES[variant],
          className
        )}
        {...props}
      >
        {isLoading && (
          <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
