export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * "MM/YYYY" từ chuỗi ngày ISO (VD "2026-08-01"). Tự parse thay vì
 * `Date#toLocaleDateString("vi-VN", ...)` vì locale vi-VN tự chèn thêm chữ "tháng" vào kết
 * quả (gây lặp chữ khi ghép với label có sẵn), và vì "new Date('YYYY-MM-DD')" bị parse theo
 * UTC nên lấy getMonth()/getFullYear() có thể lệch 1 ngày/tháng tuỳ timezone máy chạy.
 */
export function formatMonthLabel(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  return `${month}/${year}`;
}

/**
 * "dd/MM/YYYY HH:mm" từ timestamp ISO. Tự format theo giờ local của máy chạy thay vì
 * `toLocaleString("vi-VN")` để chuỗi luôn có padding 2 chữ số và không phụ thuộc locale
 * cài trên máy (cùng lý do với `formatMonthLabel`).
 */
export function formatDateTimeLabel(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * "dd/MM/YYYY" theo lịch Việt Nam cho một thời điểm (timestamptz). Không dùng getDate() trực tiếp
 * vì server Vercel chạy UTC — thời điểm 00:00–07:00 giờ VN sẽ ra ngày hôm trước.
 */
export function formatVnDate(iso: string): string {
  const vn = new Date(new Date(iso).getTime() + 7 * 60 * 60 * 1000);
  return `${String(vn.getUTCDate()).padStart(2, "0")}/${String(vn.getUTCMonth() + 1).padStart(2, "0")}/${vn.getUTCFullYear()}`;
}
