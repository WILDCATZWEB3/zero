import { HomeClient } from "@/components/HomeClient";
import { fetchTrendingTokens } from "@/lib/providers";
import { listRecentScans } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [trending, recent] = await Promise.all([
    fetchTrendingTokens("mainnet").catch(() => []),
    listRecentScans("mainnet", 6).catch(() => []),
  ]);

  return <HomeClient initialTrending={trending} initialRecent={recent} />;
}
