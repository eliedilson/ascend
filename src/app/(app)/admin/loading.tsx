import { LoadingLine } from "@/components/nav-progress";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <div className="h-9 w-48 skeleton rounded-[8px]" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-24 skeleton rounded-[14px]" />
        ))}
      </div>
      <LoadingLine />
    </div>
  );
}
