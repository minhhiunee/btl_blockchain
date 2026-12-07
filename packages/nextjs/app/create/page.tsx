"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeEventLog, parseAbiItem, parseEther } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { CheckCircleIcon, DocumentTextIcon, MapPinIcon, PhotoIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { useDeployedContractInfo, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import { ASSET_CATEGORIES, AssetCategoryId, MODE_LABELS, sha256Hex } from "~~/utils/veriasset";

export default function CreateAssetPage() {
  const router = useRouter();
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });
  const { refetchAll } = useVeriAssetData();

  const { data: nftContract } = useDeployedContractInfo("AssetPassportNFT");
  const { data: marketContract } = useDeployedContractInfo("AssetMarketplaceEscrow");
  const { data: usdcContract } = useDeployedContractInfo("MockUSDC");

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
  const [docSalt, setDocSalt] = useState<string>("");
  const [docHashPreview, setDocHashPreview] = useState<string>(
    "0x0000000000000000000000000000000000000000000000000000000000000000",
  );

  const [listImmediately, setListImmediately] = useState(true);
  const [mode, setMode] = useState<0 | 1 | 2>(0);
  const [currency, setCurrency] = useState<"ETH" | "VUSDC">("ETH");
  const [priceEth, setPriceEth] = useState("0.5");
  const [depositEth, setDepositEth] = useState("0.2");
  const [durationDays, setDurationDays] = useState("7");

  const [stepStatus, setStepStatus] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const selectedCatConfig = useMemo(
    () => ASSET_CATEGORIES.find(c => c.id === category) || ASSET_CATEGORIES[0],
    [category],
  );

  const fallbackImg =
    category === 0
      ? "/demo/realestate.svg"
      : category === 1
        ? "/demo/vehicle.svg"
        : category === 3
          ? "/demo/luxury.svg"
          : "/demo/electronics.svg";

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
    const hash = await sha256Hex(file, docSalt);
    setDocHashPreview(hash);
  };

  const handleSaltChange = async (newSalt: string) => {
    setDocSalt(newSalt);
    if (docFile) {
      const hash = await sha256Hex(docFile, newSalt);
      setDocHashPreview(hash);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) {
      notification.error("Kết nối ví trước khi cấp hộ chiếu tài sản");
      return;
    }
    if (!name.trim() || !description.trim()) {
      notification.error("Nhập đầy đủ tên và mô tả tài sản");
      return;
    }
    if (!docFile || docHashPreview === "0x0000000000000000000000000000000000000000000000000000000000000000") {
      notification.error("Vui lòng chọn file hồ sơ pháp lý để tạo mã băm SHA-256");
      return;
    }
    if (!nftContract || !marketContract || !publicClient) {
      notification.error("Chưa tìm thấy hợp đồng trên mạng hiện tại");
      return;
    }

    const days = Number(durationDays);
    if (listImmediately && (!Number.isInteger(days) || days < 1 || days > (mode === 1 ? 365 : 90))) {
      notification.error("Thời hạn không hợp lệ: bán/đấu giá 1–90 ngày, thuê 1–365 ngày");
      return;
    }
    if (listImmediately && (Number(priceEth) <= 0 || !Number.isFinite(Number(priceEth)))) {
      notification.error("Giá phải lớn hơn 0");
      return;
    }
    setSubmitting(true);
    try {
      setStepStatus("Đang tạo metadata...");
      const fd = new FormData();
      if (imageFile) fd.append("image", imageFile);
      // F-07: Never send docFile to server; only client-computed SHA-256 hash goes onchain.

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
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadJson?.error || "Tải tệp thất bại");
      const { tokenURI } = uploadJson;

      const finalDocHash = docHashPreview as `0x${string}`;
      const royaltyBps = BigInt(Math.min(1000, Math.max(0, Math.round(Number(royaltyPercent || 0) * 100))));

      setStepStatus("Bước 1/3: Đang mint Hộ chiếu NFT...");
      const mintTxHash = await writeNFT({
        functionName: "mintAsset",
        args: [tokenURI, category, finalDocHash, royaltyBps],
      });
      if (!mintTxHash) throw new Error("Giao dịch mint bị hủy");

      const mintReceipt = await publicClient.waitForTransactionReceipt({ hash: mintTxHash });
      let mintedTokenId: bigint | null = null;
      for (const log of mintReceipt.logs) {
        try {
          if (log.address.toLowerCase() !== nftContract.address.toLowerCase()) continue;
          const decoded = decodeEventLog({
            abi: [
              parseAbiItem(
                "event AssetMinted(uint256 indexed tokenId, address indexed creator, uint8 indexed category, bytes32 documentHash, string tokenURI)",
              ),
            ],
            eventName: "AssetMinted",
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "AssetMinted") {
            mintedTokenId = decoded.args.tokenId;
            break;
          }
        } catch {
          // ignore unrelated logs
        }
      }

      if (!mintedTokenId) throw new Error("Không tìm thấy AssetMinted trong biên nhận mint");

      if (listImmediately && mintedTokenId) {
        setStepStatus("Bước 2/3: Đang ủy quyền cho Smart Escrow...");
        const approveHash = await writeNFT({
          functionName: "approve",
          args: [marketContract.address, mintedTokenId],
        });
        if (!approveHash) throw new Error("Giao dịch ủy quyền bị hủy");
        await publicClient.waitForTransactionReceipt({ hash: approveHash });

        setStepStatus("Bước 3/3: Đang niêm yết lên Chợ...");
        const priceWei = parseEther(priceEth || "0.1");
        const daysNum = Math.max(1, Number(durationDays || 7));

        let listHash: `0x${string}` | undefined;
        if (mode === 0) {
          if (currency === "VUSDC" && usdcContract) {
            listHash = await writeMarket({
              functionName: "listAssetForSaleWithToken",
              args: [mintedTokenId, usdcContract.address, priceWei, BigInt(daysNum * 86400)],
            });
          } else {
            listHash = await writeMarket({
              functionName: "listAssetForSale",
              args: [mintedTokenId, priceWei, BigInt(daysNum * 86400)],
            });
          }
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

      await refetchAll();
      notification.success(`Đã cấp Hộ chiếu NFT #${mintedTokenId}`);
      router.push(`/asset/${mintedTokenId}`);
    } catch (err: any) {
      console.error(err);
      notification.error(err?.shortMessage || err?.message || "Không thể tạo tài sản");
    } finally {
      setSubmitting(false);
      setStepStatus("");
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="border-b border-base-300 pb-5">
        <h1 className="font-display text-3xl font-extrabold tracking-tight m-0">Cấp Hộ chiếu &amp; Niêm yết tài sản</h1>
        <p className="text-sm text-base-content/70 m-0 mt-1 max-w-2xl">
          Thuộc tính tự điều chỉnh theo ngành hàng. Hồ sơ pháp lý được băm SHA-256 ngay trên trình duyệt để chỉ lưu mã
          băm lên chuỗi.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Form Left */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6">
          <div className="registry-panel p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold m-0">1. Danh mục tài sản</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ASSET_CATEGORIES.map(cat => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => {
                    setCategory(cat.id);
                    setAttributes({});
                    if (!cat.supportsRent && mode === 1) setMode(0);
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors active:scale-[0.98] ${
                    category === cat.id
                      ? "border-primary bg-primary/8"
                      : "border-base-300 bg-base-100 hover:border-primary/40"
                  }`}
                >
                  <div className="font-bold text-sm">{cat.name}</div>
                  <div className="text-[11px] text-base-content/60 mt-0.5 truncate">{cat.verifierExample}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="registry-panel p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-lg font-bold m-0">2. Thông tin hộ chiếu ({selectedCatConfig.name})</h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-semibold">Tên tài sản *</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: Căn hộ Vinhomes / Xe VinFast VF 8..."
                  className="input input-bordered text-sm"
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </div>

              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-semibold">Địa điểm / Khu vực</span>
                </label>
                <input
                  type="text"
                  placeholder="VD: Quận 1, TP. Hồ Chí Minh"
                  className="input input-bordered text-sm"
                  value={location}
                  onChange={e => setLocation(e.target.value)}
                />
              </div>
            </div>

            <div className="form-control">
              <label className="label py-1">
                <span className="label-text font-semibold">Mô tả chi tiết *</span>
              </label>
              <textarea
                required
                rows={3}
                placeholder="Tình trạng sử dụng, xuất xứ, điều kiện bàn giao..."
                className="textarea textarea-bordered text-sm"
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              {selectedCatConfig.attributeFields.map(field => (
                <div key={field.key} className="form-control">
                  <label className="label py-1">
                    <span className="label-text text-xs font-semibold">{field.label}</span>
                  </label>
                  <input
                    type="text"
                    placeholder={field.placeholder}
                    className="input input-bordered input-sm"
                    value={attributes[field.key] || ""}
                    onChange={e => setAttributes(prev => ({ ...prev, [field.key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-dashed border-base-300 bg-base-200/50 space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <PhotoIcon className="h-4 w-4 text-primary" />
                  <span>Ảnh đại diện tài sản</span>
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="file-input file-input-bordered file-input-sm w-full"
                  onChange={handleImageChange}
                />
                <p className="text-[11px] text-base-content/60 m-0">
                  Chỉ nhận PNG, JPEG hoặc WebP tối đa 5 MB (tự kiểm tra magic bytes).
                </p>
              </div>

              <div className="p-4 rounded-lg border border-dashed border-base-300 bg-base-200/50 space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <DocumentTextIcon className="h-4 w-4 text-accent" />
                  <span>Hồ sơ pháp lý (băm SHA-256 cục bộ) *</span>
                </label>
                <input
                  type="file"
                  required
                  className="file-input file-input-bordered file-input-sm w-full"
                  onChange={handleDocChange}
                />
                <input
                  type="text"
                  placeholder="Mã muối bảo mật (Salt tùy chọn chống dò hash)"
                  className="input input-bordered input-xs w-full"
                  value={docSalt}
                  onChange={e => handleSaltChange(e.target.value)}
                />
                <div className="text-[11px] font-mono break-all bg-base-100 p-2 rounded border border-base-300 text-base-content/75">
                  {docFile ? docHashPreview : "Chưa chọn file hồ sơ (bắt buộc để xin chứng nhận xác thực)"}
                </div>
              </div>
            </div>

            <div className="form-control max-w-xs">
              <label className="label py-1">
                <span className="label-text text-xs font-semibold">Bản quyền bán lại ERC-2981 (0 – 10%)</span>
              </label>
              <input
                type="number"
                min="0"
                max="10"
                step="0.5"
                className="input input-bordered input-sm tabular-nums"
                value={royaltyPercent}
                onChange={e => setRoyaltyPercent(e.target.value)}
              />
            </div>
          </div>

          <div className="registry-panel p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold m-0">3. Hình thức giao dịch</h2>
              <label className="cursor-pointer flex items-center gap-2 text-sm font-medium select-none">
                <input
                  type="checkbox"
                  className="toggle toggle-primary toggle-sm"
                  checked={listImmediately}
                  onChange={e => setListImmediately(e.target.checked)}
                />
                <span>Niêm yết ngay sau khi mint</span>
              </label>
            </div>

            {listImmediately && (
              <>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode(0)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      mode === 0 ? "border-primary bg-primary/8" : "border-base-300"
                    }`}
                  >
                    <div className="font-bold text-sm">Bán qua Ký quỹ</div>
                    <div className="text-[11px] text-base-content/65">Khóa ETH trong Escrow</div>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedCatConfig.supportsRent}
                    onClick={() => {
                      setMode(1);
                      setCurrency("ETH");
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      !selectedCatConfig.supportsRent ? "opacity-40 cursor-not-allowed" : ""
                    } ${mode === 1 ? "border-accent bg-accent/10" : "border-base-300"}`}
                  >
                    <div className="font-bold text-sm">Cho thuê (ERC-4907)</div>
                    <div className="text-[11px] text-base-content/65">
                      {selectedCatConfig.supportsRent ? "Cấp quyền sử dụng + cọc" : "Không hỗ trợ danh mục này"}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode(2);
                      setCurrency("ETH");
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      mode === 2 ? "border-warning bg-warning/10" : "border-base-300"
                    }`}
                  >
                    <div className="font-bold text-sm">Đấu giá Onchain</div>
                    <div className="text-[11px] text-base-content/65">Đấu giá công khai</div>
                  </button>
                </div>

                {mode === 0 && usdcContract && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-base-content/70">Đơn vị thanh toán:</span>
                    <button
                      type="button"
                      onClick={() => setCurrency("ETH")}
                      className={`btn btn-xs ${currency === "ETH" ? "btn-primary" : "btn-ghost"}`}
                    >
                      ETH (Native)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrency("VUSDC")}
                      className={`btn btn-xs ${currency === "VUSDC" ? "btn-accent text-white" : "btn-ghost"}`}
                    >
                      VUSDC (Stablecoin)
                    </button>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="form-control">
                    <label className="label py-1">
                      <span className="label-text text-xs font-semibold">
                        {mode === 1
                          ? "Giá thuê / ngày (ETH)"
                          : mode === 2
                            ? "Giá khởi điểm (ETH)"
                            : `Giá bán (${currency})`}
                      </span>
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      required
                      className="input input-bordered input-sm tabular-nums"
                      value={priceEth}
                      onChange={e => setPriceEth(e.target.value)}
                    />
                  </div>

                  {mode === 1 && (
                    <div className="form-control">
                      <label className="label py-1">
                        <span className="label-text text-xs font-semibold">Tiền cọc (ETH)</span>
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        required
                        className="input input-bordered input-sm tabular-nums"
                        value={depositEth}
                        onChange={e => setDepositEth(e.target.value)}
                      />
                    </div>
                  )}

                  <div className="form-control">
                    <label className="label py-1">
                      <span className="label-text text-xs font-semibold">
                        {mode === 1
                          ? "Số ngày thuê tối đa"
                          : mode === 2
                            ? "Thời hạn đấu giá (ngày)"
                            : "Hạn ký quỹ (ngày)"}
                      </span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={mode === 1 ? 365 : 90}
                      required
                      className="input input-bordered input-sm tabular-nums"
                      value={durationDays}
                      onChange={e => setDurationDays(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-base-content/70">
              <ShieldCheckIcon className="h-4 w-4 text-accent shrink-0" />
              <span>Thực thi trực tiếp trên Smart Contract</span>
            </div>

            <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full sm:w-auto gap-2">
              {submitting ? (
                <>
                  <span className="loading loading-spinner loading-sm" />
                  <span>{stepStatus || "Đang xử lý..."}</span>
                </>
              ) : (
                <>
                  <CheckCircleIcon className="h-5 w-5" />
                  <span>{listImmediately ? "Cấp hộ chiếu & niêm yết" : "Cấp hộ chiếu NFT"}</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Passport Preview Right */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="registry-document p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-base-300 pb-3">
              <span className="text-xs font-semibold text-base-content/70">Xem trước Hộ chiếu tài sản</span>
              <span className="font-mono text-xs text-base-content/60">VPASS (Draft)</span>
            </div>

            <div className="aspect-[16/10] rounded-lg overflow-hidden border border-base-300 bg-base-200">
              <img src={imagePreview || fallbackImg} alt="Xem trước" className="w-full h-full object-cover" />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="badge badge-sm bg-base-200 border-base-300 font-semibold">
                  {selectedCatConfig.name}
                </span>
                {listImmediately && (
                  <span className="badge badge-sm bg-neutral text-neutral-content">{MODE_LABELS[mode].label}</span>
                )}
              </div>

              <h3 className="font-display text-xl font-bold m-0">{name.trim() || "Tên tài sản sẽ hiển thị ở đây"}</h3>

              {location.trim() && (
                <p className="text-xs text-base-content/65 flex items-center gap-1 m-0">
                  <MapPinIcon className="h-3.5 w-3.5" />
                  {location}
                </p>
              )}

              <p className="text-sm text-base-content/75 m-0 line-clamp-3">
                {description.trim() || "Mô tả chi tiết về nguồn gốc, tình trạng và điều kiện giao dịch."}
              </p>
            </div>

            {Object.entries(attributes).filter(([, v]) => v.trim()).length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {Object.entries(attributes)
                  .filter(([, v]) => v.trim())
                  .map(([k, v]) => (
                    <div key={k} className="px-2.5 py-1.5 rounded-lg bg-base-100 border border-base-300 text-xs">
                      <span className="text-base-content/60 block">{k}</span>
                      <span className="font-semibold">{v}</span>
                    </div>
                  ))}
              </div>
            )}

            <div className="pt-3 border-t border-base-300 flex items-center justify-between text-xs">
              <span className="text-base-content/65">
                {listImmediately ? (mode === 1 ? "Giá thuê / ngày" : "Giá niêm yết") : "Chưa niêm yết"}
              </span>
              {listImmediately && (
                <span className="font-display text-lg font-bold text-primary tabular-nums">
                  {priceEth || "0"} {mode === 0 ? currency : "ETH"}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
