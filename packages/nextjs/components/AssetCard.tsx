"use client";

import React from "react";
import Link from "next/link";
import { formatEther } from "viem";
import { CheckBadgeIcon, ClockIcon, MapPinIcon } from "@heroicons/react/24/solid";
import { EnrichedAsset } from "~~/hooks/useVeriAssetData";
import { ASSET_CATEGORIES, ESCROW_STATUS_LABELS, MODE_LABELS, resolveAssetUri } from "~~/utils/veriasset";

export const AssetCard = ({ asset }: { asset: EnrichedAsset }) => {
  const category = ASSET_CATEGORIES[asset.category] || ASSET_CATEGORIES[5];
  const listing = asset.latestListing;
  const modeInfo = listing ? MODE_LABELS[listing.mode] : null;
  const statusInfo = listing ? ESCROW_STATUS_LABELS[listing.status] : null;
  const imageSrc = resolveAssetUri(asset.metadata.image);

  return (
    <Link
      href={`/asset/${asset.tokenId}`}
      prefetch={true}
      className="group flex flex-col bg-base-100 border border-base-300 hover:border-primary/60 rounded-xl overflow-hidden transition-colors duration-150 active:scale-[0.995]"
    >
      <div className="relative aspect-[16/10] w-full bg-base-200 overflow-hidden border-b border-base-300">
        <img src={imageSrc} alt={asset.metadata.name} className="h-full w-full object-cover" />
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-md bg-base-100/95 text-base-content text-xs font-semibold border border-base-300">
            {category.name}
          </span>
          {modeInfo && (
            <span className="px-2.5 py-1 rounded-md bg-neutral text-neutral-content text-xs font-medium">
              {modeInfo.label}
            </span>
          )}
        </div>
        <div className="absolute top-3 right-3">
          {asset.isVerified ? (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent text-accent-content text-xs font-semibold"
              title="Đã xác thực nguồn gốc onchain"
            >
              <CheckBadgeIcon className="h-3.5 w-3.5" />
              Đã xác thực
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-base-100/95 text-base-content/80 text-xs font-medium border border-base-300">
              Chờ thẩm định
            </span>
          )}
        </div>
        <div className="absolute bottom-2.5 left-3">
          <span className="px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-mono tabular-nums">
            Hộ chiếu #{asset.tokenId}
          </span>
        </div>
      </div>

      <div className="flex flex-col flex-1 p-4 sm:p-5 gap-3">
        <div>
          <h3 className="font-display font-bold text-base sm:text-lg line-clamp-1 group-hover:text-primary transition-colors m-0">
            {asset.metadata.name}
          </h3>
          {asset.metadata.location && (
            <p className="text-xs text-base-content/65 flex items-center gap-1 mt-1 mb-0">
              <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{asset.metadata.location}</span>
            </p>
          )}
        </div>

        <p className="text-sm text-base-content/75 line-clamp-2 m-0 leading-relaxed">{asset.metadata.description}</p>

        {asset.metadata.attributes && Object.keys(asset.metadata.attributes).length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            {Object.entries(asset.metadata.attributes)
              .slice(0, 2)
              .map(([k, v]) => (
                <div key={k} className="px-2.5 py-1.5 rounded-lg bg-base-200 border border-base-300 text-xs">
                  <span className="text-base-content/60 block truncate">{k}</span>
                  <span className="font-semibold text-base-content truncate block">{v}</span>
                </div>
              ))}
          </div>
        )}

        <div className="mt-auto pt-3 border-t border-base-300 flex items-center justify-between gap-2">
          {listing ? (
            <>
              <div>
                <span className="text-[11px] text-base-content/60 block">
                  {listing.mode === 1
                    ? "Giá thuê mỗi ngày"
                    : listing.mode === 2
                      ? "Giá đấu hiện tại"
                      : "Giá ký quỹ"}
                </span>
                <span className="text-base sm:text-lg font-bold text-primary tabular-nums">
                  {formatEther(
                    listing.mode === 2 && listing.escrowedAmount > 0n ? listing.escrowedAmount : listing.price,
                  )}{" "}
                  ETH
                </span>
              </div>
              <div className="flex flex-col items-end gap-1">
                {statusInfo && (
                  <span className={`badge ${statusInfo.color} badge-sm font-medium`}>{statusInfo.label}</span>
                )}
                {listing.mode === 1 && listing.securityDeposit > 0n && (
                  <span className="text-[11px] text-base-content/60 flex items-center gap-1 tabular-nums">
                    <ClockIcon className="h-3 w-3" /> Cọc {formatEther(listing.securityDeposit)} ETH
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between w-full text-xs">
              <span className="text-base-content/60">Chưa niêm yết</span>
              <span className="font-semibold text-primary">Xem hộ chiếu</span>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
};
