"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatEther } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { BanknotesIcon, KeyIcon, LockClosedIcon, ShieldCheckIcon, StarIcon } from "@heroicons/react/24/outline";
import { AssetCard } from "~~/components/AssetCard";
import { Address, RainbowKitCustomConnectButton } from "~~/components/scaffold-eth";
import { useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import { BADGE_LABELS, ESCROW_STATUS_LABELS, MODE_LABELS, formatTimeRemaining } from "~~/utils/veriasset";

export default function AccountPage() {
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { assets, listings, refetchAll } = useVeriAssetData();
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract("AssetMarketplaceEscrow");

  const { data: pendingWei, refetch: refetchPending } = useScaffoldReadContract({
    contractName: "AssetMarketplaceEscrow",
    functionName: "pendingWithdrawals",
    args: [address],
  });

  const { data: badgesRaw } = useScaffoldReadContract({
    contractName: "ReputationSBT",
    functionName: "getBadgesOf",
    args: [address],
  });

  const { data: repRaw } = useScaffoldReadContract({
    contractName: "AssetAttestationRegistry",
    functionName: "getUserReputation",
    args: [address],
  });

  const [tab, setTab] = useState<"owned" | "renting" | "deals" | "badges">("owned");
  const [withdrawing, setWithdrawing] = useState(false);

  if (!address) {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center space-y-5">
        <h1 className="text-3xl font-extrabold">Tài khoản &amp; Hồ sơ Uy tín</h1>
        <p className="opacity-75">Kết nối ví Web3 của bạn để quản lý Hộ chiếu NFT, tiền ký quỹ và huy hiệu SBT.</p>
        <div className="flex justify-center">
          <RainbowKitCustomConnectButton />
        </div>
      </div>
    );
  }

  const lower = address.toLowerCase();
  const myOwnedAssets = assets.filter(
    a =>
      a.owner.toLowerCase() === lower ||
      (a.latestListing && a.latestListing.seller.toLowerCase() === lower && a.latestListing.status <= 2),
  );
  const myRentingAssets = assets.filter(a => a.activeUser.toLowerCase() === lower);
  const myDeals = listings.filter(l => l.seller.toLowerCase() === lower || l.buyer.toLowerCase() === lower);

  const badges = (badgesRaw as any[]) || [];
  const rep = repRaw as any;
  const completedDeals = rep ? Number(rep.completedDeals) : 0;
  const totalReviews = rep ? Number(rep.totalReviews) : 0;
  const totalScore = rep ? Number(rep.totalScore) : 0;
  const avgRating = totalReviews > 0 ? (totalScore / totalReviews).toFixed(1) : "—";
  const pendingEth = pendingWei ? BigInt(pendingWei as unknown as bigint) : 0n;

  const handleWithdraw = async () => {
    if (!publicClient || pendingEth === 0n) return;
    setWithdrawing(true);
    try {
      const tx = await writeMarket({ functionName: "withdraw" });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success(`Đã rút ${formatEther(pendingEth)} ETH về ví!`);
      await Promise.all([refetchPending(), refetchAll()]);
    } catch (err: any) {
      notification.error(err?.shortMessage || "Rút tiền thất bại");
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Top Profile & Pull-Payment Banner */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <span className="text-xs uppercase tracking-wider opacity-60 font-semibold">Hồ sơ ví Onchain</span>
              <div className="mt-1">
                <Address address={address} size="lg" />
              </div>
            </div>
            <Link href="/create" className="btn btn-primary btn-sm rounded-xl">
              + Tạo tài sản mới
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-base-200 border border-base-300">
              <div className="text-2xl font-extrabold text-primary">{completedDeals}</div>
              <div className="text-xs opacity-70">Giao dịch hoàn tất</div>
            </div>
            <div className="p-3.5 rounded-xl bg-base-200 border border-base-300">
              <div className="text-2xl font-extrabold text-warning flex items-center gap-1">
                <StarIcon className="h-5 w-5" /> {avgRating}
              </div>
              <div className="text-xs opacity-70">{totalReviews} đánh giá thật</div>
            </div>
            <div className="p-3.5 rounded-xl bg-base-200 border border-base-300">
              <div className="text-2xl font-extrabold text-accent">{badges.length}</div>
              <div className="text-xs opacity-70">Huy hiệu SBT</div>
            </div>
          </div>
        </div>

        {/* Pull-payment Card */}
        <div className="lg:col-span-5 glass-card p-6 flex flex-col justify-between gap-4 border-accent/30 bg-gradient-to-br from-base-100 to-accent/5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-accent">
              <BanknotesIcon className="h-5 w-5" />
              <span>Số dư chờ rút (Pull-Payment)</span>
            </div>
            <p className="text-xs opacity-75 m-0">
              Bao gồm tiền bán hàng, hoàn cọc thuê, tiền đấu giá bị vượt giá và tiền bản quyền ERC-2981.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <div className="text-3xl font-extrabold">{formatEther(pendingEth)} ETH</div>
            <button
              disabled={withdrawing || pendingEth === 0n}
              onClick={handleWithdraw}
              className="btn btn-accent text-white rounded-xl"
            >
              {withdrawing ? "Đang rút..." : "Rút ETH về ví"}
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="tabs tabs-boxed bg-base-100 border border-base-300 p-1 rounded-xl w-fit flex-wrap">
        <button
          className={`tab rounded-lg font-semibold ${tab === "owned" ? "tab-active" : ""}`}
          onClick={() => setTab("owned")}
        >
          Tài sản của tôi ({myOwnedAssets.length})
        </button>
        <button
          className={`tab rounded-lg font-semibold ${tab === "renting" ? "tab-active" : ""}`}
          onClick={() => setTab("renting")}
        >
          Đang thuê ERC-4907 ({myRentingAssets.length})
        </button>
        <button
          className={`tab rounded-lg font-semibold ${tab === "deals" ? "tab-active" : ""}`}
          onClick={() => setTab("deals")}
        >
          Lịch sử Escrow ({myDeals.length})
        </button>
        <button
          className={`tab rounded-lg font-semibold ${tab === "badges" ? "tab-active" : ""}`}
          onClick={() => setTab("badges")}
        >
          Huy hiệu Soulbound ({badges.length})
        </button>
      </div>

      {/* Tab Content */}
      {tab === "owned" && (
        <div>
          {myOwnedAssets.length === 0 ? (
            <div className="glass-card p-10 text-center space-y-3">
              <p className="font-semibold m-0">Bạn chưa sở hữu Hộ chiếu NFT nào.</p>
              <Link href="/create" className="btn btn-primary btn-sm">
                Tạo tài sản đầu tiên
              </Link>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myOwnedAssets.map(a => (
                <AssetCard key={a.tokenId} asset={a} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "renting" && (
        <div className="space-y-4">
          {myRentingAssets.length === 0 ? (
            <div className="glass-card p-10 text-center text-sm opacity-75">
              Bạn chưa thuê tài sản nào bằng quyền sử dụng ERC-4907.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myRentingAssets.map(a => (
                <div key={a.tokenId} className="space-y-2">
                  <div className="p-3 rounded-xl bg-accent/15 border border-accent flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-accent">
                      <KeyIcon className="h-4 w-4" /> Chìa khóa số đang mở
                    </span>
                    <span>Còn {formatTimeRemaining(a.userExpires)}</span>
                  </div>
                  <AssetCard asset={a} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "deals" && (
        <div className="glass-card overflow-x-auto">
          {myDeals.length === 0 ? (
            <div className="p-10 text-center text-sm opacity-75">
              Chưa có giao dịch Escrow nào liên quan đến ví này.
            </div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Listing</th>
                  <th>Tài sản</th>
                  <th>Vai trò</th>
                  <th>Hình thức</th>
                  <th>Giá trị</th>
                  <th>Trạng thái</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {myDeals.map(l => {
                  const role = l.seller.toLowerCase() === lower ? "Người bán / Cho thuê" : "Người mua / Thuê";
                  return (
                    <tr key={l.listingId}>
                      <td className="font-mono">#{l.listingId}</td>
                      <td className="font-semibold">Passport #{l.tokenId}</td>
                      <td>{role}</td>
                      <td>
                        <span className={`badge badge-sm ${MODE_LABELS[l.mode]?.color}`}>
                          {MODE_LABELS[l.mode]?.label}
                        </span>
                      </td>
                      <td className="font-bold">
                        {formatEther(l.escrowedAmount > 0n ? l.escrowedAmount : l.price)} ETH
                      </td>
                      <td>
                        <span className={`badge badge-sm ${ESCROW_STATUS_LABELS[l.status]?.color}`}>
                          {ESCROW_STATUS_LABELS[l.status]?.label}
                        </span>
                      </td>
                      <td>
                        <Link href={`/asset/${l.tokenId}`} className="btn btn-ghost btn-xs">
                          Chi tiết →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "badges" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-xs flex items-center gap-2">
            <LockClosedIcon className="h-4 w-4 text-primary shrink-0" />
            <span>
              Huy hiệu uy tín tuân thủ chuẩn <strong>ERC-5192 Soulbound Token</strong>: gắn chặt vĩnh viễn với ví của
              bạn, không thể mua bán hay chuyển nhượng để đảm bảo uy tín thực chất.
            </span>
          </div>

          {badges.length === 0 ? (
            <div className="glass-card p-10 text-center text-sm opacity-75">
              Hoàn tất ít nhất 1 giao dịch Smart Escrow để tự động nhận Huy hiệu Soulbound đầu tiên!
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {badges.map(b => {
                const info = BADGE_LABELS[Number(b.badgeType)] || BADGE_LABELS[0];
                return (
                  <div
                    key={Number(b.tokenId)}
                    className={`p-6 rounded-2xl text-white bg-gradient-to-br ${info.color} shadow-lg space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="badge bg-white/20 border-0 text-white text-xs gap-1">
                        <LockClosedIcon className="h-3 w-3" /> Soulbound #{Number(b.tokenId)}
                      </span>
                      <ShieldCheckIcon className="h-6 w-6 opacity-90" />
                    </div>
                    <div className="text-xl font-extrabold">{info.title}</div>
                    <p className="text-xs opacity-90 m-0">{info.subtitle}</p>
                    <div className="text-[11px] opacity-75 pt-2 border-t border-white/20">
                      Cấp ngày: {new Date(Number(b.issuedAt) * 1000).toLocaleDateString("vi-VN")}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
