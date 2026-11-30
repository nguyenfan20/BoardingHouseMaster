"use client";

import { Button } from "@/components/ui/button";

// Dùng in trình duyệt (Save as PDF) thay vì thư viện tạo PDF phía client (jsPDF...) — các font
// PDF chuẩn (Helvetica/Times) không có đủ dấu tiếng Việt, còn in trình duyệt dùng font thật của
// máy nên chữ có dấu luôn đúng. CSS in nằm ở app/globals.css (@media print), chỉ giữ lại
// #invoice-print-area khi in — xem app/(tenant)/invoices/[invoiceId]/page.tsx.
export function DownloadInvoiceButton({ fileName }: { fileName: string }) {
  function handlePrint() {
    // Trình duyệt dùng document.title làm tên file gợi ý khi "Save as PDF".
    const originalTitle = document.title;
    document.title = fileName;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = originalTitle;
      },
      { once: true }
    );
    window.print();
  }

  return (
    // Mobile: nút gọn chỉ icon + chữ "PDF" để không chiếm chỗ tiêu đề; sm+: nhãn đầy đủ.
    <Button
      type="button"
      variant="secondary"
      onClick={handlePrint}
      aria-label="Tải hóa đơn (PDF)"
      compact
      className="shrink-0 sm:px-4"
    >
      <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span className="sm:hidden">PDF</span>
      <span className="hidden sm:inline">Tải hóa đơn (PDF)</span>
    </Button>
  );
}
