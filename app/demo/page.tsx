import type { Metadata } from "next";
import { DEMO_CAMPAIGN_ID, DEMO_INFLUENCER } from "@/lib/campaign/demo";

export const metadata: Metadata = { title: "Demo" };

/**
 * Backup for a single-screen presentation: the agency board and the influencer's phone side by side. Same
 * origin, so the two frames sync through IndexedDB + BroadcastChannel like two windows; the processor lock
 * keeps a separately open board window from processing the same item twice.
 */
export default function DemoPage() {
  return (
    <main className="flex h-dvh gap-3 bg-[#ebe6f5] p-3">
      <iframe
        src={`/campaigns/${DEMO_CAMPAIGN_ID}?demo=1`}
        title="Ajans: kampanya panosu"
        className="h-full min-w-0 flex-1 rounded-2xl bg-background shadow-raised"
      />
      <iframe
        src={`/i/${DEMO_INFLUENCER}?c=${DEMO_CAMPAIGN_ID}&demo=1`}
        title="Influencer: telefon ekranı"
        className="h-full w-[480px] shrink-0 rounded-2xl shadow-raised"
      />
    </main>
  );
}
