"use client";

// Màn Chốt tháng (issue #11). Mỗi phòng một dòng (từ 1180px) / một thẻ (hẹp hơn). Tiền dự tính tính
// NGAY trên client bằng chính các pure function của /lib/billing (buildInvoiceInput +
// calculateInvoice) — không có công thức tiền nào viết trong component này.
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buildInvoiceInput } from "@/lib/billing/build-invoice-input";
import { calculateInvoice } from "@/lib/billing/generate-invoice";
import { applyCredits } from "@/lib/billing/credits";
import { CreditsEditor } from "./credits-editor";
import { isConsumptionSpike, validateMeterReading } from "@/lib/billing/meter-reading";
import { cn, formatMonthLabel } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusBadge, type BadgeStatus } from "@/components/ui/badge";
import { FIELD, FIELD_ERROR, FOCUS_RING } from "@/components/ui/styles";
import { useToast } from "@/components/ui/toast";
import { generateInvoicesForRooms, saveClosingReadings } from "./actions";
import type { ClosingRow, MeterKey, SavedReading } from "./types";

type Draft = Partial<Record<MeterKey, { oldText: string; newText: string }>>;

const METER_LABEL: Record<MeterKey, string> = {
  single: "Điện",
  indoor: "Điện trong",
  outdoor: "Điện ngoài",
  water: "Nước (m³)",
};

type RowStatus = "missing" | "ready" | "created" | "paid" | "zero";
const STATUS_VIEW: Record<RowStatus, { badge: BadgeStatus; label: string }> = {
  missing: { badge: "pending", label: "Thiếu chỉ số" },
  ready: { badge: "active", label: "Sẵn sàng" },
  created: { badge: "unpaid", label: "Đã tạo" },
  paid: { badge: "paid", label: "Đã thu" },
  // Hóa đơn 0 đ sau khi trừ khoản quản lý thiếu tenant (docs/BILLING.md § 5b).
  zero: { badge: "used", label: "Không cần thu" },
};

const num = (n: number) => n.toLocaleString("vi-VN");
const toText = (n: number | undefined) => (n === undefined ? "" : String(n));

function initialDraft(row: ClosingRow): Draft {
  const draft: Draft = {};
  for (const key of row.meters) {
    draft[key] = {
      oldText: toText(row.saved[key]?.oldIndex ?? row.previousNew[key]),
      newText: toText(row.saved[key]?.newIndex),
    };
  }
  return draft;
}

/** Nháp → chỉ số dạng số; null nếu có ô trống/không phải số. */
function parseDraft(row: ClosingRow, draft: Draft): Partial<Record<MeterKey, SavedReading>> | null {
  const out: Partial<Record<MeterKey, SavedReading>> = {};
  for (const key of row.meters) {
    const d = draft[key];
    if (!d || d.oldText.trim() === "" || d.newText.trim() === "") return null;
    const oldIndex = Number(d.oldText);
    const newIndex = Number(d.newText);
    if (!Number.isFinite(oldIndex) || !Number.isFinite(newIndex)) return null;
    out[key] = { oldIndex, newIndex };
  }
  return out;
}

function isDirty(row: ClosingRow, draft: Draft) {
  return row.meters.some((key) => {
    const d = draft[key];
    const s = row.saved[key];
    return d?.newText !== toText(s?.newIndex) || (s !== undefined && d?.oldText !== toText(s.oldIndex));
  });
}

interface RowView {
  status: RowStatus;
  dirty: boolean;
  readings: Partial<Record<MeterKey, SavedReading>> | null;
  errors: Partial<Record<MeterKey, string>>;
  kwh: number | null;
  spike: boolean;
  estimate: number | null;
  /** Tổng đã trừ (khoản trừ kỳ này + chuyển từ kỳ trước) và phần chuyển kỳ sau — chỉ khi dự tính. */
  deducted: number;
  carryOut: number;
}

