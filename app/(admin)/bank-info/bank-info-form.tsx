"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { findBank } from "@/lib/banks";
import { normalizeAccountName } from "@/lib/text";
import { buildVietQrUrl } from "@/lib/vietqr";
import type { Database } from "@/types/database";
import { BankPicker } from "./bank-picker";
import { upsertBankInfo } from "./actions";

type BankInfo = Database["public"]["Tables"]["bank_info"]["Row"];

/** Số tiền của QR xem trước — nhỏ, đủ để quét thử bằng app ngân hàng (không chuyển thật). */
const PREVIEW_AMOUNT = 1000;

export function BankInfoForm({ bankInfo }: { bankInfo: BankInfo | null }) {
  const savedBank = findBank(bankInfo?.bank_code);
  // bank_code cũ có thể là mã viết tắt ("VCB") hoặc mã không có trong danh sách.
  const legacyCode = bankInfo?.bank_code && !savedBank ? bankInfo.bank_code : null;

  const [bankCode, setBankCode] = useState<string | null>(savedBank?.bin ?? legacyCode);
  const [accountNo, setAccountNo] = useState(bankInfo?.account_no ?? "");
  const [accountName, setAccountName] = useState(bankInfo?.account_name ?? "");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  // QR xem trước: chỉ dựng lại sau khi ngừng gõ 600ms để không gọi img.vietqr.io mỗi phím.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  useEffect(() => {
    const name = normalizeAccountName(accountName);
    const ready = bankCode && /^\d{6,19}$/.test(accountNo.replace(/\s+/g, "")) && name;
    const timer = setTimeout(() => {
      setPreviewFailed(false);
      setPreviewUrl(
        ready
          ? buildVietQrUrl({
              bankCode: bankCode!,
              accountNo: accountNo.replace(/\s+/g, ""),
              accountName: name,
              amount: PREVIEW_AMOUNT,
              addInfo: "Kiem tra QR",
            })
          : null
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [bankCode, accountNo, accountName]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!bankCode) return setError("Vui lòng chọn ngân hàng.");
    setIsPending(true);
    try {
      const result = await upsertBankInfo({ id: bankInfo?.id, bankCode, accountNo, accountName });
      if (!result.success) return setError(result.error ?? "Có lỗi xảy ra.");
      setAccountName(normalizeAccountName(accountName));
      toast({ message: "Đã lưu tài khoản nhận tiền. QR của hóa đơn tạo từ giờ sẽ dùng tài khoản này." });
    } finally {
      setIsPending(false);
    }
  }

  const chosen = findBank(bankCode);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <BankPicker value={bankCode} legacyCode={legacyCode} onChange={setBankCode} />
      <p className="text-sm text-neutral-600">
        Đang chọn:{" "}
        <span className="font-semibold text-neutral-900">
          {chosen ? `${chosen.shortName} (${chosen.bin})` : bankCode ? `Mã ${bankCode}` : "chưa chọn"}
        </span>
      </p>

      <Input
        id="accountNo"
        name="accountNo"
        label="Số tài khoản"
        inputMode="numeric"
        autoComplete="off"
        value={accountNo}
        onChange={(e) => setAccountNo(e.target.value.replace(/[^\d ]/g, ""))}
        required
      />
      <Input
        id="accountName"
        name="accountName"
        label="Tên chủ tài khoản"
        hint="Tự chuyển IN HOA không dấu, đúng như ngân hàng in trên thẻ."
        autoComplete="off"
        value={accountName}
        onChange={(e) => setAccountName(normalizeAccountName(e.target.value, false))}
        required
      />

      {/* QR xem trước — quét thử bằng app ngân hàng để chắc đúng tài khoản trước khi tenant dùng */}
      <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 p-4">
        <p className="text-sm font-medium text-neutral-900">QR xem trước</p>
        {!previewUrl ? (
          <p className="mt-1 text-sm text-neutral-600">Chọn ngân hàng, nhập số tài khoản và tên chủ tài khoản để xem mã QR.</p>
        ) : previewFailed ? (
          <p role="status" className="mt-1 text-sm text-warning-700">
            Không tải được QR xem trước. Kiểm tra lại ngân hàng/số tài khoản, hoặc mạng đang chặn img.vietqr.io.
          </p>
        ) : (
          <div className="mt-3 flex flex-col items-center gap-2 sm:flex-row sm:items-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh QR động từ VietQR, không phù hợp next/image */}
            <img
              key={previewUrl}
              src={previewUrl}
              alt="Mã QR xem trước"
              onError={() => setPreviewFailed(true)}
              className="h-40 w-40 rounded-xl border border-neutral-200 bg-white"
            />
            <p className="text-sm text-neutral-600">
              Quét thử bằng app ngân hàng: phải hiện đúng tên <span className="font-semibold">{normalizeAccountName(accountName)}</span>{" "}
              và số tiền {PREVIEW_AMOUNT.toLocaleString("vi-VN")} đ. Không cần chuyển thật.
            </p>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-error-600">{error}</p>}

      <Button type="submit" isLoading={isPending}>
        Lưu tài khoản
      </Button>
    </form>
  );
}
