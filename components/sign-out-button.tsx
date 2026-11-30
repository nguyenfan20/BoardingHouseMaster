"use client";

import { useTransition } from "react";
import { signOut } from "@/app/login/actions";

const VARIANT_CLASSES = {
  block:
    "w-full rounded-lg px-3 py-2 text-left text-sm text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50",
  inline:
    "rounded-lg px-2 py-2 text-sm text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50",
  // Nút secondary (components.md § Buttons) — dùng ở trang Hồ sơ tenant.
  outline:
    "inline-flex items-center justify-center rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition-colors duration-150 ease-out hover:bg-neutral-50 active:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
} as const;

export function SignOutButton({ variant = "block" }: { variant?: keyof typeof VARIANT_CLASSES }) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => signOut())}
      className={VARIANT_CLASSES[variant]}
    >
      Đăng xuất
    </button>
  );
}
