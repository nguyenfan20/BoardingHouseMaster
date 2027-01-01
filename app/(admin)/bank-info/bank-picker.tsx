"use client";

// Chọn ngân hàng theo tên, có ô tìm (không dấu) — thay cho ô tự gõ mã BIN (issue #14).
// Mẫu listbox: ô tìm + danh sách nút cuộn được; phím ↑/↓ trong ô tìm di chuyển, Enter chọn.
import { useId, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { searchBanks, type Bank } from "@/lib/banks";
import { FIELD, FOCUS_RING } from "@/components/ui/styles";

export function BankPicker({
  value,
  legacyCode,
  onChange,
}: {
  /** BIN đang chọn. */
  value: string | null;
  /** bank_code đã lưu nhưng không có trong danh sách — vẫn hiện để không mất dữ liệu cũ. */
  legacyCode: string | null;
  onChange: (bin: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const results = useMemo(() => searchBanks(query), [query]);

  function choose(bank: Bank) {
    onChange(bank.bin);
    setQuery("");
    setActive(0);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      e.preventDefault(); // danh sách đang đóng: mở ra, không submit form
      setOpen(true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault(); // không submit form khi đang chọn ngân hàng
      choose(results[active]);
    }
  }

  return (
    // Danh sách chỉ mở khi đang dùng ô tìm — để mở sẵn thì trang dài thêm ~230px.
    <div
      className="space-y-1.5"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={`${listId}-search`} className="block text-sm font-medium text-neutral-900">
        Ngân hàng
      </label>
      <input
        id={`${listId}-search`}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${results[active].bin}` : undefined}
        autoComplete="off"
        placeholder="Tìm theo tên, VD: vietcom, techcom, MB…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        className={FIELD}
      />
      {open && <ul
        id={listId}
        role="listbox"
        aria-label="Danh sách ngân hàng"
        className="max-h-56 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1"
      >
        {legacyCode && !query && (
          <li role="option" aria-selected={value === legacyCode}>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(legacyCode);
                setOpen(false);
              }}
              className={cn(
                "flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm",
                FOCUS_RING,
                value === legacyCode ? "bg-brand-50 text-brand-700" : "hover:bg-neutral-50"
              )}
            >
              <span>Mã đang lưu: {legacyCode}</span>
              <span className="text-xs text-neutral-500">không có trong danh sách</span>
            </button>
          </li>
        )}
        {results.length === 0 && <li className="px-3 py-2 text-sm text-neutral-500">Không tìm thấy ngân hàng “{query}”.</li>}
        {results.map((bank, i) => {
          const selected = bank.bin === value;
          return (
            <li key={bank.bin} id={`${listId}-${bank.bin}`} role="option" aria-selected={selected}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()} // Safari không focus nút khi bấm → onBlur sẽ đóng danh sách trước onClick
                onClick={() => choose(bank)}
                className={cn(
                  "flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left text-sm transition-colors duration-150 ease-out",
                  FOCUS_RING,
                  selected ? "bg-brand-50 text-brand-700" : i === active && query ? "bg-neutral-100" : "hover:bg-neutral-50"
                )}
              >
                <span className="min-w-0">
                  <span className="font-medium">{bank.shortName}</span>
                  <span className="block truncate text-xs text-neutral-500">{bank.name}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-neutral-500">{bank.bin}</span>
              </button>
            </li>
          );
        })}
      </ul>}
    </div>
  );
}
