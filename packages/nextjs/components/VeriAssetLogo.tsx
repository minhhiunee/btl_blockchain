import React from "react";

export const VeriAssetLogo = ({ className = "h-8 w-auto" }: { className?: string }) => {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" className="fill-primary" />
        <path
          d="M16 6.5L23.5 9.8V15.6C23.5 20.6 20.3 25 16 26.4C11.7 25 8.5 20.6 8.5 15.6V9.8L16 6.5Z"
          fill="white"
          fillOpacity="0.16"
          stroke="white"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M12.6 16.2L15 18.6L19.8 13.4"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-display font-extrabold text-lg tracking-tight text-base-content">VeriAsset</span>
    </div>
  );
};
