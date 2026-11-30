"use client";

// Nội dung dùng chung cho các error.tsx (route group admin/tenant, /notifications).
// error.tsx bắt buộc là Client Component và nhận `reset()` để render lại segment.
import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function RouteError({
  error,
  reset,
  homeHref,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref: string;
}) {
  useEffect(() => {
    // Ghi lại ở console trình duyệt; chi tiết lỗi server nằm trong log Vercel, tra bằng digest.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-xl border border-neutral-200 bg-white px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-error-50 text-error-600">
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <h1 className="text-lg font-semibold text-neutral-900">Không tải được trang</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Có thể do mạng chậm hoặc máy chủ đang bận. Bạn thử lại sau ít giây nhé.
      </p>
      {error.digest && <p className="mt-2 text-xs text-neutral-500">Mã lỗi: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={() => reset()}>Thử lại</Button>
        <Link
          href={homeHref}
          className="inline-flex items-center justify-center rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition-colors hover:bg-neutral-50"
        >
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
