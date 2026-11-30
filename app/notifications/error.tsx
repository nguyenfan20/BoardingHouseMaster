"use client";

// /notifications dùng chung 2 role, không biết role ở client → "Về trang chủ" qua "/" (app/page.tsx tự chuyển theo role).
import { RouteError } from "@/components/route-error";

export default function NotificationsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} homeHref="/" />;
}
