import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LeadDetail } from "./lead-detail";

export const metadata = { title: "Lead details" };

export default function LeadDetailPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <LeadDetail />
    </Suspense>
  );
}
