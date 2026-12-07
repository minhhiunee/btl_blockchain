"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bars3Icon,
  BuildingStorefrontIcon,
  HomeIcon,
  PlusCircleIcon,
  ShieldCheckIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import { VeriAssetLogo } from "~~/components/VeriAssetLogo";
import { FaucetButton, RainbowKitCustomConnectButton } from "~~/components/scaffold-eth";
import { useOutsideClick } from "~~/hooks/scaffold-eth";

type HeaderMenuLink = {
  label: string;
  href: string;
  icon?: React.ReactNode;
};

export const menuLinks: HeaderMenuLink[] = [
  {
    label: "Trang chủ",
    href: "/",
    icon: <HomeIcon className="h-4 w-4" />,
  },
  {
    label: "Chợ tài sản",
    href: "/marketplace",
    icon: <BuildingStorefrontIcon className="h-4 w-4" />,
  },
  {
    label: "Cấp hộ chiếu",
    href: "/create",
    icon: <PlusCircleIcon className="h-4 w-4" />,
  },
  {
    label: "Thẩm định & Trọng tài",
    href: "/verify",
    icon: <ShieldCheckIcon className="h-4 w-4" />,
  },
  {
    label: "Tài khoản",
    href: "/account",
    icon: <UserCircleIcon className="h-4 w-4" />,
  },
];

export const HeaderMenuLinks = () => {
  const pathname = usePathname();

  return (
    <>
      {menuLinks.map(({ label, href, icon }) => {
        const isActive = pathname === href || (href !== "/" && pathname.startsWith(href));
        return (
          <li key={href}>
            <Link
              href={href}
              prefetch={true}
              className={`relative py-2 px-3 text-sm font-medium rounded-lg gap-2 inline-flex items-center transition-colors active:scale-[0.98] ${
                isActive
                  ? "text-primary font-semibold bg-primary/8"
                  : "text-base-content/75 hover:text-base-content hover:bg-base-200"
              }`}
            >
              {icon}
              <span>{label}</span>
              {isActive && (
                <span className="hidden lg:block absolute bottom-0 left-3 right-3 h-0.5 bg-primary rounded-full" />
              )}
            </Link>
          </li>
        );
      })}
    </>
  );
};

export const Header = () => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const burgerMenuRef = useRef<HTMLDivElement>(null);
  useOutsideClick(
    burgerMenuRef,
    useCallback(() => setIsDrawerOpen(false), []),
  );

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawerOpen]);

  return (
    <header className="sticky top-0 z-30 navbar bg-base-100 border-b border-base-300 min-h-[64px] px-3 sm:px-6 justify-between">
      <div className="navbar-start w-auto">
        <div className="lg:hidden dropdown" ref={burgerMenuRef}>
          <button
            type="button"
            aria-label="Mở menu"
            aria-expanded={isDrawerOpen}
            aria-controls="mobile-nav-drawer"
            className="btn btn-ghost min-h-[44px] min-w-[44px] px-2 mr-1"
            onClick={() => setIsDrawerOpen(prev => !prev)}
          >
            <Bars3Icon className="h-5 w-5" />
          </button>
          {isDrawerOpen && (
            <ul
              id="mobile-nav-drawer"
              className="menu menu-compact dropdown-content mt-3 p-2 shadow-lg bg-base-100 border border-base-300 rounded-xl w-60 gap-1"
              onClick={() => setIsDrawerOpen(false)}
            >
              <HeaderMenuLinks />
            </ul>
          )}
        </div>
        <Link href="/" prefetch={true} className="flex items-center mr-6 shrink-0">
          <VeriAssetLogo />
        </Link>
        <ul className="hidden lg:flex lg:flex-nowrap items-center gap-1">
          <HeaderMenuLinks />
        </ul>
      </div>
      <div className="navbar-end flex-grow gap-2">
        <RainbowKitCustomConnectButton />
        <FaucetButton />
      </div>
    </header>
  );
};
