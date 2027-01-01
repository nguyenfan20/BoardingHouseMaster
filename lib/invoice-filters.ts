// Bộ lọc + dòng tổng của danh sách hóa đơn admin (/room-invoices, issue #12). Pure function, có test.

export type InvoiceStatusFilter = "unpaid" | "paid" | null;

export interface InvoiceFilters {
  /** "YYYY-MM-01" hoặc null = mọi kỳ. */
  month: string | null;
  status: InvoiceStatusFilter;
  roomId: string | null;
}

/**
 * Đọc query string. `month`: "YYYY-MM" | "all" | thiếu (= kỳ mới nhất có hóa đơn — mặc định để danh
 * sách không dồn mọi tháng). Giá trị lạ bị bỏ qua thay vì báo lỗi.
 */
export function parseInvoiceFilters(
  params: { month?: string; status?: string; room?: string },
  latestMonth: string | null
): InvoiceFilters {
  let month: string | null;
  if (params.month === "all") month = null;
  else if (params.month && /^\d{4}-\d{2}$/.test(params.month)) month = `${params.month}-01`;
  else month = latestMonth;

  const status = params.status === "unpaid" || params.status === "paid" ? params.status : null;
  const roomId = params.room && /^[0-9a-zA-Z-]{1,64}$/.test(params.room) ? params.room : null;
  return { month, status, roomId };
}

/** Ngược lại parseInvoiceFilters → query string (bỏ tham số mặc định). */
export function invoiceFiltersQuery(filters: InvoiceFilters, latestMonth: string | null): string {
  const q = new URLSearchParams();
  if (filters.month === null) q.set("month", "all");
  else if (filters.month !== latestMonth) q.set("month", filters.month.slice(0, 7));
  if (filters.status) q.set("status", filters.status);
  if (filters.roomId) q.set("room", filters.roomId);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export interface InvoiceTotals {
  paidAmount: number;
  paidCount: number;
  unpaidAmount: number;
  unpaidCount: number;
}

/** Hóa đơn 0 đ chưa xong (quyết toán chờ hoàn cọc) không phải nợ → không đếm vào "Còn nợ". */
export function summarizeInvoices(rows: readonly { status: string; total_amount: number }[]): InvoiceTotals {
  return rows.reduce<InvoiceTotals>(
    (acc, r) =>
      r.status === "paid"
        ? { ...acc, paidAmount: acc.paidAmount + r.total_amount, paidCount: acc.paidCount + 1 }
        : { ...acc, unpaidAmount: acc.unpaidAmount + r.total_amount, unpaidCount: acc.unpaidCount + (r.total_amount > 0 ? 1 : 0) },
    { paidAmount: 0, paidCount: 0, unpaidAmount: 0, unpaidCount: 0 }
  );
}
