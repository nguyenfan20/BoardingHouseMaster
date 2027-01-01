// Style: .claude/skills/ui-design/references/palette.md § Badge status -> color mapping
import { cn } from "@/lib/utils";

export type BadgeStatus =
  | "approved"
  | "paid"
  | "pending"
  | "declared"
  | "unpaid"
  | "rejected"
  | "active"
  | "used"
  | "revoked"
  | "expired";

const STATUS_STYLES: Record<BadgeStatus, string> = {
  approved: "bg-brand-50 text-brand-700",
  paid: "bg-brand-50 text-brand-700",
  active: "bg-brand-50 text-brand-700",
  // declared: tenant đã khai cả số tiền, chỉ cần duyệt → tông xanh; pending: chưa có số tiền → cam.
  declared: "bg-brand-50 text-brand-700",
  pending: "bg-warning-50 text-warning-600",
  unpaid: "bg-warning-50 text-warning-600",
  used: "bg-neutral-100 text-neutral-600",
  rejected: "bg-error-50 text-error-600",
  revoked: "bg-error-50 text-error-600",
  expired: "bg-neutral-100 text-neutral-600",
};

/** Nhãn tiếng Việt mặc định — dùng chung để cùng một trạng thái luôn cùng một chữ. */
export const STATUS_LABEL_VI: Record<BadgeStatus, string> = {
  approved: "Đã duyệt",
  paid: "Đã thanh toán",
  active: "Còn hiệu lực",
  pending: "Chờ duyệt",
  declared: "Người thuê khai báo",
  unpaid: "Chưa thanh toán",
  used: "Đã dùng",
  rejected: "Từ chối",
  revoked: "Đã thu hồi",
  expired: "Hết hạn",
};

/** Badge trạng thái. Không truyền children → dùng nhãn mặc định trong STATUS_LABEL_VI. */
export function StatusBadge({ status, children }: { status: BadgeStatus; children?: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        STATUS_STYLES[status]
      )}
    >
      {children ?? STATUS_LABEL_VI[status]}
    </span>
  );
}