function viewOf(row: ClosingRow, draft: Draft): RowView {
  const readings = parseDraft(row, draft);
  const errors: Partial<Record<MeterKey, string>> = {};
  for (const key of row.meters) {
    const r = readings?.[key];
    const d = draft[key];
    if (d && d.oldText !== "" && d.newText !== "") {
      const err = validateMeterReading(Number(d.oldText), Number(d.newText));
      if (err) errors[key] = err;
    } else if (r) {
      const err = validateMeterReading(r.oldIndex, r.newIndex);
      if (err) errors[key] = err;
    }
  }
  const valid = readings !== null && Object.keys(errors).length === 0;

  const electricKeys = row.meters.filter((k) => k !== "water");
  const kwh = valid ? electricKeys.reduce((sum, k) => sum + (readings![k]!.newIndex - readings![k]!.oldIndex), 0) : null;

  let estimate: number | null = row.invoice?.totalAmount ?? null;
  let deducted = 0;
  let carryOut = 0;
  if (!row.invoice && valid) {
    const built = buildInvoiceInput({
      room: row.room,
      config: row.config,
      meterReadings: electricKeys.map((k) => ({
        meter_type: k,
        old_index: readings![k]!.oldIndex,
        new_index: readings![k]!.newIndex,
      })),
      waterReading: readings!.water ? { old_index: readings!.water.oldIndex, new_index: readings!.water.newIndex } : null,
      extraFees: row.extraFees,
    });
    if (built.ok) {
      // Khoản trừ cho tenant + phần chuyển từ kỳ trước (docs/BILLING.md § 5b).
      const withCredits = applyCredits(calculateInvoice(built.input), row.credits, row.carryIn);
      estimate = withCredits.totalAmount;
      deducted = (withCredits.credits?.creditsTotal ?? 0) + (withCredits.credits?.carryIn ?? 0);
      carryOut = withCredits.credits?.carryOut ?? 0;
    }
  }

  const savedComplete = row.meters.every((k) => row.saved[k] !== undefined);
  const status: RowStatus = row.invoice
    ? row.invoice.status === "paid"
      ? row.invoice.totalAmount === 0
        ? "zero"
        : "paid"
      : "created"
    : savedComplete
      ? "ready"
      : "missing";

  return {
    status,
    dirty: !row.invoice && isDirty(row, draft),
    readings: valid ? readings : null,
    errors,
    kwh,
    spike: kwh !== null && isConsumptionSpike(kwh, row.previousKwh),
    estimate,
    deducted,
    carryOut,
  };
}

