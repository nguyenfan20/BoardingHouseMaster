"use client";

// "Trả phòng": admin nhập các khoản cần thu, xem trước quyết toán cọc, tạo hóa đơn quyết toán.
// KHÔNG tự cộng tiền phòng/điện/nước kỳ nào. Số tiền xem trước tính bằng calculateSettlement — không có công thức tiền trong component (docs/BILLING.md § 9).
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { FIELD, FIELD_ERROR, FOCUS_RING } from "@/components/ui/styles";
import { cn, formatMonthLabel } from "@/lib/utils";
import { previousNewIndex, validateMeterReading } from "@/lib/billing/meter-reading";
import type { CreditItem } from "@/lib/billing/credits";
import {
  selectEligibleExtraFees,
  toExtraFeeItems,
  type ApprovedFeeLike,
  type RoomInvoiceLike,
} from "@/lib/billing/build-invoice-input";
import { calculateSettlement, settlementSlot, type HandoverItem } from "@/lib/billing/settlement";
import { settleTenancy } from "./tenancy-actions";

type MeterKey = "single" | "indoor" | "outdoor" | "water";
const METER_LABEL: Record<MeterKey, string> = { single: "Điện", indoor: "Điện trong", outdoor: "Điện ngoài", water: "Nước (m³)" };
const QUICK_HANDOVER = ["Tiền phòng", "Tiền điện", "Tiền nước", "Tiền vệ sinh", "Sửa chữa hư hỏng", "Mất chìa khoá"];

export interface SettleReadingRow {
  key: MeterKey;
  month: string;
  old_index: number;
  new_index: number;
}

const localDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

