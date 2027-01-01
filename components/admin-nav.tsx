"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/components/ui/styles";

/** Số đếm hiện cạnh mục menu — AdminShell (server) đếm rồi truyền xuống. */
export interface AdminNavBadges {
  /** Hóa đơn chưa thanh toán. */
  unpaidInvoices: number;
  /** Phụ phí chờ duyệt (pending + declared). */
  pendingFees: number;
}

type BadgeKey = keyof AdminNavBadges;

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: BadgeKey;
}

const svg = (children: React.ReactNode) => (
  <svg aria-hidden className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

// Vận hành = việc hằng ngày/hằng tháng; Thiết lập = cấu hình ít khi đổi (issue #8). "Chốt tháng": issue #11.
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Vận hành",
    items: [
      {
        href: "/dashboard",
        label: "Tổng quan",
        icon: svg(<><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>),
      },
      {
        href: "/closing",
        label: "Chốt tháng",
        icon: svg(<><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /><polyline points="9 16 11 18 15 14" /></>),
      },
      {
        href: "/room-invoices",
        label: "Hóa đơn",
        badge: "unpaidInvoices",
        icon: svg(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></>),
      },
      {
        href: "/extra-fees-review",
        label: "Duyệt phụ phí",
        badge: "pendingFees",
        icon: svg(<><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>),
      },
      {
        href: "/parking-requests",
        label: "Gửi xe",
        icon: svg(<><path d="M5 17h14M6 17l-1.2-5.1A2 2 0 0 1 6.7 9.4h10.6a2 2 0 0 1 1.9 2.5L18 17" /><path d="M7 9.4 8.2 5.8A2 2 0 0 1 10.1 4.5h3.8a2 2 0 0 1 1.9 1.3L17 9.4" /><circle cx="7.5" cy="19" r="1.5" /><circle cx="16.5" cy="19" r="1.5" /></>),
      },
      {
        href: "/history",
        label: "Lịch sử",
        icon: svg(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><polyline points="3 3 3 8 8 8" /><polyline points="12 7 12 12 15 14" /></>),
      },
    ],
  },
  {
    title: "Thiết lập",
    items: [
      {
        href: "/rooms",
        label: "Phòng trọ",
        icon: svg(<><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></>),
      },
      {
        href: "/billing-config",
        label: "Cấu hình tính tiền",
        icon: svg(<><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></>),
      },
      {
        href: "/bank-info",
        label: "Ngân hàng",
        icon: svg(<><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></>),
      },
    ],
  },
];

export function AdminNav({ onNavigate, badges }: { onNavigate?: () => void; badges?: AdminNavBadges }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Menu quản lý" className="space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-1 px-3 text-xs font-medium uppercase tracking-wider text-neutral-500">{group.title}</p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const count = item.badge ? (badges?.[item.badge] ?? 0) : 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-150 ease-out",
                      FOCUS_RING,
                      active ? "bg-brand-50 text-brand-700" : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                    )}
                  >
                    {item.icon}
                    <span className="flex-1">{item.label}</span>
                    {count > 0 && (
                      <span className="rounded-full bg-brand-600 px-1.5 text-xs font-semibold leading-5 text-white">
                        <span className="sr-only">(</span>
                        {count > 99 ? "99+" : count}
                        <span className="sr-only"> cần xử lý)</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
