"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckBadgeIcon, MagnifyingGlassIcon, PlusCircleIcon } from "@heroicons/react/24/outline";
import { AssetCard } from "~~/components/AssetCard";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { ASSET_CATEGORIES } from "~~/utils/veriasset";

function MarketplaceContent() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("category");

  const { assets, isLoading, error, refetchAll } = useVeriAssetData();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<number | "all">(
    initialCat !== null ? Number(initialCat) : "all",
  );
  const [selectedMode, setSelectedMode] = useState<number | "all">("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"newest" | "price-asc" | "price-desc">("newest");

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = assets.filter(asset => {
      if (selectedCategory !== "all" && asset.category !== selectedCategory) return false;
      if (verifiedOnly && !asset.isVerified) return false;
      if (selectedMode !== "all") {
        if (!asset.latestListing || asset.latestListing.mode !== selectedMode) return false;
      }
      if (activeOnly) {
        if (!asset.latestListing || asset.latestListing.status > 2) return false;
      }
      if (q) {
        const matchName = asset.metadata.name.toLowerCase().includes(q);
        const matchLoc = (asset.metadata.location || "").toLowerCase().includes(q);
        const matchDesc = asset.metadata.description.toLowerCase().includes(q);
        const matchId = `#${asset.tokenId}` === q || String(asset.tokenId) === q;
        if (!matchName && !matchLoc && !matchDesc && !matchId) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "price-asc") {
        const pa = a.latestListing?.price ?? 0n;
        const pb = b.latestListing?.price ?? 0n;
        return pa < pb ? -1 : pa > pb ? 1 : 0;
      }
      if (sortBy === "price-desc") {
        const pa = a.latestListing?.price ?? 0n;
        const pb = b.latestListing?.price ?? 0n;
        return pa > pb ? -1 : pa < pb ? 1 : 0;
      }
      return b.tokenId - a.tokenId;
    });
  }, [assets, searchQuery, selectedCategory, selectedMode, verifiedOnly, activeOnly, sortBy]);

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-base-300 pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight m-0">Chợ tài sản Onchain</h1>
          <p className="text-sm text-base-content/70 m-0 mt-1">
            Tra cứu hộ chiếu tài sản, lọc chứng nhận nguồn gốc và thực hiện giao dịch qua Smart Escrow.
          </p>
        </div>
        <Link href="/create" prefetch={true} className="btn btn-primary gap-2 shrink-0">
          <PlusCircleIcon className="h-5 w-5" />
          <span>Cấp hộ chiếu mới</span>
        </Link>
      </div>

      {error && (
        <div role="alert" className="alert alert-error">
          <span>Không đọc được blockchain. Kiểm tra node local và chạy deploy trước khi tải lại.</span>
          <button className="btn btn-sm" onClick={() => refetchAll()}>
            Thử lại
          </button>
        </div>
      )}
      {/* Filter Workbench */}
      <div className="registry-panel p-4 sm:p-5 space-y-4">
        <div className="grid md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 relative">
            <MagnifyingGlassIcon className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-base-content/50" />
            <input
              type="text"
              placeholder="Tìm theo tên tài sản, khu vực hoặc mã #1..."
              className="input input-bordered w-full pl-10 text-sm"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="md:col-span-3">
            <select
              className="select select-bordered w-full text-sm"
              value={selectedMode}
              onChange={e => setSelectedMode(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">Tất cả hình thức</option>
              <option value="0">Bán (Ký quỹ Escrow)</option>
              <option value="1">Cho thuê (ERC-4907)</option>
              <option value="2">Đấu giá Onchain</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              className="select select-bordered w-full text-sm"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as "newest" | "price-asc" | "price-desc")}
            >
              <option value="newest">Mới nhất</option>
              <option value="price-asc">Giá tăng dần</option>
              <option value="price-desc">Giá giảm dần</option>
            </select>
          </div>

          <div className="md:col-span-2 flex items-center md:justify-end">
            <label className="cursor-pointer flex items-center gap-2 text-sm font-medium select-none">
              <input
                type="checkbox"
                className="toggle toggle-accent toggle-sm"
                checked={verifiedOnly}
                onChange={e => setVerifiedOnly(e.target.checked)}
              />
              <span className="flex items-center gap-1">
                <CheckBadgeIcon className="h-4 w-4 text-accent" />
                Đã xác thực
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-base-300">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className={`btn btn-xs ${selectedCategory === "all" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setSelectedCategory("all")}
            >
              Tất cả ({assets.length})
            </button>
            {ASSET_CATEGORIES.map(cat => (
              <button
                type="button"
                key={cat.id}
                className={`btn btn-xs ${selectedCategory === cat.id ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <label className="cursor-pointer flex items-center gap-2 text-xs text-base-content/75 select-none">
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-primary"
              checked={activeOnly}
              onChange={e => setActiveOnly(e.target.checked)}
            />
            Chỉ hiện phiên đang hoạt động
          </label>
        </div>
      </div>

      {/* Results */}
      {isLoading && assets.length === 0 ? (
        <div className="registry-panel p-12 text-center space-y-2">
          <span className="loading loading-spinner loading-sm text-primary" />
          <p className="text-sm font-medium text-base-content/75 m-0">Đang tải danh sách tài sản từ chuỗi...</p>
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="registry-panel p-12 text-center space-y-3">
          <p className="text-base font-bold m-0">Không có tài sản khớp với bộ lọc hiện tại</p>
          <p className="text-sm text-base-content/70 m-0">Đặt lại điều kiện tìm kiếm hoặc tạo mới một tài sản.</p>
          <button
            type="button"
            className="btn btn-outline btn-sm border-base-300"
            onClick={() => {
              setSearchQuery("");
              setSelectedCategory("all");
              setSelectedMode("all");
              setVerifiedOnly(false);
              setActiveOnly(false);
            }}
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredAssets.map(asset => (
            <AssetCard key={asset.tokenId} asset={asset} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function MarketplacePage() {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto p-10">Đang tải chợ tài sản...</div>}>
      <MarketplaceContent />
    </Suspense>
  );
}