export function SettleTenancyDialog(props: {
  tenancyId: string;
  roomName: string;
  billingDay: number;
  today: string;
  moveInDate: string;
  startMonth: string;
  meters: MeterKey[];
  readings: SettleReadingRow[];
  approvedFees: ApprovedFeeLike[];
  roomInvoices: RoomInvoiceLike[];
  tenancyUnpaid: { id: string; month: string; amount: number }[];
  /** Khoản trừ admin còn thiếu người thuê (outstandingCredits, docs/BILLING.md § 9). */
  outstanding: { items: CreditItem[]; carryIn: number };
  depositAmount: number | null;
  depositMonths: number | null;
}) {
  const { tenancyId, roomName, billingDay, meters, readings } = props;
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [moveOutDate, setMoveOutDate] = useState(props.today);
  const [newText, setNewText] = useState<Partial<Record<MeterKey, string>>>({});
  const [oldText, setOldText] = useState<Partial<Record<MeterKey, string>>>({});
  const [handover, setHandover] = useState<{ id: number; name: string; amount: number | null }[]>([]);
  const [note, setNote] = useState("");
  const [deductUnpaid, setDeductUnpaid] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(moveOutDate) && moveOutDate >= props.moveInDate;
  const month = useMemo(() => {
    if (!validDate) return null;
    return settlementSlot(billingDay, localDate(moveOutDate), props.startMonth, props.roomInvoices.filter((i) => i.kind === "monthly").map((i) => i.month));
  }, [validDate, billingDay, moveOutDate, props.startMonth, props.roomInvoices]);

  // Chỉ số cũ = chỉ số mới kỳ trước; chỉ số đã nhập sẵn cho kỳ quyết toán → điền làm chỉ số mới.
  const rowsOf = (key: MeterKey) => readings.filter((r) => r.key === key);
  const prevNew = (key: MeterKey) => (month ? previousNewIndex(rowsOf(key), month) : undefined);
  const existingNew = (key: MeterKey) => (month ? rowsOf(key).find((r) => r.month === month)?.new_index : undefined);
  const oldOf = (key: MeterKey) => {
    const known = prevNew(key);
    if (known !== undefined) return known;
    const t = oldText[key];
    return t === undefined || t === "" ? undefined : Number(t);
  };
  const newOf = (key: MeterKey) => {
    const t = newText[key];
    if (t === undefined) return existingNew(key);
    return t === "" ? undefined : Number(t);
  };

  const readingErrors: Partial<Record<MeterKey, string>> = {};
  const parsed: Partial<Record<MeterKey, { oldIndex: number; newIndex: number }>> = {};
  for (const key of meters) {
    const o = oldOf(key);
    const n = newOf(key);
    if (o === undefined || n === undefined) continue;
    const err = validateMeterReading(o, n);
    if (err) readingErrors[key] = err;
    else parsed[key] = { oldIndex: o, newIndex: n };
  }

  const handoverItems: HandoverItem[] = handover
    .filter((h) => h.name.trim() && (h.amount ?? 0) > 0)
    .map((h) => ({ name: h.name.trim(), amount: h.amount! }));
  const incompleteItem = handover.some((h) => !h.name.trim() || (h.amount ?? 0) <= 0);
  const unpaidInPeriod = props.tenancyUnpaid;
  // Phụ phí đã duyệt nhưng chưa vào hóa đơn nào: gợi ý để admin bấm thêm, không tự cộng.
  const pendingFees = month
    ? toExtraFeeItems(
        selectEligibleExtraFees(props.approvedFees.filter((f) => f.month <= month), props.roomInvoices, month),
        month
      )
    : [];

  const preview = month
    ? calculateSettlement({
        handoverItems,
        credits: props.outstanding.items,
        carryIn: props.outstanding.carryIn,
        unpaidInvoices: deductUnpaid ? unpaidInPeriod : [],
        depositAmount: props.depositAmount ?? 0,
        depositMonths: props.depositMonths,
        moveOutDate,
      })
    : null;

  function submit() {
    setError(null);
    if (Object.keys(readingErrors).length > 0) return setError("Chỉ số cuối chưa hợp lệ — sửa lại hoặc để trống.");
    if (incompleteItem) return setError("Mỗi khoản cần có tên và số tiền — nhập đủ hoặc xoá dòng đó.");
    startTransition(async () => {
      const result = await settleTenancy(tenancyId, {
        moveOutDate,
        readings: parsed,
        handoverItems,
        handoverNote: note,
        deductUnpaid,
      });
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      setOpen(false);
      toast({
        message:
          (result.owedAmount ?? 0) > 0
            ? `Đã quyết toán ${roomName}: người thuê còn phải trả ${vnd(result.owedAmount!)}.`
            : `Đã quyết toán ${roomName}: hoàn cọc ${vnd(result.refundAmount ?? 0)}.`,
      });
      if (result.invoiceId) router.push(`/room-invoices/${result.invoiceId}`);
    });
  }

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Trả phòng
      </Button>
      <Dialog
        open={open}
        title={`Trả phòng ${roomName}`}
        description="Nhập các khoản cần thu khi trả phòng, trừ vào tiền cọc. Người thuê được gỡ khỏi phòng nhưng vẫn xem lại hóa đơn của mình."
        onClose={() => setOpen(false)}
        busy={isPending}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={isPending}>
              Huỷ
            </Button>
            <Button type="button" onClick={submit} isLoading={isPending} disabled={!preview}>
              Quyết toán & trả phòng
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Input
            id="moveOutDate"
            label="Ngày trả phòng"
            type="date"
            min={props.moveInDate}
            value={moveOutDate}
            onChange={(e) => {
              setMoveOutDate(e.target.value);
              setNewText({});
            }}
            hint={month ? `Không tự cộng tiền phòng, điện, nước. Người thuê sau có thể bắt đầu từ kỳ ${formatMonthLabel(month)}.` : "Ngày trả phòng phải sau ngày vào ở."}
          />

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-neutral-900">Chỉ số cuối (không bắt buộc)</legend>
            <p className="text-xs text-neutral-500">Chỉ lưu lại làm chỉ số đầu cho người thuê sau, không tự tính tiền.</p>
            {meters.map((key) => {
              const known = prevNew(key);
              const err = readingErrors[key];
              return (
                <div key={key}>
                  <div className="flex items-center gap-2">
                    <label htmlFor={`settle-${key}`} className="w-20 shrink-0 text-xs font-medium text-neutral-600">
                      {METER_LABEL[key]}
                    </label>
                    {known !== undefined ? (
                      <span className="w-20 shrink-0 text-right text-sm tabular-nums text-neutral-600" title="Chỉ số cũ">
                        {known.toLocaleString("vi-VN")}
                      </span>
                    ) : (
                      <input
                        aria-label={`${METER_LABEL[key]} — chỉ số cũ`}
                        type="number"
                        min={0}
                        placeholder="Cũ"
                        value={oldText[key] ?? ""}
                        onChange={(e) => setOldText((p) => ({ ...p, [key]: e.target.value }))}
                        className={cn(FIELD, "w-20 shrink-0 px-2 py-1.5 text-right tabular-nums")}
                      />
                    )}
                    <span aria-hidden className="text-neutral-400">→</span>
                    <input
                      id={`settle-${key}`}
                      type="number"
                      min={0}
                      placeholder="Chỉ số cuối"
                      value={newText[key] ?? existingNew(key)?.toString() ?? ""}
                      onChange={(e) => setNewText((p) => ({ ...p, [key]: e.target.value }))}
                      aria-invalid={!!err}
                      className={cn(FIELD, "min-w-0 flex-1 px-2 py-1.5 text-right tabular-nums", err && FIELD_ERROR)}
                    />
                  </div>
                  {err && <p className="mt-1 text-xs text-error-600">{err}</p>}
                  {parsed[key] && (
                    <p className="mt-1 text-right text-xs text-neutral-500">
                      Đã dùng {(parsed[key]!.newIndex - parsed[key]!.oldIndex).toLocaleString("vi-VN")} {key === "water" ? "m³" : "kWh"}
                    </p>
                  )}
                </div>
              );
            })}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-neutral-900">Các khoản cần thu</legend>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_HANDOVER.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={handover.some((h) => h.name === name)}
                  onClick={() => setHandover((p) => [...p, { id: Date.now(), name, amount: null }])}
                  className={cn(
                    "min-h-10 rounded-full border border-brand-200 bg-brand-50 px-3 text-xs text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50",
                    FOCUS_RING
                  )}
                >
                  + {name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setHandover((p) => [...p, { id: Date.now(), name: "", amount: null }])}
                className={cn("min-h-10 rounded-full border border-neutral-200 px-3 text-xs text-neutral-700 hover:bg-neutral-50", FOCUS_RING)}
              >
                + Khoản khác
              </button>
            </div>
            {pendingFees.length > 0 && (
              <div className="space-y-1.5 rounded-xl bg-neutral-50 p-3">
                <p className="text-xs text-neutral-600">
                  Phụ phí đã duyệt chưa vào hóa đơn nào — bấm để thêm. Khoản không thêm sẽ không thu nữa.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {pendingFees.map((f, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={handover.some((h) => h.name === f.feeName)}
                      onClick={() => setHandover((p) => [...p, { id: Date.now(), name: f.feeName, amount: f.amount }])}
                      className={cn(
                        "min-h-10 rounded-full border border-brand-200 bg-white px-3 text-xs text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50",
                        FOCUS_RING
                      )}
                    >
                      + {f.feeName} {f.amount !== null && vnd(f.amount)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {handover.map((h, idx) => (
              <div key={h.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label={`Tên khoản ${idx + 1}`}
                    placeholder="Tên khoản"
                    value={h.name}
                    onChange={(e) => setHandover((p) => p.map((x) => (x.id === h.id ? { ...x, name: e.target.value } : x)))}
                  />
                </div>
                <div className="w-32">
                  <MoneyInput
                    aria-label={`Số tiền khoản ${idx + 1}`}
                    placeholder="0"
                    value={h.amount}
                    onValueChange={(v) => setHandover((p) => p.map((x) => (x.id === h.id ? { ...x, amount: v } : x)))}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Xoá khoản ${h.name || idx + 1}`}
                  onClick={() => setHandover((p) => p.filter((x) => x.id !== h.id))}
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-500 hover:border-error-200 hover:bg-error-50 hover:text-error-600",
                    FOCUS_RING
                  )}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="space-y-1.5">
              <label htmlFor="handoverNote" className="block text-sm font-medium text-neutral-900">
                Ghi chú bàn giao
              </label>
              <textarea
                id="handoverNote"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: trả 2 chìa khoá, tường bếp ố vàng…"
                className={cn(FIELD, "min-h-0")}
              />
            </div>
          </fieldset>

          {unpaidInPeriod.length > 0 && (
            <Checkbox
              id="deductUnpaid"
              checked={deductUnpaid}
              onChange={(e) => setDeductUnpaid(e.target.checked)}
              label={`Trừ ${unpaidInPeriod.length} hóa đơn chưa thu vào tiền cọc (${vnd(unpaidInPeriod.reduce((s, i) => s + i.amount, 0))})`}
              description={`Các hóa đơn: ${unpaidInPeriod.map((i) => formatMonthLabel(i.month)).join(", ")} — sẽ được ghi là đã thu.`}
            />
          )}

          <div className="rounded-xl bg-neutral-50 p-4 text-sm">
            <p className="font-medium text-neutral-900">Xem trước quyết toán</p>
            {!preview ? (
              <p className="mt-1 text-neutral-600">Chọn ngày trả phòng hợp lệ để xem số tiền.</p>
            ) : (
              <dl className="mt-2 space-y-1">
                {preview.handoverTotal > 0 && <PreviewRow label="Các khoản cần thu" value={vnd(preview.handoverTotal)} />}
                {preview.unpaidTotal > 0 && <PreviewRow label="Hóa đơn chưa thu" value={vnd(preview.unpaidTotal)} />}
                {preview.creditItems?.map((c, i) => (
                  <PreviewRow key={i} label={`Trừ: ${c.name}`} value={`− ${vnd(c.amount)}`} />
                ))}
                <PreviewRow
                  label={`Trừ tiền cọc${props.depositMonths ? ` (${props.depositMonths} tháng)` : ""}`}
                  value={props.depositAmount === null ? "Chưa nhập cọc" : `− ${vnd(preview.depositAmount)}`}
                />
                <div
                  className={cn(
                    "!mt-2 flex justify-between rounded-xl px-3 py-2 font-semibold",
                    preview.owedAmount > 0 ? "bg-warning-50 text-warning-700" : "bg-brand-50 text-brand-700"
                  )}
                >
                  <dt>{preview.owedAmount > 0 ? "Người thuê còn phải trả" : "Hoàn lại tiền cọc"}</dt>
                  <dd>{vnd(preview.owedAmount > 0 ? preview.owedAmount : preview.refundAmount)}</dd>
                </div>
              </dl>
            )}
          </div>

          {error && <p className="text-sm text-error-600">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-neutral-600">
      <dt>{label}</dt>
      <dd className="tabular-nums text-neutral-900">{value}</dd>
    </div>
  );
}
