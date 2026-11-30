// Bề mặt nội dung chuẩn: nền trắng, viền neutral-200, rounded-xl, KHÔNG shadow
// (skill ui-design §1: shadow chỉ cho lớp nổi — dialog, toast, dropdown, bottom nav).
import { cn } from "@/lib/utils";

export function Card({
  as: Tag = "div",
  className,
  children,
  ...props
}: {
  as?: "div" | "section" | "li" | "article";
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn("rounded-xl border border-neutral-200 bg-white p-4 sm:p-6", className)} {...props}>
      {children}
    </Tag>
  );
}

/** Tiêu đề trong card: h2 + mô tả + hành động bên phải (tuỳ chọn). */
export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-neutral-600">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
