"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
import { EnrichedAsset, useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import {
  ASSET_CATEGORIES,
  ATTESTATION_TYPE_LABELS,
  ESCROW_STATUS_LABELS,
  MODE_LABELS,
  formatTimeRemaining,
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

export default function AssetDetailPage() {
  const params = useParams();
  const tokenId = Number(params?.id || 0);
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { assets, isLoading, refetchAll } = useVeriAssetData();
  const asset: EnrichedAsset | undefined = assets.find(a => a.tokenId === tokenId);

  const { data: nftContract } = useDeployedContractInfo("AssetPassportNFT");
  const { data: registryContract } = useDeployedContractInfo("AssetAttestationRegistry");
  const { data: marketContract } = useDeployedContractInfo("AssetMarketplaceEscrow");

  const { writeContractAsync: writeNFT } = useScaffoldWriteContract("AssetPassportNFT");
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract("AssetMarketplaceEscrow");

  const [attestations, setAttestations] = useState<OnchainAttestation[]>([]);
  const [verifierNames, setVerifierNames] = useState<Record<string, string>>({});
  const [sellerRep, setSellerRep] = useState<{ deals: number; reviews: number; score: number }>({
    deals: 0,
    reviews: 0,
    score: 0,
  });
  const [royaltyBps, setRoyaltyBps] = useState<number>(0);

  // Action states
  const [rentDays, setRentDays] = useState("2");
  const [bidAmountEth, setBidAmountEth] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState("");
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [activeTab, setActiveTab] = useState<"timeline" | "poe">("timeline");

  // Proof of Existence states
  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [computedHash, setComputedHash] = useState<string>("");
  const [poeResult, setPoeResult] = useState<boolean | null>(null);

  // Secondary re-list states (when owner holds unlisted NFT)
  const [relistMode, setRelistMode] = useState<0 | 1 | 2>(0);
  const [relistPrice, setRelistPrice] = useState("0.5");
  const [relistDeposit, setRelistDeposit] = useState("0.1");
  const [relistDays, setRelistDays] = useState("7");
  const [busy, setBusy] = useState(false);

  const loadExtraDetails = useCallback(async () => {
    if (!publicClient || !registryContract || !nftContract || !tokenId) return;
    try {
      const [atts, verifiers, royaltyRes] = await Promise.all([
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
      ]);

      const nameMap: Record<string, string> = {};
      for (const v of verifiers as any[]) {
        nameMap[v.account.toLowerCase()] = v.orgName;
      }
      setVerifierNames(nameMap);
      setAttestations(
        (atts as unknown as OnchainAttestation[]).map(x => ({
          ...x,
          attType: Number(x.attType),
          rating: Number(x.rating),
        })),
      );
      const [, rAmt] = royaltyRes as [string, bigint];
      setRoyaltyBps(Number(rAmt));

      const targetSeller = asset?.latestListing?.seller || asset?.owner;
      if (targetSeller) {
        const rep = (await publicClient.readContract({
          address: registryContract.address,
          abi: registryContract.abi,
          functionName: "getUserReputation",
          args: [targetSeller as `0x${string}`],
        })) as any;
        setSellerRep({
          deals: Number(rep.completedDeals),
          reviews: Number(rep.totalReviews),
          score: Number(rep.totalScore),
        });
      }
    } catch (e) {
      console.error("Failed loading extra details:", e);
    }
  }, [publicClient, registryContract, nftContract, tokenId, asset?.latestListing?.seller, asset?.owner]);

  useEffect(() => {
    loadExtraDetails();
  }, [loadExtraDetails]);

  const handleFileVerify = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !publicClient || !nftContract) return;
    setVerifyFile(file);
    const hash = await sha256Hex(file);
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

  const runTx = async (fn: () => Promise<`0x${string}` | undefined>, successMsg: string) => {
    if (!publicClient) return;
    setBusy(true);
    try {
      const hash = await fn();
      if (!hash) return;
      await publicClient.waitForTransactionReceipt({ hash });
      notification.success(successMsg);
      await refetchAll();
      await loadExtraDetails();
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
      notification.success("Đã niêm yết lại tài sản thành công!");
      await refetchAll();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi niêm yết lại");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading && !asset) {
    return (
      <div className="max-w-6xl mx-auto p-10 space-y-6">
        <div className="h-96 rounded-2xl bg-base-100 animate-pulse border border-base-300" />
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="max-w-3xl mx-auto p-12 text-center space-y-4">
        <h1 className="text-2xl font-bold">Không tìm thấy Hộ chiếu tài sản #{tokenId}</h1>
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
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link href="/marketplace" className="btn btn-ghost btn-sm gap-2">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Quay lại Chợ tài sản</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-base-100 border border-base-300">
            Passport #{asset.tokenId}
          </span>
          {listing && (
            <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-base-100 border border-base-300">
              Listing #{listing.listingId}
            </span>
          )}
        </div>
      </div>

      {/* Main Split View */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Left: Media & Attributes */}
        <div className="lg:col-span-7 space-y-6">
          <div className="glass-card overflow-hidden">
            <div className="relative h-80 sm:h-96 bg-base-200">
              <img
                src={resolveAssetUri(asset.metadata.image)}
                alt={asset.metadata.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-4 left-4 flex flex-wrap gap-2">
                <span className={`badge ${category.badgeClass} font-semibold shadow`}>{category.name}</span>
                {listing && (
                  <span className={`badge ${MODE_LABELS[listing.mode].color} font-semibold shadow`}>
                    {MODE_LABELS[listing.mode].label}
                  </span>
                )}
              </div>
              <div className="absolute top-4 right-4">
                {asset.isVerified ? (
                  <span className="badge badge-success gap-1.5 text-white font-semibold shadow-md py-3">
                    <CheckBadgeIcon className="h-4 w-4" />
                    Đã xác thực Onchain
                  </span>
                ) : (
                  <span className="badge badge-warning gap-1.5 font-semibold shadow-md py-3">
                    Chờ tổ chức thẩm định
                  </span>
                )}
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold">{asset.metadata.name}</h1>
                {asset.metadata.location && (
                  <p className="text-sm opacity-70 flex items-center gap-1.5 mt-1 mb-0">
                    <MapPinIcon className="h-4 w-4 text-primary" />
                    {asset.metadata.location}
                  </p>
                )}
              </div>

              <p className="text-sm sm:text-base opacity-85 leading-relaxed m-0">{asset.metadata.description}</p>

              {/* Dynamic Attributes */}
              {asset.metadata.attributes && Object.keys(asset.metadata.attributes).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                  {Object.entries(asset.metadata.attributes).map(([k, v]) => (
                    <div key={k} className="p-3 rounded-xl bg-base-200 border border-base-300">
                      <div className="text-[11px] uppercase tracking-wider opacity-60">{k}</div>
                      <div className="font-bold text-sm mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Passport Metadata Strip */}
              <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-base-300 text-xs">
                <div>
                  <span className="opacity-60 block mb-1">Chủ sở hữu hiện tại</span>
                  <Address address={listing && listing.status <= 2 ? listing.seller : asset.owner} size="sm" />
                </div>
                <div>
                  <span className="opacity-60 block mb-1">Người tạo gốc (Creator)</span>
                  <Address address={asset.originalCreator} size="sm" />
                </div>
                <div>
                  <span className="opacity-60 block mb-1">Bản quyền ERC-2981</span>
                  <span className="font-bold text-sm">{(royaltyBps / 100).toFixed(1)}%</span>
                </div>
              </div>

              {/* ERC-4907 Active Digital Key Banner */}
              {asset.activeUser !== "0x0000000000000000000000000000000000000000" && (
                <div
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isActiveRenter ? "bg-accent/15 border-accent" : "bg-base-200 border-base-300"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <KeyIcon className="h-6 w-6 text-accent shrink-0" />
                    <div>
                      <div className="font-bold text-sm">
                        {isActiveRenter
                          ? "Bạn đang giữ Chìa khóa số ERC-4907!"
                          : "Quyền sử dụng ERC-4907 đang hoạt động"}
                      </div>
                      <div className="text-xs opacity-75 flex items-center gap-1.5 mt-0.5">
                        <span>Người thuê:</span>
                        <Address address={asset.activeUser} size="xs" />
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-semibold badge badge-accent gap-1 py-3">
                    <ClockIcon className="h-3.5 w-3.5" />
                    Hết hạn: {formatTimeRemaining(asset.userExpires)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Smart Escrow / Rent / Auction Panel */}
        <div className="lg:col-span-5 space-y-5">
          {/* Seller Reputation Card */}
          <div className="glass-card p-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs opacity-60">Uy tín người bán</div>
              <div className="font-bold text-sm mt-0.5 flex items-center gap-2">
                <span className="flex items-center gap-1 text-warning">
                  <StarIcon className="h-4 w-4" /> {avgRating}
                </span>
                <span className="opacity-50">•</span>
                <span>{sellerRep.deals} giao dịch thành công</span>
              </div>
            </div>
            <Link href="/verify" className="btn btn-ghost btn-xs">
              Xem thẩm định →
            </Link>
          </div>

          {/* Listing Transaction Box */}
          {listing && listing.status <= 4 ? (
            <div className="glass-card p-6 space-y-5 border-primary/25">
              <div className="flex items-center justify-between">
                <span className={`badge ${MODE_LABELS[listing.mode].color} font-semibold`}>
                  {MODE_LABELS[listing.mode].label}
                </span>
                <span className={`badge ${ESCROW_STATUS_LABELS[listing.status].color} font-semibold`}>
                  {ESCROW_STATUS_LABELS[listing.status].label}
                </span>
              </div>

              {/* Price Display */}
              <div className="p-4 rounded-xl bg-base-200 border border-base-300 space-y-1">
                <div className="text-xs opacity-65">
                  {listing.mode === 1
                    ? "Giá thuê mỗi ngày"
                    : listing.mode === 2
                      ? listing.escrowedAmount > 0n
                        ? "Giá đặt cao nhất hiện tại"
                        : "Giá khởi điểm đấu giá"
                      : "Giá mua qua Smart Escrow"}
                </div>
                <div className="text-3xl font-extrabold text-primary">
                  {formatEther(
                    listing.mode === 2 && listing.escrowedAmount > 0n ? listing.escrowedAmount : listing.price,
                  )}{" "}
                  ETH
                </div>
                {listing.mode === 1 && (
                  <div className="text-xs opacity-75">
                    Tiền cọc hoàn lại: <strong>{formatEther(listing.securityDeposit)} ETH</strong> • Tối đa{" "}
                    {listing.maxRentDays} ngày
                  </div>
                )}
                {listing.deadline > 0 && listing.status <= 2 && (
                  <div className="text-xs opacity-75 flex items-center gap-1 pt-1">
                    <ClockIcon className="h-3.5 w-3.5" />
                    Thời hạn: {formatTimeRemaining(listing.deadline)}
                  </div>
                )}
              </div>

              {/* SALE FLOW */}
              {listing.mode === 0 && (
                <div className="space-y-3">
                  {listing.status === 0 && !isSeller && (
                    <button
                      disabled={busy || !address}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "fundPurchase",
                              args: [BigInt(listing.listingId)],
                              value: listing.price,
                            }),
                          "Đã khóa ETH vào Smart Escrow!",
                        )
                      }
                      className="btn btn-primary w-full btn-lg rounded-xl"
                    >
                      {busy ? "Đang xử lý..." : `Mua & Khóa ${formatEther(listing.price)} ETH vào Escrow`}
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
                      className="btn btn-outline btn-error w-full rounded-xl"
                    >
                      Hủy niêm yết &amp; Thu hồi NFT
                    </button>
                  )}

                  {listing.status === 1 && isSeller && (
                    <button
                      disabled={busy}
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
                      className="btn btn-primary w-full rounded-xl"
                    >
                      Xác nhận Đã bàn giao tài sản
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
                          "Hoàn tất giao dịch! NFT đã chuyển về ví bạn.",
                        )
                      }
                      className="btn btn-success text-white w-full btn-lg rounded-xl"
                    >
                      Xác nhận Đã nhận hàng &amp; Giải ngân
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
                          "Đã giải ngân sau khi hết thời hạn khiếu nại",
                        )
                      }
                      className="btn btn-outline btn-success w-full rounded-xl"
                    >
                      Giải ngân (nếu đã quá hạn xác nhận)
                    </button>
                  )}
                </div>
              )}

              {/* RENTAL FLOW */}
              {listing.mode === 1 && (
                <div className="space-y-3">
                  {listing.status === 0 && !isSeller && (
                    <>
                      <div className="form-control">
                        <label className="label">
                          <span className="label-text font-semibold">
                            Số ngày muốn thuê (1 – {listing.maxRentDays})
                          </span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={listing.maxRentDays}
                          className="input input-bordered rounded-xl"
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
                                `Thuê thành công ${d} ngày! Bạn đã nhận chìa khóa ERC-4907.`,
                              )
                            }
                            className="btn btn-accent text-white w-full btn-lg rounded-xl"
                          >
                            Thuê {d} ngày (Tổng {formatEther(total)} ETH)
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
                      className="btn btn-outline btn-error w-full rounded-xl"
                    >
                      Hủy cho thuê &amp; Thu hồi NFT
                    </button>
                  )}

                  {listing.status === 1 && (isBuyer || isSeller) && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "completeRental",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã kết thúc thuê & hoàn tiền cọc qua Pull-Payment!",
                        )
                      }
                      className="btn btn-primary w-full rounded-xl"
                    >
                      {isBuyer ? "Trả tài sản & Nhận lại tiền cọc" : "Kết thúc hợp đồng (sau khi hết hạn)"}
                    </button>
                  )}
                </div>
              )}

              {/* AUCTION FLOW */}
              {listing.mode === 2 && (
                <div className="space-y-3">
                  {listing.status === 0 && (
                    <>
                      {!isSeller && (
                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            placeholder={`Tối thiểu > ${formatEther(
                              listing.escrowedAmount > 0n ? listing.escrowedAmount : listing.price,
                            )} ETH`}
                            className="input input-bordered flex-1 rounded-xl"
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
                                "Đặt giá đấu giá thành công!",
                              )
                            }
                            className="btn btn-warning rounded-xl"
                          >
                            Đặt giá
                          </button>
                        </div>
                      )}

                      <button
                        disabled={busy}
                        onClick={() =>
                          runTx(
                            () =>
                              writeMarket({
                                functionName: "finalizeAuction",
                                args: [BigInt(listing.listingId)],
                              }),
                            "Đã kết thúc đấu giá!",
                          )
                        }
                        className="btn btn-outline w-full rounded-xl"
                      >
                        Kết thúc đấu giá (khi hết giờ)
                      </button>
                    </>
                  )}

                  {listing.status === 1 && isSeller && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        runTx(
                          () =>
                            writeMarket({
                              functionName: "markDelivered",
                              args: [BigInt(listing.listingId)],
                            }),
                          "Đã xác nhận giao tài sản cho người thắng đấu giá",
                        )
                      }
                      className="btn btn-primary w-full rounded-xl"
                    >
                      Xác nhận Đã giao hàng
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
                          "Hoàn tất đấu giá & nhận NFT!",
                        )
                      }
                      className="btn btn-success text-white w-full rounded-xl"
                    >
                      Xác nhận nhận hàng &amp; Nhận NFT
                    </button>
                  )}
                </div>
              )}

              {/* Dispute Trigger (Buyer or Seller during Funded/Delivered) */}
              {(listing.status === 1 || listing.status === 2) && (isBuyer || isSeller) && (
                <div className="pt-2 border-t border-base-300">
                  {!showDisputeModal ? (
                    <button
                      onClick={() => setShowDisputeModal(true)}
                      className="btn btn-ghost btn-xs text-error gap-1 w-full"
                    >
                      <ExclamationTriangleIcon className="h-4 w-4" />
                      Gặp sự cố? Mở tranh chấp Trọng tài phi tập trung
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-error/10 border border-error/30 space-y-2">
                      <div className="text-xs font-bold text-error">Gửi bằng chứng tranh chấp lên Tòa Trọng tài</div>
                      <input
                        type="text"
                        placeholder="Link bằng chứng / mô tả lý do tranh chấp..."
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
                              "Đã mở hồ sơ tranh chấp! Chuyển sang Tòa Trọng tài.",
                            )
                          }
                          className="btn btn-error btn-sm flex-1"
                        >
                          Xác nhận Mở tranh chấp
                        </button>
                        <button onClick={() => setShowDisputeModal(false)} className="btn btn-ghost btn-sm">
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {listing.status === 4 && (
                <div className="p-4 rounded-xl bg-error/10 border border-error/30 space-y-2">
                  <div className="font-bold text-sm text-error">Giao dịch đang có Tranh chấp #{listing.disputeId}</div>
                  <p className="text-xs opacity-80 m-0">
                    Tiền ký quỹ đang được khóa chờ Hội đồng Trọng tài bỏ phiếu kín Commit–Reveal.
                  </p>
                  <Link href="/verify?tab=court" className="btn btn-error btn-sm w-full">
                    Đi tới Tòa Trọng tài →
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="glass-card p-6 space-y-4">
              {listing && (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Trạng thái gần nhất</span>
                  <span className={`badge ${ESCROW_STATUS_LABELS[listing.status].color}`}>
                    {ESCROW_STATUS_LABELS[listing.status].label}
                  </span>
                </div>
              )}

              {/* Verified Post-Escrow Review Form */}
              {listing && listing.status === 3 && isBuyer && !listing.reviewed && (
                <div className="p-4 rounded-xl bg-warning/10 border border-warning/30 space-y-3">
                  <div className="font-bold text-sm">Đánh giá người bán (chỉ dành cho người đã mua thật)</div>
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
                    <span className="text-xs ml-2 font-semibold">{reviewRating}/5 sao</span>
                  </div>
                  <input
                    type="text"
                    placeholder="Nhận xét về tài sản và người bán..."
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
                        "Đã ghi nhận đánh giá xác thực lên chuỗi!",
                      )
                    }
                    className="btn btn-warning btn-sm w-full"
                  >
                    Gửi Đánh giá Onchain
                  </button>
                </div>
              )}

              {/* Secondary Market Re-list for current NFT Owner */}
              {isOwnerUnlisted ? (
                <div className="space-y-3 pt-2 border-t border-base-300">
                  <div className="font-bold text-sm text-primary">
                    Bạn đang sở hữu Hộ chiếu NFT này — Đăng bán/cho thuê lại
                  </div>
                  <select
                    className="select select-bordered select-sm w-full rounded-xl"
                    value={relistMode}
                    onChange={e => setRelistMode(Number(e.target.value) as 0 | 1 | 2)}
                  >
                    <option value={0}>Bán lại qua Ký quỹ Escrow</option>
                    {category.supportsRent && <option value={1}>Cho thuê (ERC-4907)</option>}
                    <option value={2}>Mở đấu giá Onchain</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Giá ETH"
                      className="input input-bordered input-sm rounded-xl"
                      value={relistPrice}
                      onChange={e => setRelistPrice(e.target.value)}
                    />
                    <input
                      type="number"
                      min="1"
                      placeholder="Số ngày"
                      className="input input-bordered input-sm rounded-xl"
                      value={relistDays}
                      onChange={e => setRelistDays(e.target.value)}
                    />
                  </div>
                  {relistMode === 1 && (
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Tiền cọc ETH"
                      className="input input-bordered input-sm w-full rounded-xl"
                      value={relistDeposit}
                      onChange={e => setRelistDeposit(e.target.value)}
                    />
                  )}
                  <button disabled={busy} onClick={handleRelist} className="btn btn-primary btn-sm w-full rounded-xl">
                    {busy ? "Đang xử lý..." : "Approve & Niêm yết ngay"}
                  </button>
                </div>
              ) : (
                <p className="text-sm opacity-70 m-0">
                  Tài sản hiện không trong phiên giao dịch mới. Bạn có thể kiểm tra toàn bộ lịch sử và xác thực tài liệu
                  ở bên dưới.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Tabs: Provenance Timeline & SHA-256 Proof of Existence */}
      <div className="glass-card p-6 space-y-6">
        <div className="tabs tabs-boxed w-fit bg-base-200 p-1 rounded-xl">
          <button
            className={`tab rounded-lg font-semibold ${activeTab === "timeline" ? "tab-active" : ""}`}
            onClick={() => setActiveTab("timeline")}
          >
            Hộ chiếu &amp; Lịch sử tài sản ({attestations.length + 1})
          </button>
          <button
            className={`tab rounded-lg font-semibold ${activeTab === "poe" ? "tab-active" : ""}`}
            onClick={() => setActiveTab("poe")}
          >
            Kiểm chứng tài liệu (SHA-256)
          </button>
        </div>

        {activeTab === "timeline" ? (
          <div className="space-y-4">
            {/* Minting Event */}
            <div className="flex gap-4 p-4 rounded-xl bg-base-200/70 border border-base-300">
              <div className="h-10 w-10 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <ShieldCheckIcon className="h-5 w-5" />
              </div>
              <div className="space-y-1 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm">Khởi tạo Hộ chiếu tài sản NFT #{asset.tokenId}</span>
                  <span className="text-xs opacity-60">{new Date(asset.createdAt * 1000).toLocaleString("vi-VN")}</span>
                </div>
                <div className="text-xs opacity-75 flex items-center gap-1.5">
                  <span>Người tạo gốc:</span>
                  <Address address={asset.originalCreator} size="xs" />
                </div>
                {asset.documentHash !== "0x0000000000000000000000000000000000000000000000000000000000000000" && (
                  <div className="text-[11px] font-mono opacity-65 break-all">
                    Document SHA-256: {asset.documentHash}
                  </div>
                )}
              </div>
            </div>

            {/* Attestations & Reviews */}
            {attestations.map(att => {
              const info = ATTESTATION_TYPE_LABELS[att.attType] || ATTESTATION_TYPE_LABELS[0];
              const orgName = verifierNames[att.attester.toLowerCase()];
              return (
                <div
                  key={att.uid}
                  className={`flex gap-4 p-4 rounded-xl border ${
                    att.revoked ? "bg-error/5 border-error/25 opacity-60" : "bg-base-100 border-base-300"
                  }`}
                >
                  <div className="h-10 w-10 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0">
                    {att.attType === 4 ? (
                      <StarIcon className="h-5 w-5 text-warning" />
                    ) : (
                      <CheckBadgeIcon className="h-5 w-5" />
                    )}
                  </div>
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`badge ${info.badge} badge-sm font-semibold`}>{info.label}</span>
                        {orgName && <span className="font-bold text-sm">{orgName}</span>}
                        {att.attType === 4 && <span className="text-xs font-bold text-warning">★ {att.rating}/5</span>}
                        {att.revoked && <span className="badge badge-error badge-xs">Đã thu hồi</span>}
                      </div>
                      <span className="text-xs opacity-60">
                        {new Date(Number(att.timestamp) * 1000).toLocaleString("vi-VN")}
                      </span>
                    </div>
                    <p className="text-sm m-0">{att.summary}</p>
                    <div className="text-xs opacity-70 flex flex-wrap items-center gap-2">
                      <span>Người ký:</span>
                      <Address address={att.attester} size="xs" />
                      <span className="font-mono text-[10px] opacity-60">UID: {att.uid.slice(0, 14)}...</span>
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
                <h3 className="font-bold text-base">Kiểm chứng toàn vẹn hồ sơ (Proof of Existence)</h3>
                <p className="text-xs opacity-75 m-0">
                  Tải lên file hợp đồng, sổ hồng, hóa đơn hoặc giấy đăng kiểm gốc. Trình duyệt sẽ băm SHA-256 cục bộ
                  (không gửi file lên mạng) và đối chiếu trực tiếp với mã băm lưu trên Smart Contract.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-base-200 border border-base-300 text-xs font-mono break-all">
              <span className="opacity-60 block mb-1">Mã băm đang lưu trên Blockchain:</span>
              {asset.documentHash}
            </div>

            <input
              type="file"
              className="file-input file-input-bordered w-full rounded-xl"
              onChange={handleFileVerify}
            />

            {verifyFile && (
              <div
                className={`p-4 rounded-xl border space-y-1 ${
                  poeResult ? "bg-success/10 border-success" : "bg-error/10 border-error"
                }`}
              >
                <div className="font-bold text-sm">
                  {poeResult
                    ? "✅ KHỚP HOÀN TOÀN: Tài liệu nguyên vẹn 100%, không bị chỉnh sửa."
                    : "❌ KHÔNG KHỚP: Tài liệu này khác với hồ sơ gốc đã ghi trên chuỗi."}
                </div>
                <div className="text-xs font-mono break-all opacity-80">SHA-256 của file bạn chọn: {computedHash}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
