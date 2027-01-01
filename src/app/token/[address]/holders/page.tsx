import { TokenReportClient } from "@/components/TokenReportClient";
import { resolveChain } from "@/lib/chains";

export default async function TokenHoldersPage({
  params,
  searchParams,
}: {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ chain?: string }>;
}) {
  const { address } = await params;
  const sp = await searchParams;
  const chain = resolveChain(sp.chain);

  return <TokenReportClient address={address} chain={chain.key} initialTab="holders" />;
}
