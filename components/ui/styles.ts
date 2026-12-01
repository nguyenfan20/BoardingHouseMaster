// Chuỗi class dùng chung cho mọi control — skill ui-design §1 (radius/shadow) và §7 (trạng thái).
// Một nguồn duy nhất để radius/focus ring không lệch giữa các component.

/** Radius mặc định của MỌI card, danh sách, ô nhập, nút, dialog, toast. Pill/badge dùng rounded-full. */
export const RADIUS = "rounded-xl";

/** Bắt buộc cho mọi phần tử bấm được (button, link dạng nút, chip). */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2";

/** Khung ô nhập (input, select, money input). Ô nhập dùng focus: (không -visible) vì gõ phím luôn cần thấy. */
export const FIELD =
  "min-h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 " +
  "placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent " +
  "disabled:bg-neutral-50 disabled:text-neutral-400";

export const FIELD_ERROR = "border-error-600 focus:ring-error-600";

export const LABEL = "text-sm font-medium text-neutral-900";
