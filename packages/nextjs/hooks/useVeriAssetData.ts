"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { useDeployedContractInfo } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { AssetMetadata, fetchAssetMetadata } from "~~/utils/veriasset";

export interface OnchainAsset {
  tokenId: bigint;
  category: number;
  originalCreator: `0x${string}`;
  documentHash: `0x${string}`;
  createdAt: bigint;
}

export interface OnchainListing {
  listingId: bigint;
  tokenId: bigint;
  seller: `0x${string}`;
  buyer: `0x${string}`;
  mode: number;
  status: number;
  price: bigint;
  securityDeposit: bigint;
  escrowedAmount: bigint;
  createdAt: bigint;
  deadline: bigint;
  rentalExpires: bigint;
  maxRentDays: number;
  paymentToken: `0x${string}`;
  disputeId: bigint;
  reviewed: boolean;
}

export interface EnrichedAsset {
  tokenId: number;
  category: number;
  originalCreator: `0x${string}`;
  documentHash: `0x${string}`;
  createdAt: number;
  owner: `0x${string}`;
  activeUser: `0x${string}`;
  userExpires: number;
  isVerified: boolean;
  tokenURI: string;
  metadata: AssetMetadata;
  latestListing?: EnrichedListing;
}

export interface EnrichedListing {
  listingId: number;
  tokenId: number;
  seller: `0x${string}`;
  buyer: `0x${string}`;
  mode: number;
  status: number;
  price: bigint;
  securityDeposit: bigint;
  escrowedAmount: bigint;
  createdAt: number;
  deadline: number;
  rentalExpires: number;
  maxRentDays: number;
  paymentToken: `0x${string}`;
  disputeId: number;
  reviewed: boolean;
}

export function useVeriAssetData() {
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });
  const queryClient = useQueryClient();

  const { data: nftContract } = useDeployedContractInfo("AssetPassportNFT");
  const { data: registryContract } = useDeployedContractInfo("AssetAttestationRegistry");
  const { data: marketContract } = useDeployedContractInfo("AssetMarketplaceEscrow");

  const enabled = Boolean(publicClient && nftContract && registryContract && marketContract);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      "veriasset-data",
      targetNetwork.id,
      nftContract?.address,
      registryContract?.address,
      marketContract?.address,
    ],
    enabled,
    staleTime: 20_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: 4000,
    placeholderData: previousData => previousData,
    queryFn: async () => {
      if (!publicClient || !nftContract || !registryContract || !marketContract) {
        return { assets: [] as EnrichedAsset[], listings: [] as EnrichedListing[] };
      }

      const [rawAssets, rawListings] = await Promise.all([
        publicClient.readContract({
          address: nftContract.address,
          abi: nftContract.abi,
          functionName: "getAllAssets",
        }),
        publicClient.readContract({
          address: marketContract.address,
          abi: marketContract.abi,
          functionName: "getAllListings",
        }),
      ]);

      const parsedListings: EnrichedListing[] = (rawListings as unknown as OnchainListing[]).map(l => ({
        listingId: Number(l.listingId),
        tokenId: Number(l.tokenId),
        seller: l.seller,
        buyer: l.buyer,
        mode: Number(l.mode),
        status: Number(l.status),
        price: l.price,
        securityDeposit: l.securityDeposit,
        escrowedAmount: l.escrowedAmount,
        createdAt: Number(l.createdAt),
        deadline: Number(l.deadline),
        rentalExpires: Number(l.rentalExpires),
        maxRentDays: Number(l.maxRentDays),
        paymentToken: l.paymentToken,
        disputeId: Number(l.disputeId),
        reviewed: l.reviewed,
      }));

      const latestByToken = new Map<number, EnrichedListing>();
      for (const l of parsedListings) {
        latestByToken.set(l.tokenId, l);
      }

      const rawAssetArr = rawAssets as unknown as OnchainAsset[];
      const enriched = await Promise.all(
        rawAssetArr.map(async a => {
          const id = Number(a.tokenId);
          const [owner, activeUser, userExpires, isVerified, tokenURI] = await Promise.all([
            publicClient.readContract({
              address: nftContract.address,
              abi: nftContract.abi,
              functionName: "ownerOf",
              args: [a.tokenId],
            }),
            publicClient.readContract({
              address: nftContract.address,
              abi: nftContract.abi,
              functionName: "userOf",
              args: [a.tokenId],
            }),
            publicClient.readContract({
              address: nftContract.address,
              abi: nftContract.abi,
              functionName: "userExpires",
              args: [a.tokenId],
            }),
            publicClient.readContract({
              address: registryContract.address,
              abi: registryContract.abi,
              functionName: "isAssetVerified",
              args: [a.tokenId],
            }),
            publicClient.readContract({
              address: nftContract.address,
              abi: nftContract.abi,
              functionName: "tokenURI",
              args: [a.tokenId],
            }),
          ]);

          const metadata = await fetchAssetMetadata(tokenURI as string);

          return {
            tokenId: id,
            category: Number(a.category),
            originalCreator: a.originalCreator,
            documentHash: a.documentHash,
            createdAt: Number(a.createdAt),
            owner: owner as `0x${string}`,
            activeUser: activeUser as `0x${string}`,
            userExpires: Number(userExpires),
            isVerified: Boolean(isVerified),
            tokenURI: tokenURI as string,
            metadata,
            latestListing: latestByToken.get(id),
          } satisfies EnrichedAsset;
        }),
      );

      return { assets: enriched, listings: parsedListings };
    },
  });

  const refetchAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["veriasset-data"] });
  }, [queryClient]);

  return {
    assets: data?.assets ?? [],
    listings: data?.listings ?? [],
    isLoading: isLoading && !data,
    isFetching,
    error,
    refetchAll,
  };
}
