"use client";

// Thanh lọc /room-invoices: kỳ + phòng (select, đổi là áp dụng) và trạng thái (chip). Mọi bộ lọc
// nằm trong query string để link được từ dashboard (issue #12).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/select";
import { FOCUS_RING } from "@/components/ui/styles";
import { cn, formatMonthLabel } from "@/lib/utils";
import { invoiceFiltersQuery, type InvoiceFilters } from "@/lib/invoice-filters";

const STATUS_CHIPS: { value: InvoiceFilters["status"]; label: string }[] = [
  { value: null, label: "Tất cả" },
  { value: "unpaid", label: "Chưa thanh toán" },
  { value: "paid", label: "Đã thanh toán" },
];

export function InvoiceFilterBar({
  filters,
  latestMonth,
  months,
  rooms,
}: {
  filters: InvoiceFilters;
  latestMonth: string | null;
  months: string[];
  rooms: { id: string; name: string }[];
}) {
  const router = useRouter();
  const go = (next: InvoiceFilters) => router.push(`/room-invoices${invoiceFiltersQuery(next, latestMonth)}`);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
      <div className="grid gap-3 sm:grid-cols-2 sm:max-w-xl lg:w-[28rem]">
        <Select
          id="filter-month"
          label="Kỳ"
          value={filters.month ? filters.month.slice(0, 7) : "all"}
          onChange={(e) => go({ ...filters, month: e.target.value === "all" ? null : `${e.target.value}-01` })}
          options={[
            { value: "all", label: "Mọi kỳ" },
            ...months.map((m) => ({ value: m.slice(0, 7), label: `Tháng ${formatMonthLabel(m)}` })),
          ]}
        />
        <Select
          id="filter-room"
          label="Phòng"
          value={filters.roomId ?? ""}
          onChange={(e) => go({ ...filters, roomId: e.target.value || null })}
          options={[{ value: "", label: "Mọi phòng" }, ...rooms.map((r) => ({ value: r.id, label: r.name }))]}
        />
      </div>
      <nav aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-2">
        {STATUS_CHIPS.map((chip) => {
          const active = chip.value === filters.status;
          return (
            <Link
              key={chip.label}
              href={`/room-invoices${invoiceFiltersQuery({ ...filters, status: chip.value }, latestMonth)}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-full border px-4 text-sm transition-colors duration-150 ease-out",
                FOCUS_RING,
                active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
              )}
            >
              {chip.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
