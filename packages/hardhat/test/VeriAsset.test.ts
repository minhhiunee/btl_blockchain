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

describe("VeriAsset Platform (Hardened Audit Suite)", function () {
  let mockUSDC: MockUSDC;
  let assetNFT: AssetPassportNFT;
  let registry: AssetAttestationRegistry;
  let sbt: ReputationSBT;
  let disputeCourt: DisputeResolution;
  let marketplace: AssetMarketplaceEscrow;

  let admin: HardhatEthersSigner;
  let seller: HardhatEthersSigner;
  let buyer: HardhatEthersSigner;
  let bidder2: HardhatEthersSigner;
  let verifier: HardhatEthersSigner;
  let arbiter1: HardhatEthersSigner;
  let arbiter2: HardhatEthersSigner;
  let arbiter3: HardhatEthersSigner;

  const DOC_HASH = ethers.sha256(ethers.toUtf8Bytes("VERIASSET_LEGAL_DOC_V1"));
  const SAMPLE_URI = "ipfs://QmVeriAssetSampleMetadata";
  const ONE_DAY = 86400;

  beforeEach(async () => {
    [admin, seller, buyer, bidder2, verifier, arbiter1, arbiter2, arbiter3] = await ethers.getSigners();

    const USDCFactory = await ethers.getContractFactory("MockUSDC");
    mockUSDC = (await USDCFactory.deploy()) as MockUSDC;

    const AssetNFTFactory = await ethers.getContractFactory("AssetPassportNFT");
    assetNFT = (await AssetNFTFactory.deploy()) as AssetPassportNFT;

    const RegistryFactory = await ethers.getContractFactory("AssetAttestationRegistry");
    registry = (await RegistryFactory.deploy(await assetNFT.getAddress())) as AssetAttestationRegistry;

    const SBTFactory = await ethers.getContractFactory("ReputationSBT");
    sbt = (await SBTFactory.deploy()) as ReputationSBT;

    const DisputeFactory = await ethers.getContractFactory("DisputeResolution");
    disputeCourt = (await DisputeFactory.deploy(ONE_DAY, ONE_DAY, 2)) as DisputeResolution;

    const MarketplaceFactory = await ethers.getContractFactory("AssetMarketplaceEscrow");
    marketplace = (await MarketplaceFactory.deploy(
      await assetNFT.getAddress(),
      await registry.getAddress(),
      await sbt.getAddress(),
      await disputeCourt.getAddress(),
    )) as AssetMarketplaceEscrow;

    const MARKETPLACE_ROLE = await assetNFT.MARKETPLACE_ROLE();
    const MINTER_ROLE = await sbt.MINTER_ROLE();

    await assetNFT.grantRole(MARKETPLACE_ROLE, await marketplace.getAddress());
    await registry.grantRole(MARKETPLACE_ROLE, await marketplace.getAddress());
    await sbt.grantRole(MINTER_ROLE, await marketplace.getAddress());
    await sbt.grantRole(MINTER_ROLE, await disputeCourt.getAddress());
    await disputeCourt.setMarketplace(await marketplace.getAddress());
    await disputeCourt.setReputationSBT(await sbt.getAddress());

    await registry.registerVerifier(verifier.address, "National Registry", [0, 1]);
    await disputeCourt.connect(arbiter1).stakeAsArbiter({ value: ethers.parseEther("0.1") });
    await disputeCourt.connect(arbiter2).stakeAsArbiter({ value: ethers.parseEther("0.1") });
    await disputeCourt.connect(arbiter3).stakeAsArbiter({ value: ethers.parseEther("0.1") });
  });

  describe("AssetPassportNFT & Custody Beneficial Owner & Pagination", () => {
    it("mints multi-category NFT, tracks custodyDepositor when listed, and paginates", async () => {
      await expect(assetNFT.connect(seller).mintAsset(SAMPLE_URI, 1, DOC_HASH, 500))
        .to.emit(assetNFT, "AssetMinted")
        .withArgs(1n, seller.address, 1, DOC_HASH, SAMPLE_URI);

      expect(await assetNFT.verifyDocumentHash(1, DOC_HASH)).to.be.true;
      const [receiver, royaltyAmount] = await assetNFT.royaltyInfo(1, ethers.parseEther("2"));
      expect(receiver).to.equal(seller.address);
      expect(royaltyAmount).to.equal(ethers.parseEther("0.1"));

      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), ONE_DAY);
      expect(await assetNFT.ownerOf(1)).to.equal(await marketplace.getAddress());
      expect(await assetNFT.beneficialOwnerOf(1)).to.equal(seller.address);

      // F-08: Attestation subject on listed asset is real seller, not Marketplace
      await registry.connect(verifier).issueVerification(1, 2, DOC_HASH, "ODO verified");
      const atts = await registry.getAssetAttestations(1);
      expect(atts[0].subject).to.equal(seller.address);

      const [pageItems, total] = await assetNFT.getAssetsPaginated(0, 10);
      expect(total).to.equal(1n);
      expect(pageItems.length).to.equal(1);
    });

    it("F-11: invalidates verification immediately if documentHash is tampered after verification", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await registry.connect(verifier).issueVerification(1, 0, DOC_HASH, "Deed verified");
      expect(await registry.isAssetVerified(1)).to.be.true;

      const tamperedHash = ethers.sha256(ethers.toUtf8Bytes("TAMPERED_DOC"));
      await assetNFT.connect(seller).updateDocumentHash(1, tamperedHash);
      expect(await registry.isAssetVerified(1)).to.be.false;
    });

    it("rejects royalty >10%, empty URI, and expires ERC-4907 automatically", async () => {
      await expect(assetNFT.connect(seller).mintAsset("", 0, DOC_HASH, 100)).to.be.revertedWithCustomError(
        assetNFT,
        "EmptyTokenURI",
      );
      await expect(assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 1001)).to.be.revertedWithCustomError(
        assetNFT,
        "RoyaltyTooHigh",
      );

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      const now = await time.latest();
      await assetNFT.connect(seller).setUser(1, buyer.address, now + 3600);
      expect(await assetNFT.userOf(1)).to.equal(buyer.address);
      await time.increase(3601);
      expect(await assetNFT.userOf(1)).to.equal(ethers.ZeroAddress);
    });
  });

  describe("ReputationSBT (ERC-5192) & Anti-Wash-Trading", () => {
    it("blocks transfers and approvals on Soulbound Tokens", async () => {
      const MINTER_ROLE = await sbt.MINTER_ROLE();
      await sbt.grantRole(MINTER_ROLE, admin.address);
      await sbt.mintBadge(seller.address, 1, "ipfs://badge");
      expect(await sbt.locked(1)).to.be.true;

      await expect(sbt.connect(seller).transferFrom(seller.address, buyer.address, 1)).to.be.revertedWithCustomError(
        sbt,
        "SoulboundNonTransferable",
      );
      await expect(sbt.connect(seller).approve(buyer.address, 1)).to.be.revertedWithCustomError(
        sbt,
        "SoulboundNonTransferable",
      );
      await expect(sbt.connect(seller).setApprovalForAll(buyer.address, true)).to.be.revertedWithCustomError(
        sbt,
        "SoulboundNonTransferable",
      );
    });

    it("F-12: does NOT mint SBT for dust 1 wei wash trades", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForSale(1, 1000n, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: 1000n });
      await marketplace.connect(buyer).confirmReceipt(1);

      expect((await sbt.getBadgesOf(seller.address)).length).to.equal(0);
      expect((await sbt.getBadgesOf(buyer.address)).length).to.equal(0);
    });
  });

  describe("Sale Escrow (ETH & VUSDC), Timeouts, Royalties, Fee & Anti-Griefing", () => {
    it("F-01: rejects short escrowDuration (<1 day) and resets inspection window on markDelivered", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 1, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await expect(
        marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 60),
      ).to.be.revertedWithCustomError(marketplace, "InvalidDuration");

      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: ethers.parseEther("1") });
      await time.increase(ONE_DAY - 10);
      await marketplace.connect(seller).markDelivered(1);

      // Seller cannot immediately claim receipt; buyer gets full 2-day INSPECTION_WINDOW
      await expect(marketplace.connect(seller).confirmReceipt(1)).to.be.revertedWithCustomError(
        marketplace,
        "DeadlineNotReached",
      );
      await time.increase(2 * ONE_DAY + 1);
      await marketplace.connect(seller).confirmReceipt(1);
      expect(await assetNFT.ownerOf(1)).to.equal(buyer.address);
    });

    it("F-03: allows buyer to reclaim 100% funds via claimRefundAfterTimeout if seller vanishes", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });

      await expect(marketplace.connect(buyer).claimRefundAfterTimeout(1)).to.be.revertedWithCustomError(
        marketplace,
        "DeadlineNotReached",
      );

      await time.increase(ONE_DAY + 1);
      await marketplace.connect(buyer).claimRefundAfterTimeout(1);
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(price);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
    });

    it("completes full sale with 0.5% protocol fee + 5% ERC-2981 royalty + SBT + review", async () => {
      await assetNFT.connect(admin).mintAsset(SAMPLE_URI, 1, DOC_HASH, 500); // 5% royalty
      await assetNFT.connect(admin).transferFrom(admin.address, seller.address, 1);

      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("2.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(seller).markDelivered(1);
      await marketplace.connect(buyer).confirmReceipt(1);

      // Protocol fee: 0.5% of 2.0 = 0.01 ETH -> admin (feeRecipient)
      // Remaining: 1.99 ETH; 5% royalty of 1.99 = 0.0995 ETH -> admin (creator)
      // Total admin = 0.1095 ETH; seller = 1.8905 ETH
      expect(await marketplace.pendingWithdrawals(admin.address)).to.equal(ethers.parseEther("0.1095"));
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("1.8905"));
      expect((await sbt.getBadgesOf(seller.address)).length).to.equal(1);

      await marketplace.connect(buyer).submitReview(1, 5, "Xe chuan");
      const rep = await registry.getUserReputation(seller.address);
      expect(rep.totalScore).to.equal(5n);
    });

    it("supports ERC-20 MockUSDC escrow end-to-end with withdrawToken", async () => {
      const price = ethers.parseEther("2500");
      await mockUSDC.connect(buyer).faucetMint(price);
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);

      await marketplace.connect(seller).listAssetForSaleWithToken(1, await mockUSDC.getAddress(), price, ONE_DAY);
      await mockUSDC.connect(buyer).approve(await marketplace.getAddress(), price);
      await marketplace.connect(buyer).fundPurchaseWithToken(1);
      await marketplace.connect(buyer).confirmReceipt(1);

      const expectedSeller = price - (price * 50n) / 10000n;
      expect(await marketplace.pendingTokenWithdrawals(seller.address, await mockUSDC.getAddress())).to.equal(
        expectedSeller,
      );
      await marketplace.connect(seller).withdrawToken(await mockUSDC.getAddress());
      expect(await mockUSDC.balanceOf(seller.address)).to.equal(expectedSeller);
    });

    it("F-05 & Attack Test: MaliciousNFTReceiver cannot brick settlement; ReentrancyAttacker fails", async () => {
      const ReceiverFactory = await ethers.getContractFactory("MaliciousNFTReceiver");
      const badReceiver = await ReceiverFactory.deploy(await marketplace.getAddress());

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await badReceiver.buyListing(1, { value: price });

      await marketplace.connect(seller).markDelivered(1);
      await time.increase(2 * ONE_DAY + 1);
      // Settlement succeeds despite reverting onERC721Received; NFT queues in claimableNFT
      await marketplace.connect(seller).confirmReceipt(1);
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("0.995"));
      expect(await marketplace.claimableNFT(1)).to.equal(await badReceiver.getAddress());

      // Reentrancy attack on withdraw
      const AttackerFactory = await ethers.getContractFactory("ReentrancyAttacker");
      const attacker = await AttackerFactory.deploy(await marketplace.getAddress());
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 3, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 2);
      await marketplace.connect(seller).listAssetForAuction(2, ethers.parseEther("0.5"), ONE_DAY);
      await attacker.attackBid(2, { value: ethers.parseEther("0.6") });
      await marketplace.connect(bidder2).placeBid(2, { value: ethers.parseEther("1.0") });

      const marketBalBefore = await ethers.provider.getBalance(await marketplace.getAddress());
      await attacker.attackWithdraw();
      const marketBalAfter = await ethers.provider.getBalance(await marketplace.getAddress());
      // Attacker could only withdraw its own 0.6 ETH once
      expect(marketBalBefore - marketBalAfter).to.equal(ethers.parseEther("0.6"));
    });
  });

  describe("F-04: Two-Step Rental Checkout + Inspection Window", () => {
    it("prevents renter from draining deposit immediately and allows landlord dispute or delayed claim", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);

      const pricePerDay = ethers.parseEther("0.1");
      const deposit = ethers.parseEther("0.5");
      await marketplace.connect(seller).listAssetForRent(1, pricePerDay, deposit, 10);
      await marketplace.connect(buyer).rentAsset(1, 3, { value: pricePerDay * 3n + deposit });

      // Renter requests checkout -> revokes ERC-4907 and starts 1-day inspection window
      await marketplace.connect(buyer).requestRentalCheckout(1);
      expect(await assetNFT.userOf(1)).to.equal(ethers.ZeroAddress);

      // Renter cannot drain deposit immediately
      await expect(marketplace.connect(buyer).completeRental(1)).to.be.revertedWithCustomError(
        marketplace,
        "DeadlineNotReached",
      );

      // After 1-day inspection window without landlord dispute, renter completes & reclaims deposit
      await time.increase(ONE_DAY + 1);
      await marketplace.connect(buyer).completeRental(1);
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(deposit);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
    });
  });

  describe("F-09: English Auction 5% Min Increment & Anti-Sniping", () => {
    it("enforces 5% min increment and extends deadline on last-minute bid", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 3, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForAuction(1, ethers.parseEther("1.0"), ONE_DAY);

      await marketplace.connect(buyer).placeBid(1, { value: ethers.parseEther("1.0") });
      await expect(
        marketplace.connect(bidder2).placeBid(1, { value: ethers.parseEther("1.01") }),
      ).to.be.revertedWithCustomError(marketplace, "BidTooLow");

      // Jump to 2 minutes before deadline and place valid +5% bid -> extends deadline by 10 min
      const listingBefore = await marketplace.getListing(1);
      await time.increaseTo(Number(listingBefore.deadline) - 120);
      await marketplace.connect(bidder2).placeBid(1, { value: ethers.parseEther("1.05") });
      const listingAfter = await marketplace.getListing(1);
      expect(listingAfter.deadline).to.be.gt(listingBefore.deadline);
    });
  });

  describe("F-02 & F-06: Commit-Reveal Median, Conflict Check, Slashing & Deadlock Escape", () => {
    it("enforces median against outlier, blocks parties from voting, slashes non-revealer, mints TopArbitrator SBT", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).openDispute(1, "ipfs://evidence");
      const disputeId = (await marketplace.getListing(1)).disputeId;

      // Buyer or seller cannot commit even if they stake as arbiter
      await disputeCourt.connect(buyer).stakeAsArbiter({ value: ethers.parseEther("0.1") });
      const badCommit = ethers.solidityPackedKeccak256(
        ["uint16", "bytes32", "address"],
        [10000, ethers.id("x"), buyer.address],
      );
      await expect(disputeCourt.connect(buyer).commitVote(disputeId, badCommit)).to.be.revertedWithCustomError(
        disputeCourt,
        "PartyCannotArbitrate",
      );

      // 3 honest/mixed arbiters commit: 6000, 7000, and outlier 0 (with arbiter3 never revealing!)
      const s1 = ethers.id("s1");
      const s2 = ethers.id("s2");
      const s3 = ethers.id("s3");
      const c1 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [6000, s1, arbiter1.address]);
      const c2 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [7000, s2, arbiter2.address]);
      const c3 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [0, s3, arbiter3.address]);

      await disputeCourt.connect(arbiter1).commitVote(disputeId, c1);
      await disputeCourt.connect(arbiter2).commitVote(disputeId, c2);
      await disputeCourt.connect(arbiter3).commitVote(disputeId, c3);

      // Advance after commitDeadline
      await time.increase(ONE_DAY + 1);
      await disputeCourt.advanceToReveal(disputeId);

      await disputeCourt.connect(arbiter1).revealVote(disputeId, 6000, s1);
      await disputeCourt.connect(arbiter2).revealVote(disputeId, 7000, s2);
      // arbiter3 fails to reveal; wait until revealDeadline so arbiter3 gets slashed!
      await time.increase(ONE_DAY + 1);

      const stakeBefore = await disputeCourt.arbiterStake(arbiter3.address);
      const arb1StakeBefore = await disputeCourt.arbiterStake(arbiter1.address);
      const arb2StakeBefore = await disputeCourt.arbiterStake(arbiter2.address);
      await disputeCourt.finalizeDispute(disputeId);
      const stakeAfter = await disputeCourt.arbiterStake(arbiter3.address);
      const arb1StakeAfter = await disputeCourt.arbiterStake(arbiter1.address);
      const arb2StakeAfter = await disputeCourt.arbiterStake(arbiter2.address);

      expect(stakeBefore - stakeAfter).to.equal(ethers.parseEther("0.01")); // Slashed!
      expect(arb1StakeAfter - arb1StakeBefore).to.equal(ethers.parseEther("0.005")); // Rewarded from slash!
      expect(arb2StakeAfter - arb2StakeBefore).to.equal(ethers.parseEther("0.005")); // Rewarded from slash!
      expect(await disputeCourt.slashedTreasury()).to.equal(0n);
      // Median of [6000, 7000] = 6500 bps -> Buyer gets 0.65 ETH
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(ethers.parseEther("0.65"));
      expect(await sbt.hasBadge(arbiter1.address, 2)).to.be.true; // TopArbitrator SBT minted!
    });

    it("F-02: resolves expired dispute with 0 commits via resolveExpiredDispute", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).openDispute(1, "ipfs://no-arbiter");

      await time.increase(ONE_DAY + 1);
      await disputeCourt.resolveExpiredDispute(1);
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(price);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
    });

    it("sends slash penalty to slashedTreasury when 0 arbiters reveal before resolveExpiredDispute", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).openDispute(1, "ipfs://nobody-reveals");

      const salt1 = ethers.id("no-reveal-s1");
      const c1 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [5000, salt1, arbiter1.address]);
      await disputeCourt.connect(arbiter1).commitVote(1, c1);

      await time.increase(ONE_DAY + 1);
      await disputeCourt.advanceToReveal(1);
      await time.increase(ONE_DAY + 1);

      const arb1Before = await disputeCourt.arbiterStake(arbiter1.address);
      await disputeCourt.resolveExpiredDispute(1);
      const arb1After = await disputeCourt.arbiterStake(arbiter1.address);

      expect(arb1Before - arb1After).to.equal(ethers.parseEther("0.01"));
      expect(await disputeCourt.slashedTreasury()).to.equal(ethers.parseEther("0.01"));
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(price);
    });

    it("splits slash penalty evenly among 3 revealers and sends dust remainder to slashedTreasury", async () => {
      const [, , , , , , , , arbiter4] = await ethers.getSigners();
      await disputeCourt.connect(arbiter4).stakeAsArbiter({ value: ethers.parseEther("0.1") });

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).openDispute(1, "ipfs://dust-split");

      const s1 = ethers.id("dust-s1");
      const s2 = ethers.id("dust-s2");
      const s3 = ethers.id("dust-s3");
      const s4 = ethers.id("dust-s4");
      await disputeCourt
        .connect(arbiter1)
        .commitVote(1, ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [4000, s1, arbiter1.address]));
      await disputeCourt
        .connect(arbiter2)
        .commitVote(1, ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [6000, s2, arbiter2.address]));
      await disputeCourt
        .connect(arbiter3)
        .commitVote(1, ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [8000, s3, arbiter3.address]));
      await disputeCourt
        .connect(arbiter4)
        .commitVote(1, ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [0, s4, arbiter4.address]));

      await time.increase(ONE_DAY + 1);
      await disputeCourt.advanceToReveal(1);

      await disputeCourt.connect(arbiter1).revealVote(1, 4000, s1);
      await disputeCourt.connect(arbiter2).revealVote(1, 6000, s2);
      await disputeCourt.connect(arbiter3).revealVote(1, 8000, s3);
      // arbiter4 fails to reveal
      await time.increase(ONE_DAY + 1);

      const arb1Before = await disputeCourt.arbiterStake(arbiter1.address);
      const arb2Before = await disputeCourt.arbiterStake(arbiter2.address);
      const arb3Before = await disputeCourt.arbiterStake(arbiter3.address);
      const arb4Before = await disputeCourt.arbiterStake(arbiter4.address);

      await disputeCourt.finalizeDispute(1);

      const expectedShare = ethers.parseEther("0.01") / 3n; // 3333333333333333n wei
      const expectedDust = ethers.parseEther("0.01") % 3n; // 1n wei
      expect(arb4Before - (await disputeCourt.arbiterStake(arbiter4.address))).to.equal(ethers.parseEther("0.01"));
      expect((await disputeCourt.arbiterStake(arbiter1.address)) - arb1Before).to.equal(expectedShare);
      expect((await disputeCourt.arbiterStake(arbiter2.address)) - arb2Before).to.equal(expectedShare);
      expect((await disputeCourt.arbiterStake(arbiter3.address)) - arb3Before).to.equal(expectedShare);
      expect(await disputeCourt.slashedTreasury()).to.equal(expectedDust);
    });
  });

  describe("F-10: Pause Allows Exit Flows", () => {
    it("blocks new listings when paused, but still allows confirmReceipt & withdraw", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });

      await marketplace.connect(admin).pause();

      // New listing blocked
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 2);
      await expect(marketplace.connect(seller).listAssetForSale(2, price, ONE_DAY)).to.be.revertedWith(
        "Pausable: paused",
      );

      // Existing buyer can still confirmReceipt and seller can withdraw
      await marketplace.connect(buyer).confirmReceipt(1);
      await marketplace.connect(seller).withdraw();
      expect(await assetNFT.ownerOf(1)).to.equal(buyer.address);
    });
  });

  describe("Comprehensive Edge-Case & Revert Coverage (All Contracts)", () => {
    it("covers AssetPassportNFT updateDocumentHash, setUser guards, pause/unpause, and beneficialOwnerOf", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 250);
      expect(await assetNFT.beneficialOwnerOf(1)).to.equal(seller.address);

      await expect(assetNFT.connect(buyer).updateDocumentHash(1, ethers.id("bad"))).to.be.revertedWithCustomError(
        assetNFT,
        "UnauthorizedOperator",
      );
      await expect(assetNFT.connect(buyer).setUser(1, buyer.address, 9999999999n)).to.be.revertedWithCustomError(
        assetNFT,
        "UnauthorizedOperator",
      );

      await assetNFT.connect(seller).updateDocumentHash(1, ethers.id("updated-doc"));
      expect(await assetNFT.verifyDocumentHash(1, ethers.id("updated-doc"))).to.be.true;
      expect((await assetNFT.getAllAssets()).length).to.equal(1);
      const [, totalAssets] = await assetNFT.getAssetsPaginated(10, 5);
      expect(totalAssets).to.equal(1);

      await assetNFT.connect(admin).pause();
      await expect(assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0)).to.be.revertedWith(
        "Pausable: paused",
      );
      await assetNFT.connect(admin).unpause();
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 1, DOC_HASH, 0);
      expect(await assetNFT.totalAssets()).to.equal(2);
    });

    it("covers AssetAttestationRegistry verifier management, revoke, and review validation reverts", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);

      // Issue verification and test revoke permissions
      const uidTx = await registry.connect(verifier).issueVerification(1, 0, DOC_HASH, "Verified Land Deed");
      const receipt = await uidTx.wait();
      const event = receipt?.logs
        .map(log => {
          try {
            return registry.interface.parseLog(log);
          } catch {
            return null;
          }
        })
        .find(x => x && x.name === "AttestationIssued");
      const uid = event?.args.uid;

      await expect(registry.connect(buyer).revokeAttestation(uid)).to.be.revertedWithCustomError(
        registry,
        "NotAttesterOrAdmin",
      );
      await registry.connect(verifier).revokeAttestation(uid);
      expect(await registry.isAssetVerified(1)).to.be.false;

      // Deactivate verifier & test unauthorized category revert
      await registry.connect(admin).revokeVerifier(verifier.address);
      await expect(
        registry.connect(verifier).issueVerification(1, 0, DOC_HASH, "After revoke"),
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCategoryVerifier");

      // Verifier validation & review rating validation
      await expect(
        registry.connect(admin).registerVerifier(ethers.ZeroAddress, "Bad", [0]),
      ).to.be.revertedWithCustomError(registry, "InvalidVerifierAddress");
      await expect(registry.connect(admin).registerVerifier(verifier.address, "", [0])).to.be.revertedWithCustomError(
        registry,
        "EmptyOrgName",
      );
      await expect(registry.connect(verifier).issueVerification(1, 4, DOC_HASH, "No")).to.be.revertedWithCustomError(
        registry,
        "InvalidAttestationTypeForVerifier",
      );
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).confirmReceipt(1);

      await expect(marketplace.connect(buyer).submitReview(1, 0, "Invalid low rating")).to.be.revertedWithCustomError(
        registry,
        "InvalidRating",
      );
      await marketplace.connect(buyer).submitReview(1, 5, "Great experience");
      await expect(marketplace.connect(buyer).submitReview(1, 4, "Duplicate")).to.be.revertedWithCustomError(
        marketplace,
        "AlreadyReviewed",
      );
    });

    it("covers ReputationSBT ERC-5192 locked(), supportsInterface(), and MINTER_ROLE guard", async () => {
      const IERC5192_ID = "0xb45a3c0e";
      expect(await sbt.supportsInterface(IERC5192_ID)).to.be.true;

      await expect(sbt.connect(buyer).mintBadge(buyer.address, 0, SAMPLE_URI)).to.be.reverted;

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("0.1");
      await marketplace.connect(seller).listAssetForSale(1, price, ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(buyer).confirmReceipt(1);

      const badges = await sbt.getBadgesOf(buyer.address);
      expect(badges.length).to.equal(1);
      expect(await sbt.locked(badges[0].tokenId)).to.be.true;
      await expect(sbt.locked(999)).to.be.revertedWithCustomError(sbt, "BadgeDoesNotExist");
    });

    it("covers DisputeResolution staking guards, reveal mismatch, zero-address & pagination", async () => {
      await expect(disputeCourt.connect(bidder2).stakeAsArbiter({ value: 0 })).to.be.revertedWithCustomError(
        disputeCourt,
        "ZeroStake",
      );
      await disputeCourt.connect(bidder2).stakeAsArbiter({ value: ethers.parseEther("0.01") });
      expect(await disputeCourt.hasRole(await disputeCourt.ARBITER_ROLE(), bidder2.address)).to.be.false;
      await expect(disputeCourt.connect(bidder2).unstakeArbiter(0)).to.be.revertedWithCustomError(
        disputeCourt,
        "InvalidUnstakeAmount",
      );
      await expect(disputeCourt.connect(admin).setMarketplace(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        disputeCourt,
        "ZeroAddress",
      );

      // Re-setting marketplace updates role cleanly
      await disputeCourt.connect(admin).setMarketplace(await marketplace.getAddress());

      // Top up above minArbiterStake grants role, then unstake when idle revokes role
      await disputeCourt.connect(bidder2).stakeAsArbiter({ value: ethers.parseEther("0.05") });
      expect(await disputeCourt.hasRole(await disputeCourt.ARBITER_ROLE(), bidder2.address)).to.be.true;
      await disputeCourt.connect(bidder2).unstakeArbiter(ethers.parseEther("0.06"));
      expect(await disputeCourt.arbiterStake(bidder2.address)).to.equal(0n);

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1.0"), ONE_DAY);
      await marketplace.connect(buyer).fundPurchase(1, { value: ethers.parseEther("1.0") });
      await marketplace.connect(buyer).openDispute(1, "ipfs://dispute-checks");

      const salt1 = ethers.id("secret-1");
      const commit1 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [5000, salt1, arbiter1.address]);
      await disputeCourt.connect(arbiter1).commitVote(1, commit1);
      await expect(disputeCourt.connect(arbiter1).commitVote(1, commit1)).to.be.revertedWithCustomError(
        disputeCourt,
        "AlreadyCommitted",
      );
      await expect(
        disputeCourt.connect(arbiter1).unstakeArbiter(ethers.parseEther("0.05")),
      ).to.be.revertedWithCustomError(disputeCourt, "ActiveCommitsPending");

      const salt2 = ethers.id("secret-2");
      const commit2 = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [5000, salt2, arbiter2.address]);
      await disputeCourt.connect(arbiter2).commitVote(1, commit2);
      await time.increase(ONE_DAY + 1);
      await disputeCourt.advanceToReveal(1);

      await expect(
        disputeCourt.connect(arbiter1).revealVote(1, 5000, ethers.id("wrong-salt")),
      ).to.be.revertedWithCustomError(disputeCourt, "InvalidRevealHash");

      const pagedDisputes = await disputeCourt.getDisputesPaginated(0, 10);
      expect(await disputeCourt.totalDisputes()).to.equal(1);
      expect(pagedDisputes.length).to.equal(1);
    });

    it("covers AssetMarketplaceEscrow cancel, auction zero-bid finalize, validation reverts & MockUSDC limit", async () => {
      await expect(mockUSDC.connect(buyer).faucetMint(ethers.parseEther("10001"))).to.be.revertedWithCustomError(
        mockUSDC,
        "ExceedsFaucetLimit",
      );

      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 3, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);

      await expect(marketplace.connect(seller).listAssetForSale(1, 0, ONE_DAY)).to.be.revertedWithCustomError(
        marketplace,
        "InvalidPrice",
      );
      await expect(
        marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1.0"), 60),
      ).to.be.revertedWithCustomError(marketplace, "InvalidDuration");

      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1.0"), ONE_DAY);
      await expect(marketplace.connect(buyer).cancelListing(1)).to.be.revertedWithCustomError(marketplace, "NotSeller");
      await expect(
        marketplace.connect(seller).fundPurchase(1, { value: ethers.parseEther("1.0") }),
      ).to.be.revertedWithCustomError(marketplace, "SellerCannotBuyOwnAsset");
      await expect(
        marketplace.connect(buyer).fundPurchase(1, { value: ethers.parseEther("0.5") }),
      ).to.be.revertedWithCustomError(marketplace, "IncorrectPaymentAmount");

      // Seller cancels & NFT returns safely
      await marketplace.connect(seller).cancelListing(1);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);

      // Auction with 0 bids returns NFT on finalizeAuction after deadline
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForAuction(1, ethers.parseEther("1.0"), ONE_DAY);
      await expect(
        marketplace.connect(seller).placeBid(2, { value: ethers.parseEther("1.1") }),
      ).to.be.revertedWithCustomError(marketplace, "SellerCannotBuyOwnAsset");
      await expect(marketplace.finalizeAuction(2)).to.be.revertedWithCustomError(marketplace, "AuctionStillRunning");

      await time.increase(ONE_DAY + 1);
      await marketplace.finalizeAuction(2);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);

      // Nothing to withdraw checks & pagination check
      await expect(marketplace.connect(bidder2).withdraw()).to.be.revertedWithCustomError(
        marketplace,
        "NothingToWithdraw",
      );
      await expect(
        marketplace.connect(bidder2).withdrawToken(await mockUSDC.getAddress()),
      ).to.be.revertedWithCustomError(marketplace, "NothingToWithdraw");
      const pagedListings = await marketplace.getListingsPaginated(0, 10);
      expect(await marketplace.totalListings()).to.equal(2);
      expect(pagedListings.length).to.equal(2);
    });
  });
});
