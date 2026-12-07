"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { encodePacked, formatEther, keccak256 } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { CheckBadgeIcon, LockClosedIcon, ScaleIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { Address } from "~~/components/scaffold-eth";
import { useDeployedContractInfo, useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useVeriAssetData } from "~~/hooks/useVeriAssetData";
import { notification } from "~~/utils/scaffold-eth";
import { ASSET_CATEGORIES } from "~~/utils/veriasset";

interface DisputeItem {
  disputeId: bigint;
  listingId: bigint;
  buyer: `0x${string}`;
  seller: `0x${string}`;
  escrowedAmount: bigint;
  evidenceURI: string;
  commitDeadline: bigint;
  revealDeadline: bigint;
  status: number;
  finalBuyerShareBps: number;
  commitCount: bigint;
  revealCount: bigint;
}

function VerifyAndCourtContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "court" ? "court" : "verifier";

  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { assets, refetchAll } = useVeriAssetData();
  const { data: disputeContract } = useDeployedContractInfo("DisputeResolution");

  const { writeContractAsync: writeRegistry } = useScaffoldWriteContract("AssetAttestationRegistry");
  const { writeContractAsync: writeDispute } = useScaffoldWriteContract("DisputeResolution");

  const { data: verifiersRaw, refetch: refetchVerifiers } = useScaffoldReadContract({
    contractName: "AssetAttestationRegistry",
    functionName: "getAllVerifiers",
  });

  const { data: disputesRaw, refetch: refetchDisputes } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "getAllDisputes",
  });

  const { data: minQuorum } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "minQuorum",
  });

  const [tab, setTab] = useState<"verifier" | "court">(initialTab);
  const [isArbiter, setIsArbiter] = useState(false);

  // Verifier Form
  const [selectedAssetId, setSelectedAssetId] = useState<number>(0);
  const [attType, setAttType] = useState<number>(0);
  const [attSummary, setAttSummary] = useState("");
  const [busy, setBusy] = useState(false);

  // Court Vote Form
  const [voteSharePct, setVoteSharePct] = useState<Record<number, number>>({});
  const [revealInputs, setRevealInputs] = useState<Record<number, { pct: number; salt: string }>>({});

  const checkRoles = useCallback(async () => {
    if (!publicClient || !disputeContract || !address) {
      setIsArbiter(false);
      return;
    }
    try {
      const role = await publicClient.readContract({
        address: disputeContract.address,
        abi: disputeContract.abi,
        functionName: "ARBITER_ROLE",
      });
      const has = await publicClient.readContract({
        address: disputeContract.address,
        abi: disputeContract.abi,
        functionName: "hasRole",
        args: [role as `0x${string}`, address],
      });
      setIsArbiter(Boolean(has));
    } catch {
      setIsArbiter(false);
    }
  }, [publicClient, disputeContract, address]);

  useEffect(() => {
    checkRoles();
  }, [checkRoles]);

  const verifiers = (verifiersRaw as any[]) || [];
  const myVerifier = verifiers.find(v => v.account.toLowerCase() === address?.toLowerCase() && v.active);
  const disputes: DisputeItem[] = ((disputesRaw as any[]) || []).map(d => ({
    ...d,
    status: Number(d.status),
    finalBuyerShareBps: Number(d.finalBuyerShareBps),
  }));

  const handleIssueVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssetId || !attSummary.trim() || !publicClient) return;
    setBusy(true);
    try {
      const target = assets.find(a => a.tokenId === selectedAssetId);
      const dataHash = (target?.documentHash ||
        "0x0000000000000000000000000000000000000000000000000000000000000000") as `0x${string}`;
      const tx = await writeRegistry({
        functionName: "issueVerification",
        args: [BigInt(selectedAssetId), attType, dataHash, attSummary.trim()],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success(`Đã cấp chứng nhận xác thực cho Tài sản #${selectedAssetId}`);
      setSelectedAssetId(0);
      setAttSummary("");
      await Promise.all([refetchAll(), refetchVerifiers()]);
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Không thể cấp xác thực (kiểm tra quyền danh mục)");
    } finally {
      setBusy(false);
    }
  };

  const handleCommitVote = async (disputeId: number) => {
    if (!address || !publicClient) return;
    const pct = voteSharePct[disputeId] ?? 50;
    const bps = Math.round(pct * 100);
    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    const salt = `0x${Array.from(randomBytes)
      .map(b => b.toString(16).padStart(2, "0"))
      .join("")}` as `0x${string}`;

    const commitHash = keccak256(encodePacked(["uint16", "bytes32", "address"], [bps, salt, address]));

    setBusy(true);
    try {
      const tx = await writeDispute({
        functionName: "commitVote",
        args: [BigInt(disputeId), commitHash],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      localStorage.setItem(`veriasset_vote_${disputeId}_${address.toLowerCase()}`, JSON.stringify({ pct, salt }));
      setRevealInputs(prev => ({ ...prev, [disputeId]: { pct, salt } }));
      notification.success("Đã bỏ phiếu kín (Commit)! Hãy giữ salt để mở phiếu ở bước sau.");
      await refetchDisputes();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi commit phiếu");
    } finally {
      setBusy(false);
    }
  };

  const loadSavedVote = (disputeId: number) => {
    if (!address) return null;
    if (revealInputs[disputeId]) return revealInputs[disputeId];
    try {
      const raw = localStorage.getItem(`veriasset_vote_${disputeId}_${address.toLowerCase()}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const handleRevealVote = async (disputeId: number) => {
    if (!publicClient) return;
    const saved = loadSavedVote(disputeId);
    if (!saved || !saved.salt) {
      notification.error("Không tìm thấy salt đã lưu cho phiếu này");
      return;
    }
    setBusy(true);
    try {
      const tx = await writeDispute({
        functionName: "revealVote",
        args: [BigInt(disputeId), Math.round(saved.pct * 100), saved.salt as `0x${string}`],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success("Đã công khai phiếu bầu (Reveal) thành công!");
      await refetchDisputes();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi reveal phiếu");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Cổng Thẩm định &amp; Tòa Trọng tài</h1>
          <p className="text-sm opacity-75 m-0">
            Nơi tổ chức thẩm định cấp chứng nhận nguồn gốc (Attestation) và hội đồng trọng tài xét xử tranh chấp bằng
            Commit–Reveal.
          </p>
        </div>

        <div className="tabs tabs-boxed bg-base-100 border border-base-300 p-1 rounded-xl">
          <button
            className={`tab rounded-lg font-semibold gap-1.5 ${tab === "verifier" ? "tab-active" : ""}`}
            onClick={() => setTab("verifier")}
          >
            <ShieldCheckIcon className="h-4 w-4" />
            <span>Cổng Xác thực</span>
          </button>
          <button
            className={`tab rounded-lg font-semibold gap-1.5 ${tab === "court" ? "tab-active" : ""}`}
            onClick={() => setTab("court")}
          >
            <ScaleIcon className="h-4 w-4" />
            <span>Tòa Trọng tài ({disputes.length})</span>
          </button>
        </div>
      </div>

      {tab === "verifier" ? (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left: Authorized Verifiers + Status */}
          <div className="lg:col-span-5 space-y-5">
            <div className="glass-card p-6 space-y-3">
              <div className="text-xs uppercase tracking-wider font-semibold opacity-60">Trạng thái ví của bạn</div>
              {myVerifier ? (
                <div className="p-4 rounded-xl bg-success/10 border border-success/30 space-y-2">
                  <div className="font-bold text-success flex items-center gap-1.5">
                    <CheckBadgeIcon className="h-5 w-5" />
                    {myVerifier.orgName}
                  </div>
                  <div className="text-xs opacity-80">
                    Danh mục được cấp phép:{" "}
                    {myVerifier.categories.map((c: number) => ASSET_CATEGORIES[Number(c)]?.name).join(", ")}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-base-200 border border-base-300 text-xs opacity-80">
                  Ví hiện tại chưa phải là Verifier. Để thử nghiệm trên Local Hardhat, hãy chuyển sang Account #0, #1
                  hoặc #2 trong Faucet / MetaMask.
                </div>
              )}
            </div>

            <div className="glass-card p-6 space-y-4">
              <h2 className="text-lg font-bold">Các tổ chức thẩm định Onchain</h2>
              <div className="space-y-3">
                {verifiers.map((v, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-base-200 border border-base-300 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{v.orgName}</span>
                      <span className={`badge badge-xs ${v.active ? "badge-success text-white" : "badge-ghost"}`}>
                        {v.active ? "Hoạt động" : "Ngưng"}
                      </span>
                    </div>
                    <Address address={v.account} size="xs" />
                    <div className="flex flex-wrap gap-1 pt-1">
                      {v.categories.map((c: number) => (
                        <span key={c} className="badge badge-outline badge-xs">
                          {ASSET_CATEGORIES[Number(c)]?.shortName}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Issue Verification + Asset Table */}
          <div className="lg:col-span-7 space-y-6">
            {myVerifier && selectedAssetId > 0 && (
              <form onSubmit={handleIssueVerification} className="glass-card p-6 space-y-4 border-primary/40">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-lg m-0">Cấp chứng nhận cho Tài sản #{selectedAssetId}</h3>
                  <button type="button" onClick={() => setSelectedAssetId(0)} className="btn btn-ghost btn-xs">
                    Đóng
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <select
                    className="select select-bordered rounded-xl"
                    value={attType}
                    onChange={e => setAttType(Number(e.target.value))}
                  >
                    <option value={0}>Xác minh Quyền sở hữu</option>
                    <option value={1}>Xác minh Chính hãng</option>
                    <option value={2}>Kiểm định Kỹ thuật / ODO</option>
                    <option value={3}>Nhật ký Bảo trì</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Nội dung kết luận thẩm định..."
                    className="input input-bordered rounded-xl"
                    value={attSummary}
                    onChange={e => setAttSummary(e.target.value)}
                  />
                </div>
                <button disabled={busy} type="submit" className="btn btn-primary rounded-xl">
                  {busy ? "Đang ký Attestation..." : "Ký & Ghi Attestation Onchain"}
                </button>
              </form>
            )}

            <div className="glass-card p-6 space-y-4">
              <h2 className="text-lg font-bold">Danh sách tài sản cần / đã thẩm định</h2>
              <div className="space-y-3">
                {assets.map(a => {
                  const cat = ASSET_CATEGORIES[a.category];
                  const canVerify = myVerifier && myVerifier.categories.some((c: number) => Number(c) === a.category);
                  return (
                    <div
                      key={a.tokenId}
                      className="p-4 rounded-xl bg-base-100 border border-base-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs opacity-60">#{a.tokenId}</span>
                          <Link href={`/asset/${a.tokenId}`} className="font-bold hover:text-primary">
                            {a.metadata.name}
                          </Link>
                          <span className={`badge ${cat?.badgeClass} badge-xs`}>{cat?.name}</span>
                        </div>
                        <div className="text-xs opacity-70">{a.metadata.location}</div>
                      </div>

                      <div className="flex items-center gap-2">
                        {a.isVerified ? (
                          <span className="badge badge-success badge-sm text-white gap-1">
                            <CheckBadgeIcon className="h-3.5 w-3.5" /> Đã xác thực
                          </span>
                        ) : (
                          <span className="badge badge-warning badge-sm">Chưa xác thực</span>
                        )}
                        {canVerify && (
                          <button
                            onClick={() => setSelectedAssetId(a.tokenId)}
                            className="btn btn-primary btn-xs rounded-lg"
                          >
                            Thẩm định
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* DISPUTE RESOLUTION COURT */
        <div className="space-y-6">
          <div className="glass-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-sm flex items-center gap-2">
                <LockClosedIcon className="h-4 w-4 text-primary" />
                <span>Cơ chế Bỏ phiếu kín Commit–Reveal (Ngăn trọng tài sao chép phiếu nhau)</span>
              </div>
              <p className="text-xs opacity-75 m-0">
                Quorum tối thiểu: <strong>{Number(minQuorum || 2)} trọng tài</strong>. Trên Local Hardhat, các ví
                Account #0, #1 và #2 đều đã được cấp quyền Trọng tài.
              </p>
            </div>
            <span className={`badge ${isArbiter ? "badge-success text-white" : "badge-ghost"} py-3`}>
              {isArbiter ? "Ví của bạn là Trọng tài" : "Chế độ chỉ xem"}
            </span>
          </div>

          {disputes.length === 0 ? (
            <div className="glass-card p-12 text-center space-y-2">
              <ScaleIcon className="h-10 w-10 mx-auto opacity-40" />
              <div className="font-bold text-lg">Chưa có hồ sơ tranh chấp nào</div>
              <p className="text-sm opacity-70 m-0">
                Khi người mua hoặc người bán mở tranh chấp trong một giao dịch Escrow, hồ sơ xét xử sẽ xuất hiện tại
                đây.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {disputes.map(d => {
                const dId = Number(d.disputeId);
                const saved = loadSavedVote(dId);
                const pct = voteSharePct[dId] ?? 50;
                return (
                  <div key={dId} className="glass-card p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-lg">Hồ sơ Tranh chấp #{dId}</span>
                      <span
                        className={`badge font-semibold ${
                          d.status === 0 ? "badge-warning" : d.status === 1 ? "badge-info" : "badge-success text-white"
                        }`}
                      >
                        {d.status === 0
                          ? "1. Bỏ phiếu kín (Commit)"
                          : d.status === 1
                            ? "2. Mở phiếu (Reveal)"
                            : "3. Đã phán quyết"}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-base-200 border border-base-300 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="opacity-65">Listing ID:</span>
                        <span className="font-bold">#{Number(d.listingId)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-65">Số tiền đang ký quỹ:</span>
                        <span className="font-bold text-primary">{formatEther(d.escrowedAmount)} ETH</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="opacity-65">Người mua:</span>
                        <Address address={d.buyer} size="xs" />
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="opacity-65">Người bán:</span>
                        <Address address={d.seller} size="xs" />
                      </div>
                      <div>
                        <span className="opacity-65 block">Bằng chứng:</span>
                        <span className="font-medium break-all">{d.evidenceURI}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs opacity-80">
                      <span>Đã Commit: {Number(d.commitCount)} phiếu</span>
                      <span>Đã Reveal: {Number(d.revealCount)} phiếu</span>
                    </div>

                    {d.status === 0 && isArbiter && (
                      <div className="space-y-3 pt-2 border-t border-base-300">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>Tỷ lệ hoàn tiền cho Người mua: {pct}%</span>
                          <span>Người bán: {100 - pct}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={pct}
                          onChange={e => setVoteSharePct(prev => ({ ...prev, [dId]: Number(e.target.value) }))}
                          className="range range-primary range-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            disabled={busy}
                            onClick={() => handleCommitVote(dId)}
                            className="btn btn-primary btn-sm flex-1 rounded-xl"
                          >
                            Bỏ phiếu kín (Commit)
                          </button>
                          {Number(d.commitCount) >= Number(minQuorum || 2) && (
                            <button
                              disabled={busy}
                              onClick={async () => {
                                if (!publicClient) return;
                                setBusy(true);
                                try {
                                  const tx = await writeDispute({
                                    functionName: "advanceToReveal",
                                    args: [BigInt(dId)],
                                  });
                                  if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
                                  notification.success("Đã chuyển sang giai đoạn Mở phiếu!");
                                  await refetchDisputes();
                                } catch (err: any) {
                                  notification.error(err?.shortMessage || "Chưa thể chuyển giai đoạn");
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="btn btn-outline btn-sm rounded-xl"
                            >
                              Mở giai đoạn Reveal
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {d.status === 1 && isArbiter && (
                      <div className="space-y-3 pt-2 border-t border-base-300">
                        {saved ? (
                          <div className="text-xs bg-info/10 p-2.5 rounded-lg">
                            Đã tìm thấy phiếu đã lưu: Hoàn người mua <strong>{saved.pct}%</strong>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              placeholder="% cho người mua"
                              className="input input-bordered input-xs"
                              onChange={e =>
                                setRevealInputs(prev => ({
                                  ...prev,
                                  [dId]: { pct: Number(e.target.value), salt: prev[dId]?.salt || "" },
                                }))
                              }
                            />
                            <input
                              type="text"
                              placeholder="Salt hex (0x...)"
                              className="input input-bordered input-xs"
                              onChange={e =>
                                setRevealInputs(prev => ({
                                  ...prev,
                                  [dId]: { pct: prev[dId]?.pct || 0, salt: e.target.value },
                                }))
                              }
                            />
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button
                            disabled={busy}
                            onClick={() => handleRevealVote(dId)}
                            className="btn btn-info text-white btn-sm flex-1 rounded-xl"
                          >
                            Mở phiếu (Reveal)
                          </button>
                          {Number(d.revealCount) >= Number(minQuorum || 2) && (
                            <button
                              disabled={busy}
                              onClick={async () => {
                                if (!publicClient) return;
                                setBusy(true);
                                try {
                                  const tx = await writeDispute({
                                    functionName: "finalizeDispute",
                                    args: [BigInt(dId)],
                                  });
                                  if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
                                  notification.success("Đã chốt phán quyết & phân bổ tiền ký quỹ!");
                                  await Promise.all([refetchDisputes(), refetchAll()]);
                                } catch (err: any) {
                                  notification.error(err?.shortMessage || "Chưa thể chốt phán quyết");
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="btn btn-success text-white btn-sm rounded-xl"
                            >
                              Chốt phán quyết
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {d.status === 2 && (
                      <div className="p-3 rounded-xl bg-success/10 border border-success/30 text-xs font-semibold text-success">
                        Phán quyết cuối cùng: Hoàn người mua {(d.finalBuyerShareBps / 100).toFixed(1)}% • Trả người bán{" "}
                        {((10000 - d.finalBuyerShareBps) / 100).toFixed(1)}%
                      </div>
                    )}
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

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto p-10">Đang tải cổng xác thực...</div>}>
      <VerifyAndCourtContent />
    </Suspense>
  );
}
