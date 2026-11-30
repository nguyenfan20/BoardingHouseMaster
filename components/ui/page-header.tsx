// Đầu trang chuẩn: link quay lại (tuỳ chọn) + h1 + mô tả + hành động chính bên phải.
import Link from "next/link";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "./styles";

export function PageHeader({
  title,
  description,
  action,
  back,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="space-y-2">
      {back && (
        <Link
          href={back.href}
          className={cn(
            "-ml-1 inline-flex items-center gap-1 rounded-xl px-1 py-0.5 text-sm font-medium text-brand-700 hover:text-brand-600",
            FOCUS_RING
          )}
        >
          <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-neutral-900">{title}</h1>
          {description && <p className="mt-1 text-sm text-neutral-600">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}
