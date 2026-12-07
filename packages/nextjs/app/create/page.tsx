"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeEventLog, parseEther } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import {
  CheckCircleIcon,
  DocumentTextIcon,
  PhotoIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import { useDeployedContractInfo, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { notification } from "~~/utils/scaffold-eth";
import { ASSET_CATEGORIES, AssetCategoryId, sha256Hex } from "~~/utils/veriasset";

export default function CreateAssetPage() {
  const router = useRouter();
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { data: nftContract } = useDeployedContractInfo("AssetPassportNFT");
  const { data: marketContract } = useDeployedContractInfo("AssetMarketplaceEscrow");

  const { writeContractAsync: writeNFT } = useScaffoldWriteContract("AssetPassportNFT");
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract("AssetMarketplaceEscrow");

  const [category, setCategory] = useState<AssetCategoryId>(0);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [royaltyPercent, setRoyaltyPercent] = useState("2.5");

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docHashPreview, setDocHashPreview] = useState<string>(
    "0x0000000000000000000000000000000000000000000000000000000000000000",
  );

  // Listing options
  const [listImmediately, setListImmediately] = useState(true);
  const [mode, setMode] = useState<0 | 1 | 2>(0); // 0=Sale, 1=Rent, 2=Auction
  const [priceEth, setPriceEth] = useState("0.5");
  const [depositEth, setDepositEth] = useState("0.2");
  const [durationDays, setDurationDays] = useState("7");

  const [stepStatus, setStepStatus] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const selectedCatConfig = useMemo(
    () => ASSET_CATEGORIES.find(c => c.id === category) || ASSET_CATEGORIES[0],
    [category],
  );

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleDocChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocFile(file);
    const hash = await sha256Hex(file);
    setDocHashPreview(hash);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) {
      notification.error("Vui lòng kết nối ví trước khi tạo tài sản");
      return;
    }
    if (!name.trim() || !description.trim()) {
      notification.error("Vui lòng nhập đầy đủ tên và mô tả tài sản");
      return;
    }
    if (!nftContract || !marketContract || !publicClient) {
      notification.error("Chưa tìm thấy Smart Contract trên mạng hiện tại");
      return;
    }

    setSubmitting(true);
    try {
      // 1. Upload image + metadata
      setStepStatus("Đang tải ảnh & tạo metadata (IPFS / Local)...");
      const fd = new FormData();
      if (imageFile) fd.append("image", imageFile);
      if (docFile) fd.append("document", docFile);
      const fallbackImg =
        category === 0
          ? "/demo/realestate.svg"
          : category === 1
            ? "/demo/vehicle.svg"
            : category === 3
              ? "/demo/luxury.svg"
              : "/demo/electronics.svg";

      fd.append(
        "metadata",
        JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          location: location.trim(),
          image: fallbackImg,
          attributes,
        }),
      );

      const uploadRes = await fetch("/api/upload", { method: "POST", body: fd });
      if (!uploadRes.ok) throw new Error("Upload thất bại");
      const { tokenURI, documentHash } = await uploadRes.json();

      const finalDocHash = (docFile ? documentHash : docHashPreview) as `0x${string}`;
      const royaltyBps = BigInt(Math.min(1000, Math.max(0, Math.round(Number(royaltyPercent || 0) * 100))));

      // 2. Mint AssetPassportNFT
      setStepStatus("Bước 1/3: Đang mint Hộ chiếu NFT (ERC-721)...");
      const mintTxHash = await writeNFT({
        functionName: "mintAsset",
        args: [tokenURI, category, finalDocHash, royaltyBps],
      });
      if (!mintTxHash) throw new Error("Giao dịch mint bị hủy");

      const mintReceipt = await publicClient.waitForTransactionReceipt({ hash: mintTxHash });
      let mintedTokenId: bigint | null = null;
      for (const log of mintReceipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: nftContract.abi,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "AssetMinted") {
            mintedTokenId = (decoded.args as any).tokenId as bigint;
            break;
          }
        } catch {
          // ignore non-matching logs
        }
      }

      if (!mintedTokenId) {
        const total = await publicClient.readContract({
          address: nftContract.address,
          abi: nftContract.abi,
          functionName: "totalAssets",
        });
        mintedTokenId = total as bigint;
      }

      // 3. Approve & List if selected
      if (listImmediately && mintedTokenId) {
        setStepStatus("Bước 2/3: Ủy quyền NFT cho hợp đồng Smart Escrow...");
        const approveHash = await writeNFT({
          functionName: "approve",
          args: [marketContract.address, mintedTokenId],
        });
        if (!approveHash) throw new Error("Giao dịch approve bị hủy");
        await publicClient.waitForTransactionReceipt({ hash: approveHash });

        setStepStatus("Bước 3/3: Đang niêm yết tài sản lên Chợ Onchain...");
        const priceWei = parseEther(priceEth || "0.1");
        const daysNum = Math.max(1, Number(durationDays || 7));

        let listHash: `0x${string}` | undefined;
        if (mode === 0) {
          listHash = await writeMarket({
            functionName: "listAssetForSale",
            args: [mintedTokenId, priceWei, BigInt(daysNum * 86400)],
          });
        } else if (mode === 1) {
          const depositWei = parseEther(depositEth || "0");
          listHash = await writeMarket({
            functionName: "listAssetForRent",
            args: [mintedTokenId, priceWei, depositWei, daysNum],
          });
        } else {
          listHash = await writeMarket({
            functionName: "listAssetForAuction",
            args: [mintedTokenId, priceWei, BigInt(daysNum * 86400)],
          });
        }

        if (listHash) {
          await publicClient.waitForTransactionReceipt({ hash: listHash });
        }
      }

      notification.success(`Đã tạo Hộ chiếu NFT #${mintedTokenId} thành công!`);
      router.push(`/asset/${mintedTokenId}`);
    } catch (err: any) {
      console.error(err);
      notification.error(err?.shortMessage || err?.message || "Có lỗi xảy ra khi tạo tài sản");
    } finally {
      setSubmitting(false);
      setStepStatus("");
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-10 space-y-8">
      <div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary mb-2">
          <SparklesIcon className="h-4 w-4" />
          <span>Mint Asset Passport (ERC-721 + ERC-4907 + ERC-2981)</span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">Cấp Hộ chiếu số &amp; Niêm yết tài sản</h1>
        <p className="text-sm opacity-75 m-0">
          Form thông minh tự động thay đổi thuộc tính theo danh mục. Hồ sơ pháp lý được băm SHA-256 trên thiết bị của
          bạn và chỉ lưu mã băm lên blockchain để bảo mật dữ liệu cá nhân.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Category Selection */}
        <div className="glass-card p-6 space-y-4">
          <h2 className="text-lg font-bold">1. Chọn danh mục tài sản</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {ASSET_CATEGORIES.map(cat => (
              <button
                type="button"
                key={cat.id}
                onClick={() => {
                  setCategory(cat.id);
                  setAttributes({});
                  if (!cat.supportsRent && mode === 1) setMode(0);
                }}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  category === cat.id
                    ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                    : "border-base-300 bg-base-100 hover:border-primary/40"
                }`}
              >
                <div className="font-bold text-sm">{cat.name}</div>
                <div className="text-[11px] opacity-60 mt-0.5">{cat.verifierExample}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Basic Info & Dynamic Attributes */}
        <div className="glass-card p-6 space-y-5">
          <h2 className="text-lg font-bold">2. Thông tin hộ chiếu &amp; thuộc tính ({selectedCatConfig.name})</h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="form-control">
              <label className="label">
                <span className="label-text font-semibold">Tên tài sản *</span>
              </label>
              <input
                type="text"
                required
                placeholder="VD: Căn hộ Vinhomes / Honda SH 160i..."
                className="input input-bordered rounded-xl"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text font-semibold">Khu vực / Địa điểm</span>
              </label>
              <input
                type="text"
                placeholder="VD: Quận 1, TP. Hồ Chí Minh"
                className="input input-bordered rounded-xl"
                value={location}
                onChange={e => setLocation(e.target.value)}
              />
            </div>
          </div>

          <div className="form-control">
            <label className="label">
              <span className="label-text font-semibold">Mô tả chi tiết *</span>
            </label>
            <textarea
              required
              rows={3}
              placeholder="Mô tả tình trạng, nguồn gốc, điều kiện giao dịch..."
              className="textarea textarea-bordered rounded-xl"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          {/* Dynamic Category Attributes */}
          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            {selectedCatConfig.attributeFields.map(field => (
              <div key={field.key} className="form-control">
                <label className="label">
                  <span className="label-text text-xs font-semibold">{field.label}</span>
                </label>
                <input
                  type="text"
                  placeholder={field.placeholder}
                  className="input input-bordered input-sm rounded-xl"
                  value={attributes[field.key] || ""}
                  onChange={e => setAttributes(prev => ({ ...prev, [field.key]: e.target.value }))}
                />
              </div>
            ))}
          </div>

          {/* Image & Legal Document Hash */}
          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl border border-dashed border-base-300 bg-base-200/50 space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <PhotoIcon className="h-5 w-5 text-primary" />
                <span>Ảnh minh họa tài sản</span>
              </label>
              <input
                type="file"
                accept="image/*"
                className="file-input file-input-bordered file-input-sm w-full"
                onChange={handleImageChange}
              />
              {imagePreview ? (
                <img src={imagePreview} alt="Preview" className="h-32 w-full object-cover rounded-lg mt-2" />
              ) : (
                <p className="text-[11px] opacity-60 m-0">Nếu bỏ trống sẽ dùng ảnh minh họa mặc định theo danh mục.</p>
              )}
            </div>

            <div className="p-4 rounded-xl border border-dashed border-base-300 bg-base-200/50 space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <DocumentTextIcon className="h-5 w-5 text-accent" />
                <span>Giấy tờ chứng minh (SHA-256)</span>
              </label>
              <input
                type="file"
                className="file-input file-input-bordered file-input-sm w-full"
                onChange={handleDocChange}
              />
              <div className="text-[11px] font-mono break-all bg-base-100 p-2 rounded-lg border border-base-300">
                <span className="opacity-60 block">Hash lưu Onchain (không lộ file gốc):</span>
                {docHashPreview}
              </div>
            </div>
          </div>

          <div className="form-control max-w-xs">
            <label className="label">
              <span className="label-text font-semibold">Bản quyền bán lại ERC-2981 (0 – 10%)</span>
            </label>
            <input
              type="number"
              min="0"
              max="10"
              step="0.5"
              className="input input-bordered input-sm rounded-xl"
              value={royaltyPercent}
              onChange={e => setRoyaltyPercent(e.target.value)}
            />
          </div>
        </div>

        {/* Listing Mode */}
        <div className="glass-card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold m-0">3. Hình thức giao dịch trên Chợ</h2>
            <label className="cursor-pointer flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="toggle toggle-primary toggle-sm"
                checked={listImmediately}
                onChange={e => setListImmediately(e.target.checked)}
              />
              <span>Niêm yết ngay sau khi Mint</span>
            </label>
          </div>

          {listImmediately && (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setMode(0)}
                  className={`p-3.5 rounded-xl border text-left ${
                    mode === 0 ? "border-primary bg-primary/10 ring-2 ring-primary/30" : "border-base-300"
                  }`}
                >
                  <div className="font-bold text-sm">Bán qua Ký quỹ</div>
                  <div className="text-[11px] opacity-65">Tiền khóa trong Escrow đến khi giao nhận</div>
                </button>
                <button
                  type="button"
                  disabled={!selectedCatConfig.supportsRent}
                  onClick={() => setMode(1)}
                  className={`p-3.5 rounded-xl border text-left ${
                    !selectedCatConfig.supportsRent ? "opacity-40 cursor-not-allowed" : ""
                  } ${mode === 1 ? "border-accent bg-accent/10 ring-2 ring-accent/30" : "border-base-300"}`}
                >
                  <div className="font-bold text-sm">Cho thuê (ERC-4907)</div>
                  <div className="text-[11px] opacity-65">
                    {selectedCatConfig.supportsRent
                      ? "Cấp quyền sử dụng có thời hạn + tiền cọc"
                      : "Danh mục này không hỗ trợ cho thuê"}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMode(2)}
                  className={`p-3.5 rounded-xl border text-left ${
                    mode === 2 ? "border-warning bg-warning/10 ring-2 ring-warning/30" : "border-base-300"
                  }`}
                >
                  <div className="font-bold text-sm">Đấu giá Onchain</div>
                  <div className="text-[11px] opacity-65">Đấu giá công khai từ giá khởi điểm</div>
                </button>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="form-control">
                  <label className="label">
                    <span className="label-text font-semibold">
                      {mode === 1 ? "Giá thuê / ngày (ETH)" : mode === 2 ? "Giá khởi điểm (ETH)" : "Giá bán (ETH)"}
                    </span>
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    className="input input-bordered rounded-xl"
                    value={priceEth}
                    onChange={e => setPriceEth(e.target.value)}
                  />
                </div>

                {mode === 1 && (
                  <div className="form-control">
                    <label className="label">
                      <span className="label-text font-semibold">Tiền cọc bảo đảm (ETH)</span>
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      className="input input-bordered rounded-xl"
                      value={depositEth}
                      onChange={e => setDepositEth(e.target.value)}
                    />
                  </div>
                )}

                <div className="form-control">
                  <label className="label">
                    <span className="label-text font-semibold">
                      {mode === 1
                        ? "Số ngày thuê tối đa"
                        : mode === 2
                          ? "Thời hạn đấu giá (ngày)"
                          : "Thời hạn ký quỹ (ngày)"}
                    </span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    required
                    className="input input-bordered rounded-xl"
                    value={durationDays}
                    onChange={e => setDurationDays(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Submit */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-2 text-xs opacity-70">
            <ShieldCheckIcon className="h-4 w-4 text-success shrink-0" />
            <span>Mọi giao dịch đều thực thi minh bạch trên Smart Contract</span>
          </div>

          <button type="submit" disabled={submitting} className="btn btn-primary btn-lg rounded-xl w-full sm:w-auto">
            {submitting ? (
              <>
                <span className="loading loading-spinner loading-sm" />
                <span>{stepStatus || "Đang xử lý..."}</span>
              </>
            ) : (
              <>
                <CheckCircleIcon className="h-5 w-5" />
                <span>{listImmediately ? "Mint Hộ chiếu & Niêm yết" : "Mint Hộ chiếu NFT"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
