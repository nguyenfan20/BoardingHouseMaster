"use client";

// Khối thanh toán của hóa đơn chưa trả (tenant): QR + tổng tiền lên trước, dưới là thông tin
// chuyển khoản dạng chữ có nút Copy — vì tenant thường mở app trên chính điện thoại dùng để
// chuyển khoản nên không quét được QR (issue #9). QR lỗi (onError) → ẩn ảnh, vẫn còn phần chữ.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { CopyButton } from "@/components/copy-button";
import type { TransferInfo } from "@/lib/payment";

export function PaymentPanel({
  qrUrl,
  transfer,
  dueLabel,
  fileName,
  className,
}: {
  qrUrl: string | null;
  /** null = chưa có thông tin ngân hàng (admin chưa nhập ở trang Ngân hàng). */
  transfer: TransferInfo | null;
  dueLabel: string | null;
  /** Tên file gợi ý khi lưu ảnh QR. */
  fileName: string;
  className?: string;
}) {
  const [qrFailed, setQrFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // Ảnh có thể lỗi TRƯỚC khi React hydrate (HTML từ server đã tải ảnh) → onError bị lỡ.
  // Khi mount, ảnh đã "complete" mà không có kích thước = đã lỗi.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setQrFailed(true);
  }, []);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const showQr = Boolean(qrUrl) && !qrFailed;
  const amountText = transfer ? `${transfer.amount.toLocaleString("vi-VN")} đ` : null;

  async function handleSaveQr() {
    if (!qrUrl) return;
    setSaving(true);
    try {
      // Tải về dạng blob để có tên file; img.vietqr.io không cho CORS thì rơi xuống mở tab mới.
      const res = await fetch(qrUrl);
      if (!res.ok) throw new Error(String(res.status));
      const blobUrl = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${asciiFileName(fileName)}.png`;
      // Phải gắn vào DOM (Firefox) và revoke sau khi trình duyệt đã bắt đầu tải.
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      window.open(qrUrl, "_blank", "noopener");
      toast({ message: "Đã mở ảnh QR ở tab mới — giữ ngón tay lên ảnh để lưu." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Thanh toán"
      className={cn("rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 print:hidden", className)}
    >
      <div className="text-center">
        <p className="text-sm text-neutral-600">Cần thanh toán</p>
        <p className="mt-1 text-3xl font-bold text-neutral-900">{amountText ?? "—"}</p>
        {dueLabel && <p className="mt-1 text-sm text-neutral-600">{dueLabel}</p>}
      </div>

      {showQr && (
        <div className="mt-4 flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh QR động từ VietQR, không phù hợp next/image */}
          <img
            ref={imgRef}
            src={qrUrl!}
            alt="Mã QR chuyển khoản"
            onError={() => setQrFailed(true)}
            className="h-56 w-56 rounded-xl border border-neutral-200 bg-white"
          />
          <p className="text-center text-xs text-neutral-600">
            Quét bằng app ngân hàng. Đang dùng chính điện thoại này? Lưu ảnh rồi chọn “Quét từ ảnh”, hoặc copy thông tin bên dưới.
          </p>
          <Button type="button" variant="secondary" onClick={handleSaveQr} isLoading={saving}>
            Lưu ảnh QR
          </Button>
        </div>
      )}

      {qrUrl && qrFailed && (
        <p role="status" className="mt-4 rounded-xl bg-warning-50 px-3 py-2 text-sm text-warning-700">
          Không tải được mã QR. Bạn chuyển khoản theo thông tin bên dưới nhé.
        </p>
      )}

      {transfer ? (
        <dl className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          <TransferRow label="Ngân hàng" value={transfer.bankCode} />
          <TransferRow label="Số tài khoản" value={transfer.accountNo} copy />
          {transfer.accountName && <TransferRow label="Chủ tài khoản" value={transfer.accountName} />}
          <TransferRow label="Số tiền" value={amountText!} copyValue={String(transfer.amount)} copy />
          {transfer.content && <TransferRow label="Nội dung" value={transfer.content} copy />}
        </dl>
      ) : (
        <p className="mt-4 text-sm text-neutral-600">
          Chưa có thông tin tài khoản nhận tiền. Vui lòng liên hệ quản lý để thanh toán.
        </p>
      )}
    </section>
  );
}

function TransferRow({
  label,
  value,
  copy,
  copyValue,
}: {
  label: string;
  value: string;
  copy?: boolean;
  /** Giá trị copy khác giá trị hiển thị (VD số tiền copy "2850000", hiện "2.850.000 đ"). */
  copyValue?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-neutral-500">{label}</dt>
        <dd className="break-all text-sm font-semibold text-neutral-900">{value}</dd>
      </div>
      {copy && <CopyButton value={copyValue ?? value} label={label} />}
    </div>
  );
}

/** Chromium bỏ qua thuộc tính download có ký tự có dấu → đổi "Phòng 101" thành "Phong-101". */
function asciiFileName(name: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "QR"
  );
}
