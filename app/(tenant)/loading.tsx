// Hiện trong TenantShell (header + bottom nav giữ nguyên) khi trang tenant đang chờ Supabase.
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

export default function TenantLoading() {
  return (
    <LoadingRegion>
      <Skeleton className="h-8 w-36" />
      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-6">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
