"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatEther, parseEther } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import {
  ArrowLeftIcon,
  CheckBadgeIcon,
  ClockIcon,
  DocumentCheckIcon,
  ExclamationTriangleIcon,
  KeyIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
} from "@heroicons/react/24/solid";
import { Address } from "~~/components/scaffold-eth";
import { useDeployedContractInfo, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useChainTime } from "~~/hooks/useChainTime";
import { EnrichedAsset, useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import {
  ASSET_CATEGORIES,
  ATTESTATION_TYPE_LABELS,
  ESCROW_STATUS_LABELS,
  MODE_LABELS,
  formatTimeRemaining,
  getCurrencySymbol,
  isZeroAddress,
  resolveAssetUri,
  sha256Hex,
} from "~~/utils/veriasset";

interface OnchainAttestation {
  uid: string;
  assetId: bigint;
  attType: number;
  attester: `0x${string}`;
  subject: `0x${string}`;
  refUID: string;
  dataHash: string;
  summary: string;
  rating: number;
  timestamp: bigint;
  revoked: boolean;
}

function EscrowStepper({ mode, status }: { mode: number; status: number }) {
  const steps =
    mode === 1
      ? ["Niêm yết thuê", "Đang thuê ERC-4907", "Chờ kiểm tra trả đồ", "Hoàn tất"]
      : ["Niêm yết", "Khóa ký quỹ", "Đã bàn giao", "Hoàn tất"];

  const currentIdx =
    mode === 1
      ? status === 0
        ? 0
        : status === 1
          ? 1
          : status === 7
            ? 2
            : 3
      : status === 0
        ? 0
        : status === 1
          ? 1
          : status === 2
            ? 2
            : 3;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        {steps.map((label, idx) => {
          const done = idx < currentIdx || status === 3;
          const active = idx === currentIdx && status < 3;
          return (
            <div key={label} className="flex-1 space-y-1">
              <div
                className={`h-1.5 rounded-full ${
                  status === 4 ? "bg-error" : done ? "bg-accent" : active ? "bg-primary" : "bg-base-300"
                }`}
              />
              <div
                className={`text-[11px] truncate ${
                  active ? "font-bold text-primary" : done ? "font-semibold text-accent" : "text-base-content/55"
                }`}
              >
                {label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AssetDetailPage() {
  const chainTime = useChainTime();
  const params = useParams();
  const tokenId = Number(params?.id || 0);
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });
  const queryClient = useQueryClient();

  const { assets, isLoading, refetchAll } = useVeriAssetData();
  const asset: EnrichedAsset | undefined = assets.find(a => a.tokenId === tokenId);

  const { data: nftContract } = useDeployedContractInfo("AssetPassportNFT");
  const { data: registryContract } = useDeployedContractInfo("AssetAttestationRegistry");
  const { data: marketContract } = useDeployedContractInfo("AssetMarketplaceEscrow");
  const { data: usdcContract } = useDeployedContractInfo("MockUSDC");

  const { writeContractAsync: writeNFT } = useScaffoldWriteContract("AssetPassportNFT");
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract("AssetMarketplaceEscrow");
  const { writeContractAsync: writeUSDC } = useScaffoldWriteContract("MockUSDC");

  const [rentDays, setRentDays] = useState("2");
  const [bidAmountEth, setBidAmountEth] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState("");
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [activeTab, setActiveTab] = useState<"timeline" | "poe">("timeline");

  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [docSalt, setDocSalt] = useState("");
  const [computedHash, setComputedHash] = useState<string>("");
  const [poeResult, setPoeResult] = useState<boolean | null>(null);

  const [relistMode, setRelistMode] = useState<0 | 1 | 2>(0);
  const [relistPrice, setRelistPrice] = useState("0.5");
  const [relistDeposit, setRelistDeposit] = useState("0.1");
  const [relistDays, setRelistDays] = useState("7");
  const [busy, setBusy] = useState(false);

  const targetSeller = asset?.latestListing?.seller || asset?.owner;

  const { data: extraDetails } = useQuery({
    queryKey: ["asset-details", targetNetwork.id, tokenId, targetSeller],
    enabled: Boolean(publicClient && registryContract && nftContract && tokenId),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!publicClient || !registryContract || !nftContract) return null;
      const [atts, verifiers, royaltyRes, rep, claimable] = await Promise.all([
        publicClient.readContract({
          address: registryContract.address,
          abi: registryContract.abi,
          functionName: "getAssetAttestations",
          args: [BigInt(tokenId)],
        }),
        publicClient.readContract({
          address: registryContract.address,
          abi: registryContract.abi,
          functionName: "getAllVerifiers",
        }),
        publicClient.readContract({
          address: nftContract.address,
          abi: nftContract.abi,
          functionName: "royaltyInfo",
          args: [BigInt(tokenId), 10000n],
        }),
        targetSeller
          ? publicClient.readContract({
              address: registryContract.address,
              abi: registryContract.abi,
              functionName: "getUserReputation",
              args: [targetSeller],
            })
          : Promise.resolve(null),
        marketContract
          ? publicClient.readContract({
              address: marketContract.address,
              abi: marketContract.abi,
              functionName: "claimableNFT",
              args: [BigInt(tokenId)],
            })
          : Promise.resolve("0x0000000000000000000000000000000000000000"),
      ]);

      const nameMap: Record<string, string> = {};
      for (const v of verifiers as readonly { account: string; orgName: string }[]) {
        nameMap[v.account.toLowerCase()] = v.orgName;
      }

      const [, rAmt] = royaltyRes as [string, bigint];
      const repObj = rep as { completedDeals: bigint; totalReviews: bigint; totalScore: bigint } | null;

      return {
        attestations: (atts as unknown as OnchainAttestation[]).map(x => ({
          ...x,
          attType: Number(x.attType),
          rating: Number(x.rating),
        })),
        verifierNames: nameMap,
        royaltyBps: Number(rAmt),
        claimableHolder: String(claimable || ""),
        sellerRep: {
          deals: repObj ? Number(repObj.completedDeals) : 0,
          reviews: repObj ? Number(repObj.totalReviews) : 0,
          score: repObj ? Number(repObj.totalScore) : 0,
        },
      };
    },
  });

  const attestations = extraDetails?.attestations ?? [];
  const verifierNames = extraDetails?.verifierNames ?? {};
  const royaltyBps = extraDetails?.royaltyBps ?? 0;
  const claimableHolder = extraDetails?.claimableHolder ?? "";
  const sellerRep = extraDetails?.sellerRep ?? { deals: 0, reviews: 0, score: 0 };

  const computeAndVerify = async (file: File, salt: string) => {
    if (!publicClient || !nftContract) return;
    setVerifyFile(file);
    const hash = await sha256Hex(file, salt);
    setComputedHash(hash);
    try {
      const matched = await publicClient.readContract({
        address: nftContract.address,
        abi: nftContract.abi,
        functionName: "verifyDocumentHash",
        args: [BigInt(tokenId), hash],
      });
      setPoeResult(Boolean(matched));
    } catch {
      setPoeResult(false);
    }
  };

  const handleFileVerify = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await computeAndVerify(file, docSalt);
  };

  const refreshPageData = async () => {
    await Promise.all([
      refetchAll(),
      queryClient.invalidateQueries({ queryKey: ["asset-details", targetNetwork.id, tokenId] }),
    ]);
  };

  const runTx = async (fn: () => Promise<`0x${string}` | undefined>, successMsg: string) => {
    if (!publicClient) return;
    setBusy(true);
    try {
      const hash = await fn();
      if (!hash) return;
      await publicClient.waitForTransactionReceipt({ hash });
      notification.success(successMsg);
      await refreshPageData();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Giao dịch thất bại");
    } finally {
      setBusy(false);
    }
  };

  const handleRelist = async () => {
    if (!marketContract || !publicClient) return;
    setBusy(true);
    try {
      const approveHash = await writeNFT({
        functionName: "approve",
        args: [marketContract.address, BigInt(tokenId)],
      });
      if (!approveHash) return;
      await publicClient.waitForTransactionReceipt({ hash: approveHash });

      const priceWei = parseEther(relistPrice || "0.1");
      const daysNum = Math.max(1, Number(relistDays || 7));
      let listHash: `0x${string}` | undefined;
      if (relistMode === 0) {
        listHash = await writeMarket({
          functionName: "listAssetForSale",
          args: [BigInt(tokenId), priceWei, BigInt(daysNum * 86400)],
        });
      } else if (relistMode === 1) {
        listHash = await writeMarket({
          functionName: "listAssetForRent",
          args: [BigInt(tokenId), priceWei, parseEther(relistDeposit || "0"), daysNum],
        });
      } else {
        listHash = await writeMarket({
          functionName: "listAssetForAuction",
          args: [BigInt(tokenId), priceWei, BigInt(daysNum * 86400)],
        });
      }
      if (listHash) {
        await publicClient.waitForTransactionReceipt({ hash: listHash });
      }
      notification.success("Đã niêm yết lại tài sản");
      await refreshPageData();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi niêm yết lại");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading && !asset) {
    return (
      <div className="max-w-7xl mx-auto p-8 space-y-6">
        <div className="h-96 rounded-xl bg-base-100 animate-pulse border border-base-300" />
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="max-w-3xl mx-auto p-12 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold">Không tìm thấy Hộ chiếu tài sản #{tokenId}</h1>
        <Link href="/marketplace" className="btn btn-primary">
          Quay lại Chợ tài sản
        </Link>
      </div>
    );
  }

  const category = ASSET_CATEGORIES[asset.category] || ASSET_CATEGORIES[5];
  const listing = asset.latestListing;
  const isOwnerUnlisted =
    asset.owner.toLowerCase() === address?.toLowerCase() &&
    (!listing || listing.status === 3 || listing.status === 5 || listing.status === 6);
  const isSeller = listing && address && listing.seller.toLowerCase() === address.toLowerCase();
  const isBuyer = listing && address && listing.buyer.toLowerCase() === address.toLowerCase();
  const isActiveRenter =
    asset.activeUser !== "0x0000000000000000000000000000000000000000" &&
    address &&
    asset.activeUser.toLowerCase() === address.toLowerCase();

  const avgRating = sellerRep.reviews > 0 ? (sellerRep.score / sellerRep.reviews).toFixed(1) : "Chưa có";

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-base-300 pb-4">
        <Link href="/marketplace" prefetch={true} className="btn btn-ghost btn-sm gap-2 px-2">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Chợ tài sản</span>
        </Link>
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-md bg-base-100 border border-base-300">Hộ chiếu #{asset.tokenId}</span>
          {listing && (
            <span className="px-2.5 py-1 rounded-md bg-base-100 border border-base-300">
              Phiên #{listing.listingId}
            </span>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Left: Passport Document & Specs */}
        <div className="lg:col-span-7 space-y-6">
          <div className="registry-panel overflow-hidden">
            <div className="relative aspect-[16/10] bg-base-200 border-b border-base-300">
              <img
                src={resolveAssetUri(asset.metadata.image)}
                alt={asset.metadata.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-4 left-4 flex flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded-md bg-base-100/95 border border-base-300 text-xs font-semibold">
                  {category.name}
                </span>
                {listing && (
                  <span className="px-2.5 py-1 rounded-md bg-neutral text-neutral-content text-xs font-medium">
                    {MODE_LABELS[listing.mode].label}
                  </span>
                )}
              </div>
              <div className="absolute top-4 right-4">
                {asset.isVerified ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent text-accent-content text-xs font-semibold">
                    <CheckBadgeIcon className="h-4 w-4" />
                    Đã xác thực Onchain
                  </span>
                ) : (
                  <span className="inline-flex items-center px-3 py-1.5 rounded-md bg-base-100/95 border border-base-300 text-xs font-semibold">
                    Chờ tổ chức thẩm định
                  </span>
                )}
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold m-0">{asset.metadata.name}</h1>
                {asset.metadata.location && (
                  <p className="text-sm text-base-content/65 flex items-center gap-1.5 mt-1.5 mb-0">
                    <MapPinIcon className="h-4 w-4 text-primary shrink-0" />
                    {asset.metadata.location}
                  </p>
                )}
              </div>

              <p className="text-sm sm:text-base text-base-content/80 leading-relaxed m-0">
                {asset.metadata.description}
              </p>

              {asset.metadata.attributes && Object.keys(asset.metadata.attributes).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Object.entries(asset.metadata.attributes).map(([k, v]) => (
                    <div key={k} className="p-3 rounded-lg bg-base-200 border border-base-300">
                      <div className="text-[11px] text-base-content/60">{k}</div>
                      <div className="font-semibold text-sm mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-base-300 text-xs">
                <div>
                  <span className="text-base-content/60 block mb-1">Chủ sở hữu hiện tại</span>
                  <Address address={listing && listing.status <= 2 ? listing.seller : asset.owner} size="sm" />
                </div>
                <div>
                  <span className="text-base-content/60 block mb-1">Người tạo gốc</span>
                  <Address address={asset.originalCreator} size="sm" />
                </div>
                <div>
                  <span className="text-base-content/60 block mb-1">Bản quyền ERC-2981</span>
                  <span className="font-bold text-sm tabular-nums">{(royaltyBps / 100).toFixed(1)}%</span>
                </div>
              </div>

              {asset.activeUser !== "0x0000000000000000000000000000000000000000" && (
                <div
                  className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isActiveRenter ? "bg-accent/10 border-accent" : "bg-base-200 border-base-300"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <KeyIcon className="h-5 w-5 text-accent shrink-0" />
                    <div>
                      <div className="font-bold text-sm">
                        {isActiveRenter
                          ? "Bạn đang giữ chìa khóa sử dụng ERC-4907"
                          : "Quyền sử dụng ERC-4907 đang hiệu lực"}
                      </div>
                      <div className="text-xs text-base-content/70 flex items-center gap-1.5 mt-0.5">
                        <span>Người thuê:</span>
                        <Address address={asset.activeUser} size="xs" />
                      </div>
                    </div>
                  </div>
                  <div className="badge badge-accent text-white gap-1 py-3 font-medium">
                    <ClockIcon className="h-3.5 w-3.5" />
                    {formatTimeRemaining(asset.userExpires)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Sticky Escrow Control Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
          <div className="registry-panel p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-base-content/60">Uy tín người bán</div>
              <div className="font-bold text-sm mt-0.5 flex items-center gap-2 tabular-nums">
                <span className="flex items-center gap-1 text-warning">
                  <StarIcon className="h-4 w-4" /> {avgRating}
                </span>
                <span className="text-base-content/40">•</span>
                <span>{sellerRep.deals} giao dịch hoàn tất</span>
              </div>
            </div>
            <Link href="/verify" className="text-xs font-semibold text-primary hover:underline">
              Xem thẩm định
            </Link>
          </div>

          {address && claimableHolder && claimableHolder.toLowerCase() === address.toLowerCase() && (
            <div className="registry-panel p-4 border-accent bg-accent/10 space-y-2.5">
              <div className="text-xs font-bold text-accent">
                Bạn có NFT Hộ chiếu #{asset.tokenId} đang chờ nhận (Pull-NFT)
              </div>
              <p className="text-xs text-base-content/75 m-0">
                Để chống khóa kẹt từ ví hợp đồng, NFT được giữ an toàn để bạn chủ động rút về ví.
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  runTx(
                    () =>
                      writeMarket({
                        functionName: "claimNFT",
                        args: [BigInt(asset.tokenId)],
                      }),
                    "Đã rút Hộ chiếu NFT về ví thành công",
                  )
                }
                className="btn btn-accent text-white btn-sm w-full"
              >
                Nhận NFT về ví (claimNFT)
              </button>
            </div>
          )}

          {listing && (listing.status <= 4 || listing.status === 7) ? (
            <div className="registry-panel p-6 space-y-5 border-primary/30">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{MODE_LABELS[listing.mode].label}</span>
                <span className={`badge ${ESCROW_STATUS_LABELS[listing.status]?.color || "badge-ghost"} font-medium`}>
                  {ESCROW_STATUS_LABELS[listing.status]?.label || "Đang xử lý"}
                </span>
              </div>

              <EscrowStepper mode={listing.mode} status={listing.status} />

              <div className="p-4 rounded-lg bg-base-200 border border-base-300 space-y-1">
                <div className="text-xs text-base-content/65">
                  {listing.mode === 1
                    ? "Giá thuê mỗi ngày"
                    : listing.mode === 2
                      ? listing.escrowedAmount > 0n
                        ? "Giá đặt cao nhất hiện tại"
                        : "Giá khởi điểm"
                      : `Giá ký quỹ Smart Escrow (${getCurrencySymbol(listing.paymentToken)})`}
                </div>
                <div className="font-display text-3xl font-extrabold text-primary tabular-nums">
                  {formatEther(
                    listing.mode === 2 && listing.escrowedAmount > 0n ? listing.escrowedAmount : listing.price,
                  )}{" "}
                  {listing.mode === 0 ? getCurrencySymbol(listing.paymentToken) : "ETH"}
                </div>
                {listing.mode === 1 && (
                  <div className="text-xs text-base-content/75 tabular-nums">
                    Tiền cọc hoàn lại: <strong>{formatEther(listing.securityDeposit)} ETH</strong> • Tối đa{" "}
                    {listing.maxRentDays} ngày
                  </div>
                )}
                {listing.deadline > 0 &&
                  !(listing.mode === 0 && listing.status === 0) &&
                  (listing.status <= 2 || listing.status === 7) && (
                    <div className="text-xs text-base-content/75 flex items-center gap-1 pt-1">
                      <ClockIcon className="h-3.5 w-3.5" />
                      Thời hạn: {formatTimeRemaining(listing.deadline, chainTime)}
                    </div>
                  )}
              </div>

              {listing.mode === 0 && (
                <div className="space-y-2.5">
                  {listing.status === 0 && !isSeller && (
                    <button
                      disabled={busy || !address}
                      onClick={() =>
                        runTx(
                          async () => {
                            if (!isZeroAddress(listing.paymentToken)) {
                              if (!marketContract || !usdcContract || !publicClient) return undefined;
                              const appHash = await writeUSDC({
                                functionName: "approve",
                                args: [marketContract.address, listing.price],
                              });
                              if (!appHash) return undefined;
                              await publicClient.waitForTransactionReceipt({ hash: appHash });
                              return writeMarket({
                                functionName: "fundPurchaseWithToken",
                                args: [BigInt(listing.listingId)],
                              });
                            }
                            return writeMarket({
                              functionName: "fundPurchase",
                              args: [BigInt(listing.listingId)],
                              value: listing.price,
                            });
                          },
                          `Đã khóa ${getCurrencySymbol(listing.paymentToken)} vào Smart Escrow`,
                        )
                      }
                      className="btn btn-primary w-full btn-lg"
                    >
                      {busy
                        ? "Đang xử lý..."
                        : `Khóa ${formatEther(listing.price)} ${getCurrencySymbol(listing.paymentToken)} vào ký quỹ`}
                    </button>
                  )}

                  {listing.status === 0 && isSeller && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "cancelListing",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã hủy niêm yết và trả NFT về ví",
                        )
                      }
                      className="btn btn-outline btn-error w-full"
                    >
                      Hủy niêm yết &amp; thu hồi NFT
                    </button>
                  )}

                  {listing.status === 1 && isSeller && (
                    <button
                      disabled={busy || !chainTime || chainTime >= listing.deadline}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "markDelivered",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã xác nhận bàn giao tài sản",
                        )
                      }
                      className="btn btn-primary w-full"
                    >
                      Xác nhận đã bàn giao
                    </button>
                  )}

                  {(listing.status === 1 || listing.status === 2) && isBuyer && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "confirmReceipt",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Hoàn tất ký quỹ, NFT đã chuyển về ví bạn",
                        )
                      }
                      className="btn btn-accent text-white w-full btn-lg"
                    >
                      Xác nhận đã nhận &amp; giải ngân
                    </button>
                  )}

                  {listing.status === 2 && isSeller && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "confirmReceipt",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã giải ngân sau thời hạn khiếu nại",
                        )
                      }
                      className="btn btn-outline btn-accent w-full"
                    >
                      Giải ngân khi quá hạn xác nhận
                    </button>
                  )}

                  {listing.status === 1 && isBuyer && chainTime >= listing.deadline && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "claimRefundAfterTimeout",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã hoàn tiền ký quỹ do người bán quá hạn bàn giao",
                        )
                      }
                      className="btn btn-outline btn-error w-full"
                    >
                      Hoàn tiền do người bán quá hạn giao
                    </button>
                  )}
                </div>
              )}

              {listing.mode === 1 && (
                <div className="space-y-3">
                  {listing.status === 0 && !isSeller && (
                    <>
                      <div className="form-control">
                        <label className="label py-1">
                          <span className="label-text text-xs font-semibold">
                            Số ngày muốn thuê (1 – {listing.maxRentDays})
                          </span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={listing.maxRentDays}
                          className="input input-bordered input-sm tabular-nums"
                          value={rentDays}
                          onChange={e => setRentDays(e.target.value)}
                        />
                      </div>
                      {(() => {
                        const d = Math.max(1, Math.min(listing.maxRentDays, Number(rentDays || 1)));
                        const total = listing.price * BigInt(d) + listing.securityDeposit;
                        return (
                          <button
                            disabled={busy || !address}
                            onClick={() =>
                              runTx(
                                () =>
                                  writeMarket({
                                    functionName: "rentAsset",
                                    args: [BigInt(listing.listingId), d],
                                    value: total,
                                  }),
                                `Đã thuê ${d} ngày và kích hoạt chìa khóa ERC-4907`,
                              )
                            }
                            className="btn btn-accent text-white w-full btn-lg"
                          >
                            Thuê {d} ngày ({formatEther(total)} ETH)
                          </button>
                        );
                      })()}
                    </>
                  )}

                  {listing.status === 0 && isSeller && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "cancelListing",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã hủy tin cho thuê",
                        )
                      }
                      className="btn btn-outline btn-error w-full"
                    >
                      Hủy cho thuê &amp; thu hồi NFT
                    </button>
                  )}

                  {listing.status === 1 && (isBuyer || isSeller) && (
                    <button
                      disabled={busy || (isSeller && (!chainTime || chainTime < listing.rentalExpires))}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "requestRentalCheckout",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã gửi yêu cầu trả đồ và mở cửa sổ kiểm tra 24 giờ",
                        )
                      }
                      className="btn btn-primary w-full"
                    >
                      {isBuyer ? "Trả tài sản & mở kiểm tra trả đồ" : "Yêu cầu tất toán sau khi hết hạn thuê"}
                    </button>
                  )}

                  {listing.status === 7 && (isBuyer || isSeller) && (
                    <button
                      disabled={busy || (isBuyer && (!chainTime || chainTime < listing.deadline))}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "completeRental",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã kết thúc hợp đồng thuê & hoàn tiền cọc",
                        )
                      }
                      className="btn btn-accent text-white w-full"
                    >
                      {isSeller ? "Xác nhận nguyên vẹn & hoàn cọc" : "Nhận lại cọc sau thời hạn kiểm tra"}
                    </button>
                  )}
                </div>
              )}

              {listing.mode === 2 && (
                <div className="space-y-3">
                  {listing.status === 0 && (
                    <>
                      {!isSeller && (
                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            placeholder={`> ${formatEther(
                              listing.escrowedAmount > 0n ? listing.escrowedAmount : listing.price,
                            )} ETH`}
                            className="input input-bordered flex-1 tabular-nums"
                            value={bidAmountEth}
                            onChange={e => setBidAmountEth(e.target.value)}
                          />
                          <button
                            disabled={busy || !bidAmountEth}
                            onClick={() =>
                              runTx(
                                () =>
                                  writeMarket({
                                    functionName: "placeBid",
                                    args: [BigInt(listing.listingId)],
                                    value: parseEther(bidAmountEth),
                                  }),
                                "Đã đặt giá đấu giá",
                              )
                            }
                            className="btn btn-warning"
                          >
                            Đặt giá
                          </button>
                        </div>
                      )}

                      <button
                        disabled={busy || !chainTime || chainTime < listing.deadline}
                        onClick={() =>
                          runTx(
                            () =>
                              writeMarket({
                                functionName: "finalizeAuction",
                                args: [BigInt(listing.listingId)],
                              }),
                            "Đã kết thúc phiên đấu giá",
                          )
                        }
                        className="btn btn-outline border-base-300 w-full"
                      >
                        Chốt phiên đấu giá
                      </button>
                    </>
                  )}

                  {listing.status === 1 && isSeller && (
                    <button
                      disabled={busy || !chainTime || chainTime >= listing.deadline}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "markDelivered",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã xác nhận giao tài sản",
                        )
                      }
                      className="btn btn-primary w-full"
                    >
                      Xác nhận đã giao hàng
                    </button>
                  )}

                  {(listing.status === 1 || listing.status === 2) && isBuyer && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "confirmReceipt",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã nhận NFT thắng đấu giá",
                        )
                      }
                      className="btn btn-accent text-white w-full"
                    >
                      Xác nhận nhận hàng &amp; nhận NFT
                    </button>
                  )}
                </div>
              )}

              {listing.mode === 2 && (
                <div className="space-y-2">
                  {listing.status === 2 && isSeller && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "confirmReceipt",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã giải ngân sau thời hạn khiếu nại",
                        )
                      }
                      className="btn btn-outline btn-accent w-full"
                    >
                      Giải ngân khi quá hạn xác nhận
                    </button>
                  )}

                  {listing.status === 1 && isBuyer && chainTime >= listing.deadline && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "claimRefundAfterTimeout",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã hoàn tiền ký quỹ do người bán quá hạn bàn giao",
                        )
                      }
                      className="btn btn-outline btn-error w-full"
                    >
                      Hoàn tiền do người bán quá hạn giao
                    </button>
                  )}
                </div>
              )}

              {(listing.status === 1 || listing.status === 2 || listing.status === 7) && (isBuyer || isSeller) && (
                <div className="pt-2 border-t border-base-300">
                  {!showDisputeModal ? (
                    <button
                      type="button"
                      onClick={() => setShowDisputeModal(true)}
                      className="btn btn-ghost btn-xs text-error gap-1 w-full"
                    >
                      <ExclamationTriangleIcon className="h-4 w-4" />
                      Mở tranh chấp trọng tài phi tập trung
                    </button>
                  ) : (
                    <div className="p-3 rounded-lg bg-error/10 border border-error/30 space-y-2">
                      <div className="text-xs font-bold text-error">Gửi bằng chứng tranh chấp</div>
                      <input
                        type="text"
                        placeholder="Link bằng chứng hoặc mô tả sự cố..."
                        className="input input-bordered input-sm w-full"
                        value={disputeEvidence}
                        onChange={e => setDisputeEvidence(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button
                          disabled={busy || !disputeEvidence.trim()}
                          onClick={() =>
                            runTx(
                              () =>
                                writeMarket({
                                  functionName: "openDispute",
                                  args: [BigInt(listing.listingId), disputeEvidence.trim()],
                                }),
                              "Đã mở hồ sơ tranh chấp",
                            )
                          }
                          className="btn btn-error btn-sm flex-1"
                        >
                          Mở tranh chấp
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDisputeModal(false)}
                          className="btn btn-ghost btn-sm"
                        >
                          Đóng
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {listing.status === 4 && (
                <div className="p-4 rounded-lg bg-error/10 border border-error/30 space-y-2">
                  <div className="font-bold text-sm text-error">Đang xét xử Tranh chấp #{listing.disputeId}</div>
                  <p className="text-xs text-base-content/80 m-0">
                    Tiền ký quỹ đang tạm khóa chờ Hội đồng trọng tài bỏ phiếu kín.
                  </p>
                  <Link href="/verify?tab=court" className="btn btn-error btn-sm w-full">
                    Mở Tòa Trọng tài
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="registry-panel p-6 space-y-4">
              {listing && (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Trạng thái phiên trước</span>
                  <span className={`badge ${ESCROW_STATUS_LABELS[listing.status].color}`}>
                    {ESCROW_STATUS_LABELS[listing.status].label}
                  </span>
                </div>
              )}

              {listing && listing.status === 3 && isBuyer && !listing.reviewed && (
                <div className="p-4 rounded-lg bg-warning/10 border border-warning/30 space-y-3">
                  <div className="font-bold text-sm">Đánh giá người bán sau giao dịch</div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button
                        type="button"
                        key={star}
                        onClick={() => setReviewRating(star)}
                        className={`btn btn-xs btn-circle ${
                          star <= reviewRating ? "btn-warning text-white" : "btn-ghost"
                        }`}
                      >
                        ★
                      </button>
                    ))}
                    <span className="text-xs ml-2 font-semibold tabular-nums">{reviewRating}/5 sao</span>
                  </div>
                  <input
                    type="text"
                    placeholder="Nhận xét thực tế về tài sản..."
                    className="input input-bordered input-sm w-full"
                    value={reviewComment}
                    onChange={e => setReviewComment(e.target.value)}
                  />
                  <button
                    disabled={busy || !reviewComment.trim()}
                    onClick={() =>
                      runTx(
                        () =>
                          writeMarket({
                            functionName: "submitReview",
                            args: [BigInt(listing.listingId), reviewRating, reviewComment.trim()],
                          }),
                        "Đã ghi nhận đánh giá lên chuỗi",
                      )
                    }
                    className="btn btn-warning btn-sm w-full"
                  >
                    Gửi đánh giá
                  </button>
                </div>
              )}

              {isOwnerUnlisted ? (
                <div className="space-y-3 pt-2 border-t border-base-300">
                  <div className="font-bold text-sm text-primary">Đăng bán hoặc cho thuê lại tài sản này</div>
                  <select
                    className="select select-bordered select-sm w-full"
                    value={relistMode}
                    onChange={e => setRelistMode(Number(e.target.value) as 0 | 1 | 2)}
                  >
                    <option value={0}>Bán qua Ký quỹ Escrow</option>
                    {category.supportsRent && <option value={1}>Cho thuê (ERC-4907)</option>}
                    <option value={2}>Đấu giá Onchain</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Giá ETH"
                      className="input input-bordered input-sm tabular-nums"
                      value={relistPrice}
                      onChange={e => setRelistPrice(e.target.value)}
                    />
                    <input
                      type="number"
                      min="1"
                      placeholder="Số ngày"
                      className="input input-bordered input-sm tabular-nums"
                      value={relistDays}
                      onChange={e => setRelistDays(e.target.value)}
                    />
                  </div>
                  {relistMode === 1 && (
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Tiền cọc ETH"
                      className="input input-bordered input-sm w-full tabular-nums"
                      value={relistDeposit}
                      onChange={e => setRelistDeposit(e.target.value)}
                    />
                  )}
                  <button disabled={busy} onClick={handleRelist} className="btn btn-primary btn-sm w-full">
                    {busy ? "Đang xử lý..." : "Ủy quyền & niêm yết"}
                  </button>
                </div>
              ) : (
                <p className="text-sm text-base-content/70 m-0">
                  Tài sản hiện không có phiên mở mới. Xem lịch sử hộ chiếu và kiểm chứng tài liệu ở bên dưới.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Tabs: Provenance Timeline & SHA-256 Proof of Existence */}
      <div className="registry-panel p-6 space-y-6">
        <div className="flex flex-wrap gap-2 border-b border-base-300 pb-3">
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "timeline" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setActiveTab("timeline")}
          >
            Lịch sử hộ chiếu ({attestations.length + 1})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "poe" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setActiveTab("poe")}
          >
            Kiểm chứng tài liệu SHA-256
          </button>
        </div>

        {activeTab === "timeline" ? (
          <div className="space-y-3">
            <div className="flex gap-4 p-4 rounded-lg bg-base-200/70 border border-base-300">
              <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <ShieldCheckIcon className="h-5 w-5" />
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm">Khởi tạo Hộ chiếu NFT #{asset.tokenId}</span>
                  <span className="text-xs text-base-content/60 tabular-nums">
                    {new Date(asset.createdAt * 1000).toLocaleString("vi-VN")}
                  </span>
                </div>
                <div className="text-xs text-base-content/75 flex items-center gap-1.5">
                  <span>Người tạo:</span>
                  <Address address={asset.originalCreator} size="xs" />
                </div>
                {asset.documentHash !== "0x0000000000000000000000000000000000000000000000000000000000000000" && (
                  <div className="text-[11px] font-mono text-base-content/65 break-all">
                    SHA-256: {asset.documentHash}
                  </div>
                )}
              </div>
            </div>

            {attestations.map(att => {
              const info = ATTESTATION_TYPE_LABELS[att.attType] || ATTESTATION_TYPE_LABELS[0];
              const orgName = verifierNames[att.attester.toLowerCase()];
              return (
                <div
                  key={att.uid}
                  className={`flex gap-4 p-4 rounded-lg border ${
                    att.revoked ? "bg-error/5 border-error/25 opacity-60" : "bg-base-100 border-base-300"
                  }`}
                >
                  <div className="h-9 w-9 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
                    {att.attType === 4 ? (
                      <StarIcon className="h-5 w-5 text-warning" />
                    ) : (
                      <CheckBadgeIcon className="h-5 w-5" />
                    )}
                  </div>
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`badge ${info.badge} badge-sm font-medium`}>{info.label}</span>
                        {orgName && <span className="font-bold text-sm">{orgName}</span>}
                        {att.attType === 4 && <span className="text-xs font-bold text-warning">★ {att.rating}/5</span>}
                        {att.revoked && <span className="badge badge-error badge-xs">Đã thu hồi</span>}
                      </div>
                      <span className="text-xs text-base-content/60 tabular-nums">
                        {new Date(Number(att.timestamp) * 1000).toLocaleString("vi-VN")}
                      </span>
                    </div>
                    <p className="text-sm m-0">{att.summary}</p>
                    <div className="text-xs text-base-content/65 flex flex-wrap items-center gap-2">
                      <span>Người ký:</span>
                      <Address address={att.attester} size="xs" />
                      <span className="font-mono text-[11px]">UID: {att.uid.slice(0, 14)}...</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-start gap-3">
              <DocumentCheckIcon className="h-6 w-6 text-primary shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display font-bold text-base m-0">Kiểm chứng toàn vẹn hồ sơ</h3>
                <p className="text-xs text-base-content/75 m-0 mt-1">
                  Chọn file hợp đồng, sổ hồng hoặc hóa đơn gốc. Trình duyệt tự băm SHA-256 cục bộ (không tải file lên
                  mạng) và đối chiếu trực tiếp với mã băm trên hợp đồng.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-base-200 border border-base-300 text-xs font-mono break-all">
              <span className="text-base-content/60 block mb-1">Mã băm đang lưu trên chuỗi:</span>
              {asset.documentHash}
            </div>

            {asset.documentHash === "0x0000000000000000000000000000000000000000000000000000000000000000" && (
              <div className="p-3 rounded-lg bg-warning/10 border border-warning/30 text-xs text-base-content">
                Tài sản này chưa có mã băm hồ sơ hợp lệ (đang là 0x00...). Chủ sở hữu cần chọn file hồ sơ bên dưới và
                cập nhật mã băm lên chuỗi trước khi xin chứng nhận xác thực.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text text-xs font-semibold">Chọn hồ sơ gốc để băm cục bộ</span>
                </label>
                <input type="file" className="file-input file-input-bordered w-full" onChange={handleFileVerify} />
              </div>
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text text-xs font-semibold">Secret Salt (nếu có khi tạo)</span>
                </label>
                <input
                  type="text"
                  placeholder="Bỏ trống nếu không dùng salt"
                  className="input input-bordered w-full font-mono text-xs"
                  value={docSalt}
                  onChange={e => {
                    const nextSalt = e.target.value;
                    setDocSalt(nextSalt);
                    if (verifyFile) {
                      void computeAndVerify(verifyFile, nextSalt);
                    }
                  }}
                />
              </div>
            </div>

            {verifyFile && (
              <div
                className={`p-4 rounded-lg border space-y-2 ${
                  poeResult ? "bg-accent/10 border-accent" : "bg-error/10 border-error"
                }`}
              >
                <div className="font-bold text-sm">
                  {poeResult
                    ? "Khớp hoàn toàn: Tài liệu nguyên vẹn 100%, không bị chỉnh sửa."
                    : "Không khớp: Tài liệu này khác với hồ sơ gốc đã ghi trên chuỗi."}
                </div>
                <div className="text-xs font-mono break-all text-base-content/80">SHA-256: {computedHash}</div>
                {address &&
                  asset.owner.toLowerCase() === address.toLowerCase() &&
                  computedHash &&
                  computedHash !== "0x0000000000000000000000000000000000000000000000000000000000000000" &&
                  computedHash !== asset.documentHash && (
                    <button
                      type="button"
                      disabled={busy}
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        void runTx(async () => {
                          const tx = await writeNFT({
                            functionName: "updateDocumentHash",
                            args: [BigInt(tokenId), computedHash as `0x${string}`],
                          });
                          if (tx) setPoeResult(true);
                          return tx;
                        }, "Đã cập nhật mã băm SHA-256 hồ sơ lên chuỗi")
                      }
                    >
                      Cập nhật mã băm hồ sơ lên chuỗi
                    </button>
                  )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
