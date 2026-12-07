"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatEther, parseEther } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { BanknotesIcon, KeyIcon, LockClosedIcon, ShieldCheckIcon, StarIcon } from "@heroicons/react/24/outline";
import { AssetCard } from "~~/components/AssetCard";
import { Address, RainbowKitCustomConnectButton } from "~~/components/scaffold-eth";
import { useDeployedContractInfo, useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import {
  BADGE_LABELS,
  ESCROW_STATUS_LABELS,
  MODE_LABELS,
  formatTimeRemaining,
  getCurrencySymbol,
} from "~~/utils/veriasset";

export default function AccountPage() {
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { assets, listings, refetchAll } = useVeriAssetData();
  const { data: usdcContract } = useDeployedContractInfo("MockUSDC");
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract("AssetMarketplaceEscrow");
  const { writeContractAsync: writeUSDC } = useScaffoldWriteContract("MockUSDC");

  const { data: pendingWei, refetch: refetchPending } = useScaffoldReadContract({
    contractName: "AssetMarketplaceEscrow",
    functionName: "pendingWithdrawals",
    args: [address],
    watch: true,
  });

  const { data: pendingTokenWei, refetch: refetchPendingToken } = useScaffoldReadContract({
    contractName: "AssetMarketplaceEscrow",
    functionName: "pendingTokenWithdrawals",
    args: [address, usdcContract?.address],
    watch: true,
  });

  const { data: usdcBalanceRaw, refetch: refetchUsdcBalance } = useScaffoldReadContract({
    contractName: "MockUSDC",
    functionName: "balanceOf",
    args: [address],
    watch: true,
  });

  const { data: badgesRaw } = useScaffoldReadContract({
    contractName: "ReputationSBT",
    functionName: "getBadgesOf",
    args: [address],
    watch: true,
  });

  const { data: repRaw } = useScaffoldReadContract({
    contractName: "AssetAttestationRegistry",
    functionName: "getUserReputation",
    args: [address],
    watch: true,
  });

  const [tab, setTab] = useState<"owned" | "renting" | "deals" | "badges">("owned");
  const [withdrawing, setWithdrawing] = useState(false);

  if (!address) {
    return (
      <div className="max-w-xl mx-auto p-12 text-center space-y-4">
        <h1 className="font-display text-3xl font-extrabold">Tài khoản &amp; Hồ sơ uy tín</h1>
        <p className="text-sm text-base-content/75">
          Kết nối ví Web3 để xem Hộ chiếu NFT sở hữu, rút tiền ký quỹ và theo dõi huy hiệu Soulbound.
        </p>
        <div className="flex justify-center pt-2">
          <RainbowKitCustomConnectButton />
        </div>
      </div>
    );
  }

  const lower = address.toLowerCase();
  const myOwnedAssets = assets.filter(
    a =>
      a.owner.toLowerCase() === lower ||
      (a.latestListing &&
        a.latestListing.seller.toLowerCase() === lower &&
        (a.latestListing.status <= 2 || a.latestListing.status === 7 || a.latestListing.status === 4)),
  );
  const myRentingAssets = assets.filter(a => a.activeUser.toLowerCase() === lower);
  const myDeals = listings.filter(l => l.seller.toLowerCase() === lower || l.buyer.toLowerCase() === lower);

  const badges = (badgesRaw as any[]) || [];
  const rep = repRaw as any;
  const completedDeals = rep ? Number(rep.completedDeals) : 0;
  const totalReviews = rep ? Number(rep.totalReviews) : 0;
  const totalScore = rep ? Number(rep.totalScore) : 0;
  const avgRating = totalReviews > 0 ? (totalScore / totalReviews).toFixed(1) : "Chưa có";
  const pendingEth = pendingWei ? BigInt(pendingWei as unknown as bigint) : 0n;
  const pendingVusdc = pendingTokenWei ? BigInt(pendingTokenWei as unknown as bigint) : 0n;
  const walletVusdc = usdcBalanceRaw ? BigInt(usdcBalanceRaw as unknown as bigint) : 0n;

  const handleWithdraw = async () => {
    if (!publicClient || pendingEth === 0n) return;
    setWithdrawing(true);
    try {
      const tx = await writeMarket({ functionName: "withdraw" });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success(`Đã rút ${formatEther(pendingEth)} ETH về ví`);
      await Promise.all([refetchPending(), refetchAll()]);
    } catch (err: any) {
      notification.error(err?.shortMessage || "Rút tiền thất bại");
    } finally {
      setWithdrawing(false);
    }
  };

  const handleWithdrawToken = async () => {
    if (!publicClient || !usdcContract || pendingVusdc === 0n) return;
    setWithdrawing(true);
    try {
      const tx = await writeMarket({
        functionName: "withdrawToken",
        args: [usdcContract.address],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success(`Đã rút ${formatEther(pendingVusdc)} VUSDC về ví`);
      await Promise.all([refetchPendingToken(), refetchUsdcBalance(), refetchAll()]);
    } catch (err: any) {
      notification.error(err?.shortMessage || "Rút VUSDC thất bại");
    } finally {
      setWithdrawing(false);
    }
  };

  const handleFaucetUsdc = async () => {
    if (!publicClient) return;
    setWithdrawing(true);
    try {
      const tx = await writeUSDC({
        functionName: "faucetMint",
        args: [parseEther("1000")],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success("Đã nhận 1,000 VUSDC thử nghiệm vào ví");
      await refetchUsdcBalance();
    } catch (err: any) {
      notification.error(err?.shortMessage || "Không thể mint VUSDC");
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 registry-panel p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <span className="text-xs font-semibold text-base-content/60">Hồ sơ ví Onchain</span>
              <div className="mt-1">
                <Address address={address} size="lg" />
              </div>
            </div>
            <Link href="/create" prefetch={true} className="btn btn-primary btn-sm">
              Cấp hộ chiếu mới
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg bg-base-200 border border-base-300">
              <div className="font-display text-2xl font-extrabold text-primary tabular-nums">{completedDeals}</div>
              <div className="text-xs text-base-content/70">Giao dịch hoàn tất</div>
            </div>
            <div className="p-3.5 rounded-lg bg-base-200 border border-base-300">
              <div className="font-display text-2xl font-extrabold text-warning flex items-center gap-1 tabular-nums">
                <StarIcon className="h-5 w-5" /> {avgRating}
              </div>
              <div className="text-xs text-base-content/70">{totalReviews} đánh giá thật</div>
            </div>
            <div className="p-3.5 rounded-lg bg-base-200 border border-base-300">
              <div className="font-display text-2xl font-extrabold text-accent tabular-nums">{badges.length}</div>
              <div className="text-xs text-base-content/70">Huy hiệu SBT</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 registry-panel p-6 flex flex-col justify-between gap-4 border-accent/40">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-accent">
              <BanknotesIcon className="h-5 w-5" />
              <span>Số dư chờ rút (Pull-Payment)</span>
            </div>
            <p className="text-xs text-base-content/70 m-0">
              Gồm tiền bán hàng, hoàn cọc thuê, hoàn tiền đấu giá bị vượt giá và bản quyền ERC-2981.
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-base-300">
            <div className="flex items-center justify-between gap-4">
              <div className="font-display text-2xl font-extrabold tabular-nums">{formatEther(pendingEth)} ETH</div>
              <button
                disabled={withdrawing || pendingEth === 0n}
                onClick={handleWithdraw}
                className="btn btn-accent text-white btn-sm"
              >
                {withdrawing ? "Đang rút..." : "Rút ETH về ví"}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-display text-lg font-bold tabular-nums">{formatEther(pendingVusdc)} VUSDC</div>
                <div className="text-[11px] text-base-content/65 tabular-nums">
                  Số dư VUSDC trong ví: {formatEther(walletVusdc)} VUSDC
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={withdrawing}
                  onClick={handleFaucetUsdc}
                  className="btn btn-outline border-base-300 btn-xs"
                >
                  +1,000 VUSDC
                </button>
                <button
                  disabled={withdrawing || pendingVusdc === 0n}
                  onClick={handleWithdrawToken}
                  className="btn btn-primary btn-xs"
                >
                  Rút VUSDC
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-base-100 border border-base-300 p-1 rounded-lg w-fit">
        <button
          type="button"
          className={`btn btn-sm ${tab === "owned" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("owned")}
        >
          Tài sản sở hữu ({myOwnedAssets.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === "renting" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("renting")}
        >
          Đang thuê ERC-4907 ({myRentingAssets.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === "deals" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("deals")}
        >
          Lịch sử Escrow ({myDeals.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === "badges" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("badges")}
        >
          Huy hiệu Soulbound ({badges.length})
        </button>
      </div>

      {tab === "owned" && (
        <div>
          {myOwnedAssets.length === 0 ? (
            <div className="registry-panel p-10 text-center space-y-3">
              <p className="font-semibold m-0">Bạn chưa sở hữu Hộ chiếu NFT nào.</p>
              <Link href="/create" className="btn btn-primary btn-sm">
                Cấp hộ chiếu đầu tiên
              </Link>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {myOwnedAssets.map(a => (
                <AssetCard key={a.tokenId} asset={a} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "renting" && (
        <div>
          {myRentingAssets.length === 0 ? (
            <div className="registry-panel p-10 text-center text-sm text-base-content/70">
              Bạn chưa thuê tài sản nào qua chuẩn ERC-4907.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {myRentingAssets.map(a => (
                <div key={a.tokenId} className="space-y-2">
                  <div className="px-3.5 py-2 rounded-lg bg-accent/10 border border-accent flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-accent">
                      <KeyIcon className="h-4 w-4" /> Chìa khóa số đang mở
                    </span>
                    <span className="tabular-nums">{formatTimeRemaining(a.userExpires)}</span>
                  </div>
                  <AssetCard asset={a} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "deals" && (
        <div className="registry-panel overflow-x-auto">
          {myDeals.length === 0 ? (
            <div className="p-10 text-center text-sm text-base-content/70">
              Chưa có giao dịch Escrow nào liên quan đến ví này.
            </div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Phiên</th>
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
                      <td className="font-mono tabular-nums">#{l.listingId}</td>
                      <td className="font-semibold tabular-nums">Hộ chiếu #{l.tokenId}</td>
                      <td>{role}</td>
                      <td>
                        <span className={`badge badge-sm ${MODE_LABELS[l.mode]?.color}`}>
                          {MODE_LABELS[l.mode]?.label}
                        </span>
                      </td>
                      <td className="font-bold tabular-nums">
                        {formatEther(l.escrowedAmount > 0n ? l.escrowedAmount : l.price)}{" "}
                        {getCurrencySymbol(l.paymentToken)}
                      </td>
                      <td>
                        <span className={`badge badge-sm ${ESCROW_STATUS_LABELS[l.status]?.color}`}>
                          {ESCROW_STATUS_LABELS[l.status]?.label}
                        </span>
                      </td>
                      <td>
                        <Link
                          href={`/asset/${l.tokenId}`}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Chi tiết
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
          <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 text-xs flex items-center gap-2">
            <LockClosedIcon className="h-4 w-4 text-primary shrink-0" />
            <span>
              Huy hiệu uy tín chuẩn <strong>ERC-5192 Soulbound Token</strong> gắn cố định với ví của bạn và không thể
              chuyển nhượng.
            </span>
          </div>

          {badges.length === 0 ? (
            <div className="registry-panel p-10 text-center text-sm text-base-content/70">
              Hoàn tất một giao dịch Smart Escrow để tự động nhận Huy hiệu Soulbound đầu tiên.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {badges.map(b => {
                const info = BADGE_LABELS[Number(b.badgeType)] || BADGE_LABELS[0];
                return (
                  <div key={Number(b.tokenId)} className={`registry-panel border-t-2 ${info.color} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <span className="badge badge-sm bg-base-200 border-base-300 text-base-content text-xs gap-1 font-mono tabular-nums">
                        <LockClosedIcon className="h-3 w-3" /> Soulbound #{Number(b.tokenId)}
                      </span>
                      <ShieldCheckIcon className="h-5 w-5 text-primary" />
                    </div>
                    <div className="font-display text-lg font-extrabold text-base-content">{info.title}</div>
                    <p className="text-xs text-base-content/75 m-0">{info.subtitle}</p>
                    <div className="text-[11px] text-base-content/60 pt-2 border-t border-base-300 tabular-nums">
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
