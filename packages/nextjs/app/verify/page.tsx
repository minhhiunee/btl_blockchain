"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { encodePacked, formatEther, keccak256 } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { CheckBadgeIcon, LockClosedIcon, ScaleIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { Address } from "~~/components/scaffold-eth";
import { useDeployedContractInfo, useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth/useTargetNetwork";
import { useChainTime } from "~~/hooks/useChainTime";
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

function DisputePhaseBar({ status }: { status: number }) {
  const phases = ["1. Bỏ phiếu kín", "2. Mở phiếu", status === 3 ? "3. Đã hủy quá hạn" : "3. Đã phán quyết"];
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {phases.map((label, idx) => {
        const done = idx < status || status >= 2;
        const active = idx === status && status < 2;
        return (
          <div key={label} className="space-y-1">
            <div className={`h-1.5 rounded-full ${done ? "bg-accent" : active ? "bg-primary" : "bg-base-300"}`} />
            <div
              className={`text-[11px] truncate ${
                active ? "font-bold text-primary" : done ? "font-semibold text-accent" : "text-base-content/55"
              }`}
            >
              {label}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function VerifyAndCourtContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "court" ? "court" : "verifier";

  const { address } = useAccount();
  const chainTime = useChainTime();
  const { targetNetwork } = useTargetNetwork();
  const publicClient = usePublicClient({ chainId: targetNetwork.id });

  const { assets, refetchAll } = useVeriAssetData();
  const { data: disputeContract } = useDeployedContractInfo("DisputeResolution");

  const { writeContractAsync: writeRegistry } = useScaffoldWriteContract("AssetAttestationRegistry");
  const { writeContractAsync: writeDispute } = useScaffoldWriteContract("DisputeResolution");

  const { data: verifiersRaw, refetch: refetchVerifiers } = useScaffoldReadContract({
    contractName: "AssetAttestationRegistry",
    functionName: "getAllVerifiers",
    watch: false,
  });

  const { data: disputesRaw, refetch: refetchDisputes } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "getAllDisputes",
    watch: false,
  });

  const { data: minQuorum } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "minQuorum",
    watch: false,
  });

  const { data: minArbiterStake } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "minArbiterStake",
    watch: false,
  });

  const { data: myStake, refetch: refetchMyStake } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "arbiterStake",
    args: [address],
    watch: false,
  });

  const { data: activeArbiters, refetch: refetchActiveArbiters } = useScaffoldReadContract({
    contractName: "DisputeResolution",
    functionName: "activeArbiterCount",
    watch: false,
  });

  const [tab, setTab] = useState<"verifier" | "court">(initialTab);
  const [isArbiter, setIsArbiter] = useState(false);

  const [selectedAssetId, setSelectedAssetId] = useState<number>(0);
  const [attType, setAttType] = useState<number>(0);
  const [attSummary, setAttSummary] = useState("");
  const [busy, setBusy] = useState(false);

  const [voteSharePct, setVoteSharePct] = useState<Record<number, number>>({});
  const [revealInputs, setRevealInputs] = useState<Record<number, { pct: number; salt: string }>>({});

  useEffect(() => {
    setRevealInputs({});
    setVoteSharePct({});
  }, [address, targetNetwork.id, disputeContract?.address]);

  const voteStorageKey = (disputeId: number) =>
    `veriasset_vote_${targetNetwork.id}_${disputeContract?.address.toLowerCase()}_${disputeId}_${address?.toLowerCase()}`;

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

  const { data: eligibleCounts = {} } = useQuery({
    queryKey: [
      "eligible-arbiters",
      targetNetwork.id,
      disputeContract?.address,
      String(activeArbiters),
      disputes.map(d => String(d.disputeId)).join(","),
    ],
    enabled: Boolean(publicClient && disputeContract),
    refetchInterval: 4000,
    queryFn: async () => {
      if (!publicClient || !disputeContract) return {} as Record<number, number>;
      const role = await publicClient.readContract({
        address: disputeContract.address,
        abi: disputeContract.abi,
        functionName: "ARBITER_ROLE",
      });
      const result: Record<number, number> = {};
      for (const d of disputes) {
        const parties = [...new Set([d.buyer.toLowerCase(), d.seller.toLowerCase()])];
        const roles = await Promise.all(
          parties.map(party =>
            publicClient.readContract({
              address: disputeContract.address,
              abi: disputeContract.abi,
              functionName: "hasRole",
              args: [role, party as `0x${string}`],
            }),
          ),
        );
        result[Number(d.disputeId)] = Math.max(0, Number(activeArbiters || 0) - roles.filter(Boolean).length);
      }
      return result;
    },
  });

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
      notification.error(err?.shortMessage || err?.message || "Không thể cấp chứng nhận cho danh mục này");
    } finally {
      setBusy(false);
    }
  };

  const handleCommitVote = async (disputeId: number) => {
    if (!address || !publicClient) return;
    if (!disputeContract) return;
    const existingVote = await publicClient.readContract({
      address: disputeContract.address,
      abi: disputeContract.abi,
      functionName: "getArbiterVote",
      args: [BigInt(disputeId), address],
    });
    if (existingVote && typeof existingVote === "object" && "committed" in existingVote && existingVote.committed) {
      notification.error("Ví này đã Commit; giữ nguyên phiếu và salt để Reveal");
      return;
    }
    const pct = voteSharePct[disputeId] ?? 50;
    const bps = Math.round(pct * 100);
    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    const salt = `0x${Array.from(randomBytes)
      .map(b => b.toString(16).padStart(2, "0"))
      .join("")}` as `0x${string}`;

    const commitHash = keccak256(encodePacked(["uint16", "bytes32", "address"], [bps, salt, address]));

    setBusy(true);
    try {
      localStorage.setItem(voteStorageKey(disputeId), JSON.stringify({ pct, salt }));
      const tx = await writeDispute({
        functionName: "commitVote",
        args: [BigInt(disputeId), commitHash],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      localStorage.setItem(voteStorageKey(disputeId), JSON.stringify({ pct, salt }));
      setRevealInputs(prev => ({ ...prev, [disputeId]: { pct, salt } }));
      notification.success("Đã gửi phiếu kín (Commit)");
      await refetchDisputes();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi bỏ phiếu kín");
    } finally {
      setBusy(false);
    }
  };

  const loadSavedVote = (disputeId: number) => {
    if (!address) return null;
    if (revealInputs[disputeId]) return revealInputs[disputeId];
    try {
      const raw = localStorage.getItem(voteStorageKey(disputeId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const exportVote = (disputeId: number) => {
    const vote = loadSavedVote(disputeId);
    if (!vote?.salt || !address || !disputeContract) return;
    const backup = { chainId: targetNetwork.id, contract: disputeContract.address, address, disputeId, ...vote };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `veriasset-vote-${disputeId}-${address}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importVote = async (disputeId: number, file?: File) => {
    if (!file || !address || !disputeContract || !publicClient) return;
    try {
      const vote = JSON.parse(await file.text());
      if (
        vote.chainId !== targetNetwork.id ||
        vote.contract?.toLowerCase() !== disputeContract.address.toLowerCase() ||
        vote.address?.toLowerCase() !== address.toLowerCase() ||
        vote.disputeId !== disputeId ||
        !Number.isInteger(vote.pct) ||
        vote.pct < 0 ||
        vote.pct > 100 ||
        !/^0x[0-9a-fA-F]{64}$/.test(vote.salt)
      ) {
        throw new Error("Bản sao phiếu không đúng mạng, ví, hồ sơ hoặc định dạng");
      }
      const onchain = await publicClient.readContract({
        address: disputeContract.address,
        abi: disputeContract.abi,
        functionName: "getArbiterVote",
        args: [BigInt(disputeId), address],
      });
      const hash = keccak256(encodePacked(["uint16", "bytes32", "address"], [vote.pct * 100, vote.salt, address]));
      if (!onchain || typeof onchain !== "object" || !("commitHash" in onchain) || onchain.commitHash !== hash) {
        throw new Error("Phiếu không khớp Commit trên blockchain");
      }
      const restored = { pct: vote.pct, salt: vote.salt };
      localStorage.setItem(voteStorageKey(disputeId), JSON.stringify(restored));
      setRevealInputs(prev => ({ ...prev, [disputeId]: restored }));
      notification.success("Đã khôi phục phiếu đúng với Commit onchain");
    } catch (error: any) {
      notification.error(error.message || "Không thể khôi phục phiếu");
    }
  };

  const handleRevealVote = async (disputeId: number) => {
    if (!publicClient) return;
    const saved = loadSavedVote(disputeId);
    if (!saved || !saved.salt) {
      notification.error("Chưa có mã salt cho phiếu này");
      return;
    }
    setBusy(true);
    try {
      const tx = await writeDispute({
        functionName: "revealVote",
        args: [BigInt(disputeId), Math.round(saved.pct * 100), saved.salt as `0x${string}`],
      });
      if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
      notification.success("Đã công khai phiếu bầu (Reveal)");
      await refetchDisputes();
    } catch (err: any) {
      notification.error(err?.shortMessage || err?.message || "Lỗi khi mở phiếu");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-base-300 pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight m-0">
            Cổng Thẩm định &amp; Tòa Trọng tài
          </h1>
          <p className="text-sm text-base-content/70 m-0 mt-1">
            Tổ chức thẩm định cấp chứng nhận nguồn gốc và hội đồng trọng tài xét xử tranh chấp qua bỏ phiếu kín.
          </p>
        </div>

        <div className="flex gap-2 bg-base-100 border border-base-300 p-1 rounded-lg w-fit">
          <button
            type="button"
            className={`btn btn-sm gap-1.5 ${tab === "verifier" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setTab("verifier")}
          >
            <ShieldCheckIcon className="h-4 w-4" />
            <span>Bàn thẩm định</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm gap-1.5 ${tab === "court" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setTab("court")}
          >
            <ScaleIcon className="h-4 w-4" />
            <span>Tòa trọng tài ({disputes.length})</span>
          </button>
        </div>
      </div>

      {tab === "verifier" ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="registry-panel p-5 space-y-3">
              <div className="text-xs font-semibold text-base-content/60">Quyền thẩm định của ví hiện tại</div>
              {myVerifier ? (
                <div className="p-4 rounded-lg bg-accent/10 border border-accent/30 space-y-2">
                  <div className="font-bold text-accent flex items-center gap-1.5">
                    <CheckBadgeIcon className="h-5 w-5" />
                    {myVerifier.orgName}
                  </div>
                  <div className="text-xs text-base-content/80">
                    Danh mục phụ trách:{" "}
                    {myVerifier.categories.map((c: number) => ASSET_CATEGORIES[Number(c)]?.name).join(", ")}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-base-200 border border-base-300 text-xs text-base-content/75">
                  Ví đang kết nối chưa có quyền thẩm định. Dùng Account #0, #1 hoặc #2 của Hardhat để thử cấp chứng
                  nhận.
                </div>
              )}
            </div>

            <div className="registry-panel p-5 space-y-3">
              <h2 className="font-display text-base font-bold m-0">Danh sách tổ chức thẩm định</h2>
              <div className="space-y-2.5">
                {verifiers.map((v, idx) => (
                  <div key={idx} className="p-3.5 rounded-lg bg-base-200 border border-base-300 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{v.orgName}</span>
                      <span className={`badge badge-xs ${v.active ? "badge-accent text-white" : "badge-ghost"}`}>
                        {v.active ? "Hoạt động" : "Ngưng"}
                      </span>
                    </div>
                    <Address address={v.account} size="xs" />
                    <div className="flex flex-wrap gap-1 pt-1">
                      {v.categories.map((c: number) => (
                        <span key={c} className="badge badge-outline badge-xs border-base-300">
                          {ASSET_CATEGORIES[Number(c)]?.shortName}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            {myVerifier && selectedAssetId > 0 && (
              <form onSubmit={handleIssueVerification} className="registry-panel p-5 space-y-4 border-primary/40">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-base m-0">
                    Cấp chứng nhận cho Hộ chiếu #{selectedAssetId}
                  </h3>
                  <button type="button" onClick={() => setSelectedAssetId(0)} className="btn btn-ghost btn-xs">
                    Đóng
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <select
                    className="select select-bordered select-sm"
                    value={attType}
                    onChange={e => setAttType(Number(e.target.value))}
                  >
                    <option value={0}>Xác minh quyền sở hữu</option>
                    <option value={1}>Xác minh chính hãng</option>
                    <option value={2}>Kiểm định kỹ thuật / ODO</option>
                    <option value={3}>Nhật ký bảo trì</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Kết luận thẩm định..."
                    className="input input-bordered input-sm"
                    value={attSummary}
                    onChange={e => setAttSummary(e.target.value)}
                  />
                </div>
                <button disabled={busy} type="submit" className="btn btn-primary btn-sm">
                  {busy ? "Đang ký..." : "Ký chứng nhận lên chuỗi"}
                </button>
              </form>
            )}

            <div className="registry-panel p-5 space-y-3">
              <h2 className="font-display text-base font-bold m-0">Sổ theo dõi tài sản</h2>
              <div className="divide-y divide-base-300">
                {assets.map(a => {
                  const cat = ASSET_CATEGORIES[a.category];
                  const canVerify = myVerifier && myVerifier.categories.some((c: number) => Number(c) === a.category);
                  return (
                    <div
                      key={a.tokenId}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-base-content/60 tabular-nums">#{a.tokenId}</span>
                          <Link href={`/asset/${a.tokenId}`} className="font-bold text-sm hover:text-primary truncate">
                            {a.metadata.name}
                          </Link>
                          <span className="badge badge-xs bg-base-200 border-base-300">{cat?.name}</span>
                        </div>
                        {a.metadata.location && (
                          <div className="text-xs text-base-content/60">{a.metadata.location}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {a.isVerified ? (
                          <span className="badge badge-accent badge-sm text-white gap-1">
                            <CheckBadgeIcon className="h-3.5 w-3.5" /> Đã xác thực
                          </span>
                        ) : (
                          <span className="badge badge-warning badge-sm">Chờ thẩm định</span>
                        )}
                        {canVerify && (
                          <button
                            type="button"
                            onClick={() => setSelectedAssetId(a.tokenId)}
                            className="btn btn-primary btn-xs"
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
        <div className="space-y-6">
          <div className="registry-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="font-bold text-sm flex items-center gap-2">
                <LockClosedIcon className="h-4 w-4 text-primary" />
                <span>Tòa án Trọng tài Commit–Reveal (Trung vị &amp; Ký quỹ Chống thông đồng)</span>
              </div>
              <p className="text-xs text-base-content/75 m-0">
                Quorum tối thiểu: <strong className="tabular-nums">{Number(minQuorum || 2)} trọng tài</strong> • Đang ký
                quỹ: <strong className="tabular-nums">{Number(activeArbiters || 0)} trọng tài</strong> • Mức cọc tối
                thiểu:{" "}
                <strong className="tabular-nums">{minArbiterStake ? formatEther(minArbiterStake) : "0.05"} ETH</strong>{" "}
                (Trên Local Hardhat, các ví #0, #1, #2 đã được nạp cọc sẵn).
              </p>
              {address && (
                <p className="text-xs text-primary font-semibold m-0 tabular-nums">
                  Cọc Trọng tài hiện tại của bạn: {myStake ? formatEther(myStake) : "0"} ETH
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className={`badge ${isArbiter ? "badge-accent text-white" : "badge-ghost"} py-3`}>
                {isArbiter ? "Đang giữ quyền Trọng tài" : "Chưa đủ cọc Trọng tài"}
              </span>
              {address && (
                <>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      if (!publicClient) return;
                      setBusy(true);
                      try {
                        const stakeVal = minArbiterStake && minArbiterStake > 0n ? minArbiterStake : 50000000000000000n;
                        const tx = await writeDispute({
                          functionName: "stakeAsArbiter",
                          value: stakeVal,
                        });
                        if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
                        notification.success("Đã nạp cọc trở thành Trọng tài");
                        await Promise.all([checkRoles(), refetchMyStake(), refetchActiveArbiters()]);
                      } catch (err: any) {
                        notification.error(err?.shortMessage || "Không thể nạp cọc");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="btn btn-primary btn-xs"
                  >
                    Đặt cọc Trọng tài
                  </button>
                  {myStake && myStake > 0n && (
                    <button
                      disabled={busy}
                      onClick={async () => {
                        if (!publicClient) return;
                        setBusy(true);
                        try {
                          const tx = await writeDispute({
                            functionName: "unstakeArbiter",
                            args: [myStake],
                          });
                          if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
                          notification.success("Đã rút tiền cọc Trọng tài");
                          await Promise.all([checkRoles(), refetchMyStake(), refetchActiveArbiters()]);
                        } catch (err: any) {
                          notification.error(err?.shortMessage || "Không thể rút cọc khi đang có phiếu treo");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="btn btn-outline border-base-300 btn-xs"
                    >
                      Rút cọc
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {disputes.length === 0 ? (
            <div className="registry-panel p-12 text-center space-y-2">
              <ScaleIcon className="h-9 w-9 mx-auto text-base-content/40" />
              <div className="font-display font-bold text-lg">Chưa có hồ sơ tranh chấp</div>
              <p className="text-sm text-base-content/70 m-0">
                Khi bên mua hoặc bên bán mở tranh chấp trong một giao dịch ký quỹ, hồ sơ sẽ hiển thị tại đây.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {disputes.map(d => {
                const dId = Number(d.disputeId);
                const saved = loadSavedVote(dId);
                const pct = voteSharePct[dId] ?? 50;
                const isPartyConflict =
                  address &&
                  (address.toLowerCase() === d.buyer.toLowerCase() || address.toLowerCase() === d.seller.toLowerCase());
                const nowSec = chainTime;
                const canExpire =
                  (d.status === 0 && nowSec >= Number(d.commitDeadline) && Number(d.commitCount) === 0) ||
                  (d.status === 1 &&
                    nowSec >= Number(d.revealDeadline) &&
                    Number(d.revealCount) < Number(minQuorum || 2));
                return (
                  <div key={dId} className="registry-panel p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-lg">Hồ sơ #{dId}</span>
                      <span className="font-mono text-xs text-base-content/60">Listing #{Number(d.listingId)}</span>
                    </div>

                    <DisputePhaseBar status={d.status} />
                    {isArbiter && d.status < 2 && (
                      <div className="space-y-2 text-xs">
                        <button
                          className="btn btn-outline btn-xs"
                          disabled={!saved?.salt}
                          onClick={() => exportVote(dId)}
                        >
                          Tải bản sao phiếu bí mật
                        </button>
                        <label className="block">
                          Khôi phục phiếu từ JSON
                          <input
                            type="file"
                            accept="application/json,.json"
                            className="file-input file-input-bordered file-input-xs w-full mt-1"
                            onChange={e => {
                              void importVote(dId, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <span>Giữ riêng file này đến khi Reveal.</span>
                      </div>
                    )}

                    <div className="p-3.5 rounded-lg bg-base-200 border border-base-300 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-base-content/65">Số tiền ký quỹ:</span>
                        <span className="font-bold text-primary tabular-nums">{formatEther(d.escrowedAmount)} ETH</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-base-content/65">Người mua:</span>
                        <Address address={d.buyer} size="xs" />
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-base-content/65">Người bán:</span>
                        <Address address={d.seller} size="xs" />
                      </div>
                      <div>
                        <span className="text-base-content/65 block">Bằng chứng:</span>
                        <span className="font-medium break-all">{d.evidenceURI}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-base-content/75 tabular-nums">
                      <span>Đã Commit: {Number(d.commitCount)} phiếu</span>
                      <span>Đã Reveal: {Number(d.revealCount)} phiếu</span>
                    </div>

                    {d.status === 0 && isArbiter && isPartyConflict && (
                      <div className="p-2.5 rounded-lg bg-warning/10 border border-warning/30 text-xs text-warning-content">
                        Ví này là bên mua hoặc bên bán trong giao dịch, không được bỏ phiếu để tránh xung đột lợi ích.
                      </div>
                    )}

                    {d.status === 0 && isArbiter && !isPartyConflict && (
                      <div className="space-y-3 pt-3 border-t border-base-300">
                        <div className="flex justify-between text-xs font-semibold tabular-nums">
                          <span>Hoàn người mua: {pct}%</span>
                          <span>Trả người bán: {100 - pct}%</span>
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
                            disabled={busy || !chainTime || nowSec >= Number(d.commitDeadline)}
                            onClick={() => handleCommitVote(dId)}
                            className="btn btn-primary btn-sm flex-1"
                          >
                            Gửi phiếu kín (Commit)
                          </button>
                          {Number(d.commitCount) > 0 &&
                            (nowSec >= Number(d.commitDeadline) ||
                              (eligibleCounts[dId] !== undefined &&
                                eligibleCounts[dId] >= Number(minQuorum || 2) &&
                                Number(d.commitCount) >= eligibleCounts[dId])) && (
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
                                    notification.success("Đã chuyển sang giai đoạn Mở phiếu");
                                    await refetchDisputes();
                                  } catch (err: any) {
                                    notification.error(err?.shortMessage || "Chưa thể chuyển giai đoạn");
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="btn btn-outline border-base-300 btn-sm"
                              >
                                Chuyển sang Mở phiếu
                              </button>
                            )}
                        </div>
                      </div>
                    )}

                    {d.status === 1 && isArbiter && (
                      <div className="space-y-3 pt-3 border-t border-base-300">
                        {saved && (
                          <div className="text-xs bg-info/10 p-2.5 rounded-lg">
                            Phiếu đã lưu cục bộ: Hoàn người mua <strong>{saved.pct}%</strong>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={saved?.pct ?? ""}
                            placeholder="% hoàn người mua"
                            className="input input-bordered input-xs"
                            onChange={e =>
                              setRevealInputs(prev => ({
                                ...prev,
                                [dId]: { pct: Number(e.target.value), salt: prev[dId]?.salt ?? saved?.salt ?? "" },
                              }))
                            }
                          />
                          <input
                            type="text"
                            value={saved?.salt ?? ""}
                            placeholder="Salt hex (0x...)"
                            className="input input-bordered input-xs"
                            onChange={e =>
                              setRevealInputs(prev => ({
                                ...prev,
                                [dId]: { pct: prev[dId]?.pct ?? saved?.pct ?? 0, salt: e.target.value },
                              }))
                            }
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            disabled={busy || !chainTime || nowSec >= Number(d.revealDeadline)}
                            onClick={() => handleRevealVote(dId)}
                            className="btn btn-info text-white btn-sm flex-1"
                          >
                            Mở phiếu (Reveal)
                          </button>
                          {Number(d.revealCount) >= Number(minQuorum || 2) &&
                            (nowSec >= Number(d.revealDeadline) ||
                              (Number(d.revealCount) === Number(d.commitCount) &&
                                Number(d.revealCount) >= Number(minQuorum || 2))) && (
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
                                    notification.success("Đã chốt phán quyết & phân bổ tiền ký quỹ");
                                    await Promise.all([refetchDisputes(), refetchAll()]);
                                  } catch (err: any) {
                                    notification.error(err?.shortMessage || "Chưa thể chốt phán quyết");
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="btn btn-accent text-white btn-sm"
                              >
                                Chốt phán quyết
                              </button>
                            )}
                        </div>
                      </div>
                    )}

                    {d.status === 2 && (
                      <div className="p-3 rounded-lg bg-accent/10 border border-accent/30 text-xs font-semibold text-accent tabular-nums">
                        Phán quyết trung vị: Hoàn người mua {(d.finalBuyerShareBps / 100).toFixed(1)}% • Trả người bán{" "}
                        {((10000 - d.finalBuyerShareBps) / 100).toFixed(1)}%
                      </div>
                    )}

                    {d.status === 3 && (
                      <div className="p-3 rounded-lg bg-warning/10 border border-warning/30 text-xs font-semibold text-warning-content">
                        Tranh chấp đã hết hạn (không đủ trọng tài bỏ phiếu): Tiền đã hoàn 100% về người mua và NFT trả
                        lại người bán.
                      </div>
                    )}

                    {canExpire && (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          if (!publicClient) return;
                          setBusy(true);
                          try {
                            const tx = await writeDispute({
                              functionName: "resolveExpiredDispute",
                              args: [BigInt(dId)],
                            });
                            if (tx) await publicClient.waitForTransactionReceipt({ hash: tx });
                            notification.success("Đã giải phóng tranh chấp quá hạn & hoàn tiền ký quỹ");
                            await Promise.all([refetchDisputes(), refetchAll()]);
                          } catch (err: any) {
                            notification.error(err?.shortMessage || "Chưa thể giải phóng tranh chấp");
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="btn btn-outline btn-warning btn-sm w-full"
                      >
                        Giải phóng tranh chấp quá hạn (Fallback 100% Buyer)
                      </button>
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
    <Suspense fallback={<div className="max-w-7xl mx-auto p-10">Đang tải cổng thẩm định...</div>}>
      <VerifyAndCourtContent />
    </Suspense>
  );
}
