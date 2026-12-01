// Danh sách dữ liệu responsive (skill ui-design §6): thẻ xếp dọc ở mobile, <table> thật từ md.
// Server-safe (không "use client") nên trang Server Component truyền được hàm render cell.
import Link from "next/link";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "./styles";

export interface DataListColumn<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  align?: "left" | "right";
  /** Cột không hiện trong thẻ mobile (VD đã gộp vào tiêu đề thẻ). */
  hideOnMobile?: boolean;
}

export function DataList<T>({
  rows,
  getKey,
  columns,
  rowHref,
  rowAction,
  caption,
}: {
  rows: readonly T[];
  getKey: (row: T) => string;
  /** Cột đầu tiên là tiêu đề của thẻ mobile và (nếu có rowHref) là link sang trang chi tiết. */
  columns: readonly DataListColumn<T>[];
  rowHref?: (row: T) => string;
  /** Nút/nhãn ở cuối mỗi dòng (cột cuối trên bảng, chân thẻ trên mobile). */
  rowAction?: (row: T) => React.ReactNode;
  /** Mô tả bảng cho trình đọc màn hình. */
  caption?: string;
}) {
  const [first, ...rest] = columns;

  const title = (row: T) =>
    rowHref ? (
      <Link
        href={rowHref(row)}
        // inline-flex min-h-10: vùng bấm ≥ 40px dù chữ chỉ cao 20px (issue #12).
        className={cn("inline-flex min-h-10 items-center rounded-xl font-semibold text-neutral-900 hover:text-brand-700", FOCUS_RING)}
      >
        {first.cell(row)}
      </Link>
    ) : (
      <span className="font-semibold text-neutral-900">{first.cell(row)}</span>
    );

  return (
    <>
      {/* < md: thẻ */}
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => {
          const action = rowAction?.(row);
          return (
            <li key={getKey(row)} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div>{title(row)}</div>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {rest
                  .filter((c) => !c.hideOnMobile)
                  .map((c) => (
                    <div key={c.header} className="contents">
                      <dt className="text-neutral-600">{c.header}</dt>
                      <dd className="text-right text-neutral-900">{c.cell(row)}</dd>
                    </div>
                  ))}
              </dl>
              {action && <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 pt-3">{action}</div>}
            </li>
          );
        })}
      </ul>

      {/* md+: bảng */}
      <div className="hidden overflow-hidden rounded-xl border border-neutral-200 bg-white md:block">
        <table className="w-full text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              {columns.map((c) => (
                <th key={c.header} scope="col" className={cn("px-4 py-3 font-medium", c.align === "right" && "text-right")}>
                  {c.header}
                </th>
              ))}
              {rowAction && (
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Thao tác</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((row) => (
              <tr key={getKey(row)} className="hover:bg-neutral-50">
                <td className="px-4 py-3">{title(row)}</td>
                {rest.map((c) => (
                  <td key={c.header} className={cn("px-4 py-3 text-neutral-600", c.align === "right" && "text-right text-neutral-900")}>
                    {c.cell(row)}
                  </td>
                ))}
                {rowAction && (
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">{rowAction(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
