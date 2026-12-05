import { redirect } from "next/navigation";

/** The campaign board moved to /campaigns (one board per campaign). */
export default function OldCampaignPage() {
  redirect("/campaigns");
}