export function ClosingBoard({ rows }: { rows: ClosingRow[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((r) => [r.roomId, initialDraft(r)]))
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isGenerating, startGenerate] = useTransition();

  // Server refetch (router.refresh) đổi `rows` → đồng bộ lại nháp các dòng không còn thay đổi chưa lưu.
  const [lastRows, setLastRows] = useState(rows);
  if (rows !== lastRows) {
    setLastRows(rows);
    setDrafts((prev) =>
      Object.fromEntries(
        rows.map((r) => {
          const old = prev[r.roomId];
          return [r.roomId, old && isDirty(r, old) && !r.invoice ? old : initialDraft(r)];
        })
      )
    );
  }

  const views = useMemo(
    () => Object.fromEntries(rows.map((r) => [r.roomId, viewOf(r, drafts[r.roomId] ?? {})])),
    [rows, drafts]
  );
  const readyRows = rows.filter((r) => views[r.roomId].status === "ready");
  const readyUnsaved = readyRows.filter((r) => views[r.roomId].dirty).length;
  // Hóa đơn tạo từ chỉ số ĐÃ LƯU → tổng trong hộp xác nhận cũng tính từ chỉ số đã lưu, không từ nháp.
  const readyTotal = readyRows.reduce((sum, r) => sum + (viewOf(r, initialDraft(r)).estimate ?? 0), 0);
  const counts = rows.reduce<Record<RowStatus, number>>(
    (acc, r) => ({ ...acc, [views[r.roomId].status]: acc[views[r.roomId].status] + 1 }),
    { missing: 0, ready: 0, created: 0, paid: 0, zero: 0 }
  );

  function setField(roomId: string, key: MeterKey, field: "oldText" | "newText", value: string) {
    setDrafts((prev) => ({
      ...prev,
      [roomId]: { ...prev[roomId], [key]: { ...prev[roomId]?.[key], [field]: value } as { oldText: string; newText: string } },
    }));
  }

  async function handleSave(row: ClosingRow) {
    const view = views[row.roomId];
    if (!view.readings) return;
    setSavingId(row.roomId);
    try {
      const result = await saveClosingReadings(row.roomId, row.month, view.readings);
      if (!result.success) {
        toast({ message: result.error ?? "Có lỗi xảy ra.", tone: "error" });
        return;
      }
      toast({ message: `Đã lưu chỉ số ${row.roomName} kỳ ${formatMonthLabel(row.month)}.` });
      router.refresh();
    } finally {
      setSavingId(null);
    }
  }

  function handleGenerate() {
    startGenerate(async () => {
      const result = await generateInvoicesForRooms(readyRows.map((r) => ({ roomId: r.roomId, month: r.month })));
      setConfirmOpen(false);
      const nameOf = (id: string) => rows.find((r) => r.roomId === id)?.roomName ?? "Phòng";
      if (result.created.length > 0) {
        toast({ message: `Đã tạo ${result.created.length} hóa đơn và báo cho người thuê.` });
      }
      for (const f of result.failed) {
        toast({ message: `${nameOf(f.roomId)}: ${f.error}`, tone: "error" });
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Tóm tắt + hành động hàng loạt */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-neutral-600">
          {rows.length} phòng · <span className="font-medium text-neutral-900">{counts.missing}</span> thiếu chỉ số ·{" "}
          <span className="font-medium text-neutral-900">{counts.ready}</span> sẵn sàng ·{" "}
          <span className="font-medium text-neutral-900">{counts.created}</span> đã tạo ·{" "}
          <span className="font-medium text-neutral-900">{counts.paid + counts.zero}</span> đã thu / không cần thu
        </p>
        <Button type="button" onClick={() => setConfirmOpen(true)} disabled={readyRows.length === 0 || isGenerating}>
          Tạo hóa đơn cho {readyRows.length} phòng đã đủ chỉ số
        </Button>
      </div>

      {/* Tiêu đề cột — chỉ từ 1180px (hẹp hơn thì bảng tràn ngang, mỗi phòng là một thẻ) */}
      <div
        aria-hidden
        className="hidden grid-cols-[minmax(8rem,1fr)_minmax(16rem,2.2fr)_5rem_8rem_7rem_7.5rem] gap-4 px-4 text-xs font-medium text-neutral-600 min-[1180px]:grid"
      >
        <span>Phòng · kỳ</span>
        <span>Chỉ số (cũ → mới)</span>
        <span className="text-right">Tiêu thụ</span>
        <span className="text-right">Tổng tiền</span>
        <span>Trạng thái</span>
        <span />
      </div>

      <ul className="space-y-3">
        {rows.map((row) => {
          const view = views[row.roomId];
          const draft = drafts[row.roomId] ?? {};
          const locked = row.invoice !== null;
          const statusView = STATUS_VIEW[view.status];
          return (
            <li
              key={row.roomId}
              className="grid gap-4 rounded-xl border border-neutral-200 bg-white p-4 min-[1180px]:gap-y-0 min-[1180px]:px-4 min-[1180px]:pb-1 min-[1180px]:pt-3 min-[1180px]:grid-cols-[minmax(7rem,1fr)_minmax(15rem,2.2fr)_5rem_6.5rem_6.5rem_6.5rem] min-[1180px]:items-start"
            >
              {/* Phòng + kỳ (+ trạng thái ở mobile) */}
              <div className="flex items-start justify-between gap-2 min-[1180px]:block">
                <div className="min-w-0">
                  <Link
                    href={`/rooms/${row.roomId}`}
                    className={cn("rounded-xl font-semibold text-neutral-900 hover:text-brand-700", FOCUS_RING)}
                  >
                    {row.roomName}
                  </Link>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Kỳ {formatMonthLabel(row.month)} · chốt ngày {row.billingDay}
                  </p>
                </div>
                <span className="min-[1180px]:hidden">
                  <StatusBadge status={statusView.badge}>{statusView.label}</StatusBadge>
                </span>
              </div>

              {/* Ô chỉ số */}
              <div className="space-y-2">
                {row.meters.map((key) => {
                  const d = draft[key] ?? { oldText: "", newText: "" };
                  const oldKnown = row.saved[key] !== undefined || row.previousNew[key] !== undefined;
                  const err = view.errors[key];
                  const inputId = `${row.roomId}-${key}`;
                  return (
                    <div key={key}>
                      <div className="flex items-center gap-2">
                        <label htmlFor={`${inputId}-new`} className="w-16 shrink-0 text-xs font-medium text-neutral-600">
                          {METER_LABEL[key]}
                        </label>
                        {oldKnown ? (
                          <span className="w-14 shrink-0 text-right text-sm tabular-nums text-neutral-600" title="Chỉ số cũ">
                            {d.oldText === "" ? "—" : num(Number(d.oldText))}
                          </span>
                        ) : (
                          <input
                            id={`${inputId}-old`}
                            aria-label={`${METER_LABEL[key]} — chỉ số cũ (chưa có kỳ trước)`}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            placeholder="Cũ"
                            value={d.oldText}
                            disabled={locked}
                            onChange={(e) => setField(row.roomId, key, "oldText", e.target.value)}
                            className={cn(FIELD, "w-20 shrink-0 px-2 py-1.5 text-right tabular-nums")}
                          />
                        )}
                        <span aria-hidden className="text-neutral-400">→</span>
                        <input
                          id={`${inputId}-new`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          placeholder="Mới"
                          value={d.newText}
                          disabled={locked}
                          aria-invalid={!!err}
                          onChange={(e) => setField(row.roomId, key, "newText", e.target.value)}
                          className={cn(FIELD, "min-w-0 flex-1 px-2 py-1.5 text-right tabular-nums", err && FIELD_ERROR)}
                        />
                      </div>
                      {err && <p className="mt-1 text-xs text-error-600">{err}</p>}
                    </div>
                  );
                })}
              </div>

              {/* Tiêu thụ + cảnh báo */}
              <div className="flex items-baseline justify-between min-[1180px]:block min-[1180px]:text-right">
                <span className="text-xs text-neutral-600 min-[1180px]:hidden">Tiêu thụ</span>
                <div>
                  <p className="text-sm font-semibold tabular-nums text-neutral-900">
                    {view.kwh === null ? "—" : `${num(view.kwh)} kWh`}
                  </p>
                  {view.spike && (
                    <p className="mt-0.5 text-xs font-medium text-warning-700" title={`Kỳ trước: ${num(row.previousKwh ?? 0)} kWh`}>
                      Tăng &gt;50% (trước {num(row.previousKwh ?? 0)})
                    </p>
                  )}
                </div>
              </div>

              {/* Tổng tiền */}
              <div className="flex items-baseline justify-between min-[1180px]:block min-[1180px]:text-right">
                <span className="text-xs text-neutral-600 min-[1180px]:hidden">{row.invoice ? "Tổng hóa đơn" : "Tổng dự tính"}</span>
                <div>
                  <p className="text-sm font-semibold tabular-nums text-neutral-900">
                    {view.estimate === null ? "—" : `${num(view.estimate)} đ`}
                  </p>
                  {!row.invoice && view.estimate !== null && (
                    <p className="hidden text-xs text-neutral-500 min-[1180px]:block">dự tính</p>
                  )}
                  {view.deducted > 0 && <p className="text-xs text-brand-700">đã trừ {num(view.deducted)} đ</p>}
                  {view.carryOut > 0 && <p className="text-xs text-brand-700">còn {num(view.carryOut)} đ trừ kỳ sau</p>}
                </div>
              </div>

              {/* Trạng thái (màn rộng) */}
              <div className="hidden min-[1180px]:block">
                <StatusBadge status={statusView.badge}>{statusView.label}</StatusBadge>
                {view.dirty && <p className="mt-1 text-xs text-warning-700">Chưa lưu</p>}
              </div>

              {/* Thao tác */}
              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-3 min-[1180px]:border-0 min-[1180px]:pt-0">
                {view.dirty && <span className="mr-auto text-xs text-warning-700 min-[1180px]:hidden">Chưa lưu</span>}
                {row.invoice ? (
                  <Link
                    href={`/room-invoices/${row.invoice.id}`}
                    className={cn("rounded-xl text-sm font-medium text-brand-700 hover:text-brand-600", FOCUS_RING)}
                  >
                    Xem hóa đơn
                  </Link>
                ) : (
                  <Button
                    type="button"
                    variant={view.dirty ? "primary" : "secondary"}
                    compact
                    onClick={() => handleSave(row)}
                    disabled={!view.dirty || !view.readings || savingId !== null}
                    isLoading={savingId === row.roomId}
                  >
                    Lưu chỉ số
                  </Button>
                )}
              </div>

              {/* Khoản admin thiếu tenant — trừ vào hóa đơn kỳ này (docs/BILLING.md § 5b) */}
              <details className="group min-[1180px]:col-span-full" open={row.allCredits.some((c) => c.month >= row.month) || row.carryIn > 0 ? true : undefined}>
                <summary
                  className={cn(
                    "inline-flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-xl text-sm font-medium text-brand-700 hover:text-brand-600",
                    FOCUS_RING
                  )}
                >
                  <span aria-hidden className="transition-transform duration-150 group-open:rotate-90">›</span>
                  Khoản trừ cho người thuê
                  {row.credits.length > 0 && ` (${row.credits.length})`}
                </summary>
                <div className="mt-2">
                  <CreditsEditor
                    roomId={row.roomId}
                    month={row.month}
                    startMonth={row.startMonth}
                    credits={row.allCredits}
                    carryIn={row.carryIn}
                    lockedMonths={row.creditsLockedMonths}
                  />
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={confirmOpen}
        title={`Tạo hóa đơn cho ${readyRows.length} phòng?`}
        description={
          <>
            <p>
              Tổng dự tính <span className="font-semibold text-neutral-900">{num(readyTotal)} đ</span>. Người thuê các phòng này sẽ
              nhận thông báo hóa đơn mới.
            </p>
            {readyUnsaved > 0 && (
              <p className="mt-2 text-warning-700">
                {readyUnsaved} phòng có thay đổi chưa lưu — hóa đơn sẽ dùng chỉ số ĐÃ LƯU. Huỷ và bấm “Lưu chỉ số” trước nếu cần.
              </p>
            )}
          </>
        }
        confirmLabel="Tạo hóa đơn"
        isLoading={isGenerating}
        onConfirm={handleGenerate}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
