"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";

/** Contract deadlines use the latest block timestamp, including local time travel. */
export function useChainTime() {
  const { targetNetwork } = useTargetNetwork();
  const client = usePublicClient({ chainId: targetNetwork.id });
  const { data } = useQuery({
    queryKey: ["chain-time", targetNetwork.id],
    enabled: Boolean(client),
    queryFn: async () => {
      if (!client) throw new Error("Blockchain client is unavailable");
      return Number((await client.getBlock()).timestamp);
    },
    refetchInterval: 2000,
  });
  return data ?? 0;
}
