"use client";

// Lỗi khi render trang admin (VD Supabase lỗi/timeout) — giữ nguyên shell, chỉ thay phần nội dung.
import { RouteError } from "@/components/route-error";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} homeHref="/dashboard" />;
}
