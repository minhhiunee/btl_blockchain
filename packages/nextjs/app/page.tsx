"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatEther } from "viem";
import { CheckBadgeIcon, DocumentCheckIcon, LockClosedIcon, ScaleIcon } from "@heroicons/react/24/solid";
import { AssetCard } from "~~/components/AssetCard";
import { Address } from "~~/components/scaffold-eth";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { ASSET_CATEGORIES, getCurrencySymbol, resolveAssetUri } from "~~/utils/veriasset";

export default function HomePage() {
  const { assets, listings, isLoading } = useVeriAssetData();
  const { data: indexerData } = useQuery({
    queryKey: ["veriasset-indexer"],
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await fetch("/api/indexer?limit=6");
      return res.json();
    },
  });
  const recentEvents: { type: string; label: string; blockNumber: number; txHash: string; detail: string }[] =
    indexerData?.events ?? [];

  const verifiedCount = assets.filter(a => a.isVerified).length;
  const activeListingsCount = listings.filter(l => l.status === 0 || l.status === 1 || l.status === 2).length;
  const specimenAsset = assets.find(a => a.isVerified) || assets[0];
  const featuredAssets = assets.slice(0, 6);

  return (
    <div className="flex flex-col pb-16">
      {/* Asymmetric Notarial Hero + Live Passport Specimen */}
      <section className="border-b border-base-300 bg-base-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-base-content">
              Hộ chiếu tài sản số và giao dịch ký quỹ minh bạch trên chuỗi.
            </h1>

            <p className="text-base sm:text-lg text-base-content/75 max-w-xl leading-relaxed m-0">
              Mỗi bất động sản, xe cộ, thiết bị hay hàng xa xỉ được cấp một NFT định danh nguồn gốc, xác thực bởi cơ
              quan thẩm định và bảo vệ thanh toán qua hợp đồng ký quỹ cùng trọng tài Commit–Reveal.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/marketplace" prefetch={true} className="btn btn-primary btn-md sm:btn-lg px-6">
                Khám phá chợ tài sản
              </Link>
              <Link href="/create" prefetch={true} className="btn btn-outline btn-md sm:btn-lg border-base-300 px-6">
                Cấp hộ chiếu mới
              </Link>
            </div>
          </div>

          {/* Signature Visual Moment: Live Interactive Passport Specimen */}
          <div className="lg:col-span-6">
            <div className="registry-document p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-base-300 pb-3">
                <div className="flex items-center gap-2">
                  <DocumentCheckIcon className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold text-base-content/80">Hồ sơ Hộ chiếu Onchain</span>
                </div>
                <span className="font-mono text-xs text-base-content/60 tabular-nums">
                  {specimenAsset ? `VPASS #${specimenAsset.tokenId}` : "Chuẩn ERC-721 / 4907"}
                </span>
              </div>

              {specimenAsset ? (
                <Link href={`/asset/${specimenAsset.tokenId}`} className="block group space-y-4">
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    <div className="w-full sm:w-44 aspect-[4/3] rounded-lg overflow-hidden border border-base-300 bg-base-200 shrink-0">
                      <img
                        src={resolveAssetUri(specimenAsset.metadata.image)}
                        alt={specimenAsset.metadata.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge badge-sm bg-base-200 border-base-300 font-semibold">
                          {ASSET_CATEGORIES[specimenAsset.category]?.name}
                        </span>
                        {specimenAsset.isVerified && (
                          <span className="badge badge-accent badge-sm text-white gap-1 font-semibold">
                            <CheckBadgeIcon className="h-3.5 w-3.5" />
                            Đã xác thực
                          </span>
                        )}
                      </div>
                      <h2 className="font-display text-lg font-bold group-hover:text-primary transition-colors m-0 truncate">
                        {specimenAsset.metadata.name}
                      </h2>
                      <div className="text-xs text-base-content/70 flex items-center gap-1.5">
                        <span>Chủ sở hữu:</span>
                        <Address
                          address={
                            specimenAsset.latestListing && specimenAsset.latestListing.status <= 2
                              ? specimenAsset.latestListing.seller
                              : specimenAsset.owner
                          }
                          size="xs"
                          disableAddressLink
                        />
                      </div>
                      {specimenAsset.latestListing && (
                        <div className="text-sm font-bold text-primary tabular-nums">
                          {formatEther(specimenAsset.latestListing.price)}{" "}
                          {getCurrencySymbol(specimenAsset.latestListing.paymentToken)}
                          {specimenAsset.latestListing.mode === 1 ? " / ngày" : ""}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-base-100 border border-base-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="text-base-content/60 block">Mã băm hồ sơ pháp lý (SHA-256)</span>
                      <span className="font-mono text-[11px] truncate block text-base-content/85">
                        {specimenAsset.documentHash}
                      </span>
                    </div>
                    <span className="text-primary font-semibold shrink-0">Mở hộ chiếu</span>
                  </div>
                </Link>
              ) : (
                <div className="py-10 text-center space-y-2">
                  <div className="text-sm font-semibold">Đang đồng bộ sổ đăng ký tài sản...</div>
                  <p className="text-xs text-base-content/65 m-0">
                    Kết nối mạng local Hardhat để xem các hộ chiếu mẫu.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Horizontal Registry Ledger Strip (live onchain counts only) */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6">
        <div className="registry-panel grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-base-300">
          <div className="p-4 sm:p-5">
            <div className="text-xs text-base-content/65">Hộ chiếu NFT đã cấp</div>
            <div className="font-display text-2xl sm:text-3xl font-extrabold text-primary tabular-nums mt-1">
              {assets.length}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs text-base-content/65">Đã xác thực nguồn gốc</div>
            <div className="font-display text-2xl sm:text-3xl font-extrabold text-accent tabular-nums mt-1">
              {verifiedCount}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs text-base-content/65">Giao dịch đang mở / ký quỹ</div>
            <div className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums mt-1">
              {activeListingsCount}
            </div>
          </div>
        </div>
      </section>

      {/* Category Directory */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold m-0">Danh mục tài sản được chứng thực</h2>
            <p className="text-sm text-base-content/70 m-0 mt-1">
              Mỗi nhóm ngành gắn với đơn vị thẩm định riêng và thuộc tính chuẩn hóa.
            </p>
          </div>
          <Link href="/marketplace" prefetch={true} className="text-sm font-semibold text-primary hover:underline">
            Xem tất cả tài sản
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {ASSET_CATEGORIES.map(cat => (
            <Link
              key={cat.id}
              href={`/marketplace?category=${cat.id}`}
              prefetch={true}
              className="p-4 rounded-xl bg-base-100 border border-base-300 hover:border-primary/60 transition-colors flex flex-col gap-1.5"
            >
              <div className="font-display font-bold text-sm text-base-content">{cat.name}</div>
              <div className="text-xs text-base-content/60 line-clamp-2">{cat.verifierExample}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Assets */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold m-0">Tài sản đang niêm yết</h2>
            <p className="text-sm text-base-content/70 m-0 mt-1">
              Giao dịch trực tiếp qua ký quỹ thông minh, thuê ERC-4907 hoặc đấu giá công khai.
            </p>
          </div>
          <Link href="/create" prefetch={true} className="btn btn-primary btn-sm">
            Cấp hộ chiếu mới
          </Link>
        </div>

        {isLoading && featuredAssets.length === 0 ? (
          <div className="registry-panel p-10 text-center space-y-2">
            <span className="loading loading-spinner loading-sm text-primary" />
            <p className="text-sm font-medium text-base-content/75 m-0">Đang tải danh sách tài sản từ chuỗi...</p>
          </div>
        ) : featuredAssets.length === 0 ? (
          <div className="registry-panel p-10 text-center space-y-3">
            <p className="font-semibold text-base m-0">Chưa có tài sản nào trên mạng hiện tại.</p>
            <p className="text-sm text-base-content/70 m-0">
              Khởi tạo tài sản đầu tiên để kiểm tra luồng cấp hộ chiếu và ký quỹ.
            </p>
            <Link href="/create" className="btn btn-primary btn-sm">
              Cấp hộ chiếu tài sản
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredAssets.map(asset => (
              <AssetCard key={asset.tokenId} asset={asset} />
            ))}
          </div>
        )}
      </section>

      {/* Grounded 4-Column Trust Lifecycle */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-14">
        <div className="mb-5">
          <h2 className="font-display text-2xl font-bold m-0">Quy trình bảo chứng bốn lớp</h2>
          <p className="text-sm text-base-content/70 m-0 mt-1">
            Kết nối định danh tài sản thực, chữ ký tổ chức thẩm định, khóa ký quỹ và trọng tài phi tập trung.
          </p>
        </div>

        <div className="registry-panel grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-base-300">
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-primary tabular-nums">01</span>
              <DocumentCheckIcon className="h-4 w-4 text-base-content/60 shrink-0" />
            </div>
            <div className="font-display font-bold text-sm text-base-content">Cấp Hộ chiếu NFT</div>
            <p className="text-xs text-base-content/75 leading-relaxed m-0">
              Khởi tạo NFT chuẩn ERC-721 / ERC-4907 / ERC-2981 kèm mã băm SHA-256 hồ sơ gốc để đối chiếu toàn vẹn tài
              liệu.
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-primary tabular-nums">02</span>
              <CheckBadgeIcon className="h-4 w-4 text-base-content/60 shrink-0" />
            </div>
            <div className="font-display font-bold text-sm text-base-content">Thẩm định nguồn gốc</div>
            <p className="text-xs text-base-content/75 leading-relaxed m-0">
              Đơn vị đăng kiểm, văn phòng đất đai hoặc hãng sản xuất ký chứng nhận Attestation theo đúng danh mục cấp
              phép.
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-primary tabular-nums">03</span>
              <LockClosedIcon className="h-4 w-4 text-base-content/60 shrink-0" />
            </div>
            <div className="font-display font-bold text-sm text-base-content">Ký quỹ Smart Escrow</div>
            <p className="text-xs text-base-content/75 leading-relaxed m-0">
              ETH thanh toán hoặc tiền cọc được khóa an toàn trong hợp đồng và chỉ giải ngân qua Pull-Payment khi hoàn
              tất bàn giao.
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-primary tabular-nums">04</span>
              <ScaleIcon className="h-4 w-4 text-base-content/60 shrink-0" />
            </div>
            <div className="font-display font-bold text-sm text-base-content">Trọng tài &amp; Huy hiệu SBT</div>
            <p className="text-xs text-base-content/75 leading-relaxed m-0">
              Tranh chấp xét xử qua bỏ phiếu kín Commit–Reveal; giao dịch thành công mở đánh giá thật và cấp Soulbound
              ERC-5192.
            </p>
          </div>
        </div>
      </section>

      {/* Live Indexed Protocol Activity */}
      {recentEvents.length > 0 && (
        <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-12">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-bold m-0">Nhật ký sự kiện Onchain gần nhất</h2>
              <p className="text-xs text-base-content/65 m-0 mt-0.5">
                Đồng bộ tự động từ Blockchain Indexer (Block #{indexerData?.blockNumber ?? 0})
              </p>
            </div>
          </div>
          <div className="registry-panel divide-y divide-base-300">
            {recentEvents.map((ev, idx) => (
              <div key={`${ev.txHash}-${idx}`} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="badge badge-sm bg-base-200 border-base-300 font-semibold shrink-0">{ev.label}</span>
                  <span className="font-medium truncate">{ev.detail}</span>
                </div>
                <span className="font-mono text-base-content/60 tabular-nums shrink-0">Block #{ev.blockNumber}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
