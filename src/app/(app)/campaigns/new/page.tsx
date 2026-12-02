import { Suspense } from "react";
import { NewCampaign } from "./new-campaign";

export const metadata = { title: "New campaign" };

export default function NewCampaignPage() {
  return (
    <Suspense>
      <NewCampaign />
    </Suspense>
  );
}
