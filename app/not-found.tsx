// 404 toàn app. Link "Về trang chủ" trỏ "/" — app/page.tsx tự chuyển về /dashboard (admin),
// /invoices (tenant) hoặc /login, nên trang này không cần gọi Supabase (vẫn hiện được khi DB lỗi).
import Link from "next/link";

export const metadata = {
  title: "Không tìm thấy trang — 86A Nguyễn Duy",
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white px-6 py-12 text-center">
        <p className="text-sm font-medium uppercase tracking-widest text-brand-600">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-neutral-900">Không tìm thấy trang</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Đường dẫn có thể đã sai hoặc trang đã bị xoá.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
        >
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}
