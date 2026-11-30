"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    // Trang /invoices là trang chủ tenant (tổng quan + danh sách hóa đơn) — issue #5.
    href: "/invoices",
    label: "Trang chủ",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
  },
  {
    href: "/meter-input",
    // "Chỉ số" thay vì "Nhập chỉ số" để không xuống 2 dòng ở 375px (issue #10).
    label: "Chỉ số",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    ),
  },
  {
    href: "/parking",
    label: "Gửi xe",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 17h14M6 17l-1.2-5.1A2 2 0 0 1 6.7 9.4h10.6a2 2 0 0 1 1.9 2.5L18 17" />
        <path d="M7 9.4 8.2 5.8A2 2 0 0 1 10.1 4.5h3.8a2 2 0 0 1 1.9 1.3L17 9.4" />
        <circle cx="7.5" cy="19" r="1.5" />
        <circle cx="16.5" cy="19" r="1.5" />
      </svg>
    ),
  },
  {
    href: "/extra-fees",
    label: "Phụ phí",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="16" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    ),
  },
  {
    href: "/profile",
    label: "Hồ sơ",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
      </svg>
    ),
  },
];

/** Ẩn mục Chỉ số khi phòng tắt `allow_tenant_meter_input` — TenantShell (server) truyền cờ xuống. */
function visibleItems(showMeterInput: boolean) {
  return showMeterInput ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.href !== "/meter-input");
}

export function TenantNav({ showMeterInput = true }: { showMeterInput?: boolean }) {
  const pathname = usePathname();
  const items = visibleItems(showMeterInput);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] print:hidden md:hidden shadow-[0_-2px_10px_rgba(0,0,0,0.04)]">
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-1.5">
        {items.map((item) => {
          const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-1 flex-col items-center justify-center min-w-0 gap-1 rounded-xl px-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
                active
                  ? "text-brand-700 font-semibold"
                  : "text-neutral-500 hover:text-neutral-900 active:text-neutral-800"
              )}
            >
              <div
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                  active ? "bg-brand-50 text-brand-700" : "text-neutral-500"
                )}
              >
                {item.icon}
              </div>
              <span className="whitespace-nowrap">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function TenantTopTabs({ showMeterInput = true }: { showMeterInput?: boolean }) {
  const pathname = usePathname();
  const items = visibleItems(showMeterInput);

  return (
    <nav className="hidden gap-2 print:hidden md:flex">
      {items.map((item) => {
        const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2 border-b-2 py-3 px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500",
              active
                ? "border-brand-600 text-brand-700 font-semibold"
                : "border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
