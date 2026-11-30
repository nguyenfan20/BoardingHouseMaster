// Thông tin chuyển khoản hiển thị dạng chữ cho một hóa đơn (issue #9). Pure function, có test.
import { buildTransferContent, parseVietQrUrl } from "./vietqr";
import { invoiceDueDate, isInvoiceOverdue, vietnamToday } from "./billing/billing-cycle";

export interface TransferInfo {
  bankCode: string;
  accountNo: string;
  accountName: string | null;
  amount: number;
  content: string | null;
}

/**
 * Ưu tiên đọc từ `qr_url` đã lưu để chữ KHỚP ĐÚNG mã QR. Hóa đơn không có QR (lúc tạo chưa có
 * bank_info) → dùng bank_info hiện tại + nội dung theo phòng/kỳ. Không có cả hai → null.
 * Số tiền luôn là `total_amount` của hóa đơn.
 */
export function transferInfoFor(
  invoice: { month: string; total_amount: number; qr_url: string | null },
  roomName: string | null | undefined,
  bankInfo: { bank_code: string; account_no: string; account_name: string } | null
): TransferInfo | null {
  const fromQr = invoice.qr_url ? parseVietQrUrl(invoice.qr_url) : null;
  if (fromQr) {
    return {
      bankCode: fromQr.bankCode,
      accountNo: fromQr.accountNo,
      accountName: fromQr.accountName,
      amount: invoice.total_amount,
      content: fromQr.addInfo,
    };
  }
  if (!bankInfo) return null;
  return {
    bankCode: bankInfo.bank_code,
    accountNo: bankInfo.account_no,
    accountName: bankInfo.account_name,
    amount: invoice.total_amount,
    content: roomName ? buildTransferContent(roomName, invoice.month) : null,
  };
}

const ddmmyyyy = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

/**
 * "Hạn đóng: trước 10/12/2026" hoặc "Quá hạn từ 10/12/2026" — mốc là invoiceDueDate
 * (ngày chốt kỳ kế tiếp), cùng quy ước "quá hạn" của dashboard admin (docs/BILLING.md § 7d).
 */
export function dueLabelFor(
  invoice: { month: string; status: string },
  billingDay: number,
  today = vietnamToday()
): { text: string; overdue: boolean } {
  const due = invoiceDueDate(invoice.month, billingDay);
  const overdue = isInvoiceOverdue(invoice, billingDay, today);
  return { text: overdue ? `Quá hạn từ ${ddmmyyyy(due)}` : `Hạn đóng: trước ${ddmmyyyy(due)}`, overdue };
}
