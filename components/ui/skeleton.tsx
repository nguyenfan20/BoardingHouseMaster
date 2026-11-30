// Khối giữ chỗ khi đang tải (loading.tsx). Tĩnh, KHÔNG dùng animate-pulse — skill ui-design §1
// cấm animation lặp vô hạn trên UI chức năng; nền neutral-100 trên card trắng là đủ báo "đang tải".
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded-lg bg-neutral-100", className)} />;
}

/** Bọc ngoài cùng của mọi loading.tsx: báo cho trình đọc màn hình biết trang đang tải. */
export function LoadingRegion({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">Đang tải…</span>
      {children}
    </div>
  );
}
