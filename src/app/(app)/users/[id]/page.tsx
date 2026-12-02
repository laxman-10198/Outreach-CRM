import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { UserDetail } from "./user-detail";

export const metadata = { title: "User details" };

export default function UserDetailPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <UserDetail />
    </Suspense>
  );
}
