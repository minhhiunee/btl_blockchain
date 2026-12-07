import React from "react";
import Link from "next/link";
import { hardhat } from "viem/chains";
import { MagnifyingGlassIcon, WrenchScrewdriverIcon } from "@heroicons/react/24/outline";
import { SwitchTheme } from "~~/components/SwitchTheme";
import { Faucet } from "~~/components/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";

export const Footer = () => {
  const { targetNetwork } = useTargetNetwork();
  const isLocalNetwork = targetNetwork.id === hardhat.id;

  return (
    <footer className="border-t border-base-300 bg-base-100 py-6 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold">
            VeriAsset — Sổ đăng ký Hộ chiếu Tài sản &amp; Ký quỹ Onchain
          </div>
          <div className="text-xs text-base-content/65">
            Chuẩn hỗ trợ: ERC-721, ERC-4907 (Cho thuê), ERC-2981 (Bản quyền), ERC-5192 (Soulbound)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLocalNetwork && (
            <>
              <Faucet />
              <Link href="/blockexplorer" className="btn btn-outline btn-sm gap-1.5 border-base-300">
                <MagnifyingGlassIcon className="h-4 w-4" />
                <span>Trình khám phá khối</span>
              </Link>
              <Link href="/debug" className="btn btn-outline btn-sm gap-1.5 border-base-300">
                <WrenchScrewdriverIcon className="h-4 w-4" />
                <span>Debug Contract</span>
              </Link>
            </>
          )}
          <SwitchTheme />
        </div>
      </div>
    </footer>
  );
};
