// Hiện trong AdminShell (layout giữ nguyên) khi trang admin đang chờ Supabase.
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

export default function AdminLoading() {
  return (
    <LoadingRegion>
      <Skeleton className="h-8 w-40" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-6">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-8 w-12" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </LoadingRegion>
  );
}
