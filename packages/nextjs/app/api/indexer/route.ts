import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http } from "viem";
import { hardhat } from "viem/chains";
import deployedContracts from "~~/contracts/deployedContracts";

export const dynamic = "force-dynamic";

interface IndexedEvent {
  type: string;
  label: string;
  blockNumber: number;
  txHash: string;
  detail: string;
}

let cachedIndexer: { blockNumber: bigint; events: IndexedEvent[] } | null = null;

export async function GET(req: NextRequest) {
  const limitParam = Number(req.nextUrl.searchParams.get("limit") || 12);
  const limit = Math.min(50, Math.max(1, Number.isFinite(limitParam) ? limitParam : 12));

  try {
    const chainContracts = (deployedContracts as Record<number, any>)[hardhat.id];
    if (!chainContracts) {
      return NextResponse.json({ blockNumber: 0, events: [], status: "no-deployments" });
    }

    const client = createPublicClient({
      chain: hardhat,
      transport: http("http://127.0.0.1:8545", { timeout: 2500, batch: true }),
    });

    const latestBlock = await client.getBlockNumber();
    if (cachedIndexer && cachedIndexer.blockNumber === latestBlock) {
      return NextResponse.json({
        blockNumber: Number(latestBlock),
        events: cachedIndexer.events.slice(0, limit),
        status: "online",
      });
    }
    const fromBlock = latestBlock > 500n ? latestBlock - 500n : 0n;

    const nft = chainContracts.AssetPassportNFT;
    const market = chainContracts.AssetMarketplaceEscrow;
    const registry = chainContracts.AssetAttestationRegistry;

    const [mintLogs, listedLogs, completedLogs, attLogs] = await Promise.all([
      nft
        ? client.getLogs({
            address: nft.address,
            fromBlock,
            toBlock: latestBlock,
            event: {
              type: "event",
              name: "AssetMinted",
              inputs: [
                { type: "uint256", name: "tokenId", indexed: true },
                { type: "address", name: "creator", indexed: true },
                { type: "uint8", name: "category", indexed: true },
                { type: "bytes32", name: "documentHash", indexed: false },
                { type: "string", name: "tokenURI", indexed: false },
              ],
            },
          })
        : Promise.resolve([]),
      market
        ? client.getLogs({
            address: market.address,
            fromBlock,
            toBlock: latestBlock,
            event: {
              type: "event",
              name: "AssetListed",
              inputs: [
                { type: "uint256", name: "listingId", indexed: true },
                { type: "uint256", name: "tokenId", indexed: true },
                { type: "address", name: "seller", indexed: true },
                { type: "uint8", name: "mode", indexed: false },
                { type: "uint256", name: "price", indexed: false },
                { type: "address", name: "paymentToken", indexed: false },
              ],
            },
          })
        : Promise.resolve([]),
      market
        ? client.getLogs({
            address: market.address,
            fromBlock,
            toBlock: latestBlock,
            event: {
              type: "event",
              name: "EscrowCompleted",
              inputs: [
                { type: "uint256", name: "listingId", indexed: true },
                { type: "address", name: "seller", indexed: true },
                { type: "address", name: "buyer", indexed: true },
                { type: "uint256", name: "amount", indexed: false },
              ],
            },
          })
        : Promise.resolve([]),
      registry
        ? client.getLogs({
            address: registry.address,
            fromBlock,
            toBlock: latestBlock,
            event: {
              type: "event",
              name: "AttestationIssued",
              inputs: [
                { type: "bytes32", name: "uid", indexed: true },
                { type: "uint256", name: "assetId", indexed: true },
                { type: "uint8", name: "attType", indexed: true },
                { type: "address", name: "attester", indexed: false },
                { type: "address", name: "subject", indexed: false },
                { type: "string", name: "summary", indexed: false },
              ],
            },
          })
        : Promise.resolve([]),
    ]);

    const events: IndexedEvent[] = [];

    for (const l of mintLogs) {
      events.push({
        type: "mint",
        label: "Cấp Hộ chiếu NFT",
        blockNumber: Number(l.blockNumber),
        txHash: l.transactionHash,
        detail: `Hộ chiếu #${Number(l.args.tokenId)}`,
      });
    }
    for (const l of listedLogs) {
      events.push({
        type: "list",
        label: "Niêm yết giao dịch",
        blockNumber: Number(l.blockNumber),
        txHash: l.transactionHash,
        detail: `Phiên #${Number(l.args.listingId)} • Hộ chiếu #${Number(l.args.tokenId)}`,
      });
    }
    for (const l of completedLogs) {
      events.push({
        type: "complete",
        label: "Hoàn tất Ký quỹ",
        blockNumber: Number(l.blockNumber),
        txHash: l.transactionHash,
        detail: `Phiên #${Number(l.args.listingId)}`,
      });
    }
    for (const l of attLogs) {
      events.push({
        type: "attest",
        label: "Ghi Attestation",
        blockNumber: Number(l.blockNumber),
        txHash: l.transactionHash,
        detail: `Tài sản #${Number(l.args.assetId)}: ${String(l.args.summary || "").slice(0, 60)}`,
      });
    }

    events.sort((a, b) => b.blockNumber - a.blockNumber);
    cachedIndexer = { blockNumber: latestBlock, events: events.slice(0, 50) };

    return NextResponse.json({
      blockNumber: Number(latestBlock),
      events: cachedIndexer.events.slice(0, limit),
      status: "online",
    });
  } catch {
    return NextResponse.json({ blockNumber: 0, events: [], status: "offline" });
  }
}
