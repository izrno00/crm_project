import { Skeleton } from "@/components/ui/skeleton";

// Loading state for the detail page: the header, then the chat window on the left and the side
// cards on the right (same sizes as the page, so nothing jumps when it loads).
export function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6 lg:h-[calc(100svh-7.5rem)] lg:min-h-[40rem]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-28 rounded-4xl" />
        <Skeleton className="h-9 w-2/3 rounded-4xl" />
        <Skeleton className="h-5 w-32 rounded-4xl" />
      </div>
      <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]">
        {/* The chat window. */}
        <Skeleton className="h-[calc(100svh-7.5rem)] min-h-[28rem] rounded-4xl lg:h-auto lg:min-h-0" />
        <div className="flex flex-col gap-4 lg:self-start">
          <Skeleton className="h-24 rounded-4xl" />
          <Skeleton className="h-36 rounded-4xl" />
        </div>
      </div>
    </div>
  );
}
