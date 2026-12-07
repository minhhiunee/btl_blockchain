import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import {
  AssetPassportNFT,
  AssetAttestationRegistry,
  ReputationSBT,
  DisputeResolution,
  AssetMarketplaceEscrow,
  MockUSDC,
} from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("VeriAsset Stateful Fuzz & Solvency Invariant Suite", function () {
  this.timeout(120000);
  it("preserves exact ETH & VUSDC solvency invariants across 150 randomized operations", async () => {
    const signers = await ethers.getSigners();
    const actors: HardhatEthersSigner[] = signers.slice(1, 7); // 6 actors

    const USDCFactory = await ethers.getContractFactory("MockUSDC");
    const mockUSDC = (await USDCFactory.deploy()) as MockUSDC;
    const usdcAddr = await mockUSDC.getAddress();

    const AssetNFTFactory = await ethers.getContractFactory("AssetPassportNFT");
    const assetNFT = (await AssetNFTFactory.deploy()) as AssetPassportNFT;

    const RegistryFactory = await ethers.getContractFactory("AssetAttestationRegistry");
    const registry = (await RegistryFactory.deploy(await assetNFT.getAddress())) as AssetAttestationRegistry;

    const SBTFactory = await ethers.getContractFactory("ReputationSBT");
    const sbt = (await SBTFactory.deploy()) as ReputationSBT;

    const DisputeFactory = await ethers.getContractFactory("DisputeResolution");
    const disputeCourt = (await DisputeFactory.deploy(3600, 3600, 1)) as DisputeResolution;

    const MarketplaceFactory = await ethers.getContractFactory("AssetMarketplaceEscrow");
    const marketplace = (await MarketplaceFactory.deploy(
      await assetNFT.getAddress(),
      await registry.getAddress(),
      await sbt.getAddress(),
      await disputeCourt.getAddress(),
    )) as AssetMarketplaceEscrow;

    const marketAddr = await marketplace.getAddress();
    const MARKETPLACE_ROLE = await assetNFT.MARKETPLACE_ROLE();
    const MINTER_ROLE = await sbt.MINTER_ROLE();

    await assetNFT.grantRole(MARKETPLACE_ROLE, marketAddr);
    await registry.grantRole(MARKETPLACE_ROLE, marketAddr);
    await sbt.grantRole(MINTER_ROLE, marketAddr);
    await sbt.grantRole(MINTER_ROLE, await disputeCourt.getAddress());
    await disputeCourt.setMarketplace(marketAddr);
    await disputeCourt.setReputationSBT(await sbt.getAddress());

    const arbiter = signers[8];
    await disputeCourt.connect(arbiter).stakeAsArbiter({ value: ethers.parseEther("0.1") });

    for (const actor of actors) {
      await mockUSDC.connect(actor).faucetMint(ethers.parseEther("5000"));
      await mockUSDC.connect(actor).approve(marketAddr, ethers.MaxUint256);
      await assetNFT.connect(actor).setApprovalForAll(marketAddr, true);
    }

    // Deterministic PRNG for reproducible fuzzing
    let seed = 20261207;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };

    const ONE_DAY = 86400;
    const checkSolvencyInvariant = async () => {
      const listings = await marketplace.getAllListings();
      let expectedEth = 0n;
      let expectedUsdc = 0n;

      for (const l of listings) {
        const status = Number(l.status);
        // Active escrow statuses where funds remain locked in contract: Listed (auction bid), Funded, Delivered, Disputed, CheckoutRequested
        if (status === 0 || status === 1 || status === 2 || status === 4 || status === 7) {
          if (l.paymentToken === ethers.ZeroAddress) {
            expectedEth += l.escrowedAmount;
          } else {
            expectedUsdc += l.escrowedAmount;
          }
        }
      }

      const trackedAddresses = [...actors.map(a => a.address), signers[0].address];
      for (const addr of trackedAddresses) {
        expectedEth += await marketplace.pendingWithdrawals(addr);
        expectedUsdc += await marketplace.pendingTokenWithdrawals(addr, usdcAddr);
      }

      const actualEth = await ethers.provider.getBalance(marketAddr);
      const actualUsdc = await mockUSDC.balanceOf(marketAddr);

      expect(actualEth).to.equal(expectedEth, "ETH solvency mismatch!");
      expect(actualUsdc).to.equal(expectedUsdc, "VUSDC solvency mismatch!");
    };

    let successfulTransactions = 0;
    const blockBefore = await ethers.provider.getBlockNumber();
    for (let step = 0; step < 150; step++) {
      const actor = actors[nextRand() % actors.length];
      const action = nextRand() % 11;

      try {
        if (action === 0 || action === 1) {
          // Mint & list ETH or VUSDC sale
          const tx = await assetNFT
            .connect(actor)
            .mintAsset("ipfs://fuzz", nextRand() % 6, ethers.id(`doc-${step}`), 200);
          await tx.wait();
          const tokenId = await assetNFT.totalAssets();
          const price = ethers.parseEther("0.2");
          if (action === 0) {
            await marketplace.connect(actor).listAssetForSale(tokenId, price, ONE_DAY);
          } else {
            await marketplace.connect(actor).listAssetForSaleWithToken(tokenId, usdcAddr, price, ONE_DAY);
          }
        } else if (action === 2) {
          // Mint & list Rent
          await assetNFT.connect(actor).mintAsset("ipfs://rent", 0, ethers.ZeroHash, 0);
          const tokenId = await assetNFT.totalAssets();
          await marketplace
            .connect(actor)
            .listAssetForRent(tokenId, ethers.parseEther("0.05"), ethers.parseEther("0.1"), 7);
        } else if (action === 3) {
          // Mint & list Auction
          await assetNFT.connect(actor).mintAsset("ipfs://auc", 3, ethers.ZeroHash, 0);
          const tokenId = await assetNFT.totalAssets();
          await marketplace.connect(actor).listAssetForAuction(tokenId, ethers.parseEther("0.1"), ONE_DAY);
        } else {
          const totalL = Number(await marketplace.totalListings());
          if (totalL === 0) continue;
          const lid = (nextRand() % totalL) + 1;
          const l = await marketplace.getListing(lid);
          const status = Number(l.status);
          const mode = Number(l.mode);

          if (action === 4 && status === 0) {
            if (mode === 0 && l.seller !== actor.address) {
              if (l.paymentToken === ethers.ZeroAddress) {
                await marketplace.connect(actor).fundPurchase(lid, { value: l.price });
              } else {
                await marketplace.connect(actor).fundPurchaseWithToken(lid);
              }
            } else if (mode === 1 && l.seller !== actor.address) {
              const totalPaid = l.price * 2n + l.securityDeposit;
              await marketplace.connect(actor).rentAsset(lid, 2, { value: totalPaid });
            } else if (mode === 2 && l.seller !== actor.address) {
              const bid = l.buyer === ethers.ZeroAddress ? l.price : l.escrowedAmount + l.escrowedAmount / 10n;
              await marketplace.connect(actor).placeBid(lid, { value: bid });
            }
          } else if (action === 5 && status === 1 && (mode === 0 || mode === 2)) {
            await marketplace.connect(await ethers.getSigner(l.seller)).markDelivered(lid);
          } else if (action === 6 && (status === 1 || status === 2) && (mode === 0 || mode === 2)) {
            await marketplace.connect(await ethers.getSigner(l.buyer)).confirmReceipt(lid);
          } else if (action === 7 && mode === 1 && status === 1) {
            await marketplace.connect(await ethers.getSigner(l.buyer)).requestRentalCheckout(lid);
          } else if (action === 8 && mode === 1 && status === 7) {
            await marketplace.connect(await ethers.getSigner(l.seller)).completeRental(lid);
          } else if (action === 9 && (status === 1 || status === 2) && l.buyer !== ethers.ZeroAddress) {
            await marketplace.connect(await ethers.getSigner(l.buyer)).openDispute(lid, "fuzz-dispute");
            const dId = (await marketplace.getListing(lid)).disputeId;
            const salt = ethers.id(`salt-${step}`);
            const share = (nextRand() % 101) * 100;
            const c = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [share, salt, arbiter.address]);
            await disputeCourt.connect(arbiter).commitVote(dId, c);
            await disputeCourt.connect(arbiter).advanceToReveal(dId);
            await disputeCourt.connect(arbiter).revealVote(dId, share, salt);
            await disputeCourt.connect(arbiter).finalizeDispute(dId);
          } else if (action === 10) {
            if ((await marketplace.pendingWithdrawals(actor.address)) > 0n) {
              await marketplace.connect(actor).withdraw();
            }
            if ((await marketplace.pendingTokenWithdrawals(actor.address, usdcAddr)) > 0n) {
              await marketplace.connect(actor).withdrawToken(usdcAddr);
            }
            await time.increase(3600);
          }
        }
      } catch (error: any) {
        const knownErrors = [marketplace, assetNFT, mockUSDC, disputeCourt, registry, sbt];
        const data = error?.data;
        const expected =
          typeof data === "string" &&
          knownErrors.some(contract => {
            try {
              const parsed = contract.interface.parseError(data);
              return parsed !== null && parsed.name !== "Panic" && parsed.name !== "Error";
            } catch {
              return false;
            }
          });
        if (!expected) throw error;
      }
      await checkSolvencyInvariant();
    }
    const blockAfter = await ethers.provider.getBlockNumber();
    for (let n = blockBefore + 1; n <= blockAfter; n++) {
      const block = await ethers.provider.getBlock(n);
      for (const hash of block?.transactions ?? []) {
        if ((await ethers.provider.getTransactionReceipt(hash))?.status === 1) successfulTransactions++;
      }
    }
    expect(successfulTransactions).to.be.greaterThan(10);
    expect(await marketplace.totalListings()).to.be.greaterThan(0n);
    console.log(`Randomized sequence: 150 attempts; ${successfulTransactions} successful transactions`);
  });
});
