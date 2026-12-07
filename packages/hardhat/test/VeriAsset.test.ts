import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import {
  AssetPassportNFT,
  AssetAttestationRegistry,
  ReputationSBT,
  DisputeResolution,
  AssetMarketplaceEscrow,
} from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("VeriAsset Platform", function () {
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

  const DOC_HASH = ethers.sha256(ethers.toUtf8Bytes("VERIASSET_LEGAL_DOC_V1"));
  const SAMPLE_URI = "ipfs://QmVeriAssetSampleMetadata";

  beforeEach(async () => {
    [admin, seller, buyer, bidder2, verifier, arbiter1, arbiter2] = await ethers.getSigners();

    const AssetNFTFactory = await ethers.getContractFactory("AssetPassportNFT");
    assetNFT = (await AssetNFTFactory.deploy()) as AssetPassportNFT;

    const RegistryFactory = await ethers.getContractFactory("AssetAttestationRegistry");
    registry = (await RegistryFactory.deploy(await assetNFT.getAddress())) as AssetAttestationRegistry;

    const SBTFactory = await ethers.getContractFactory("ReputationSBT");
    sbt = (await SBTFactory.deploy()) as ReputationSBT;

    const DisputeFactory = await ethers.getContractFactory("DisputeResolution");
    disputeCourt = (await DisputeFactory.deploy(3600, 3600, 2)) as DisputeResolution;

    const MarketplaceFactory = await ethers.getContractFactory("AssetMarketplaceEscrow");
    marketplace = (await MarketplaceFactory.deploy(
      await assetNFT.getAddress(),
      await registry.getAddress(),
      await sbt.getAddress(),
      await disputeCourt.getAddress(),
    )) as AssetMarketplaceEscrow;

    const MARKETPLACE_ROLE = await assetNFT.MARKETPLACE_ROLE();
    const MINTER_ROLE = await sbt.MINTER_ROLE();
    const ARBITER_ROLE = await disputeCourt.ARBITER_ROLE();

    await assetNFT.grantRole(MARKETPLACE_ROLE, await marketplace.getAddress());
    await registry.grantRole(MARKETPLACE_ROLE, await marketplace.getAddress());
    await sbt.grantRole(MINTER_ROLE, await marketplace.getAddress());
    await disputeCourt.setMarketplace(await marketplace.getAddress());

    // Verifier authorized only for RealEstate (0) and Vehicle (1)
    await registry.registerVerifier(verifier.address, "National Registry", [0, 1]);
    await disputeCourt.grantRole(ARBITER_ROLE, arbiter1.address);
    await disputeCourt.grantRole(ARBITER_ROLE, arbiter2.address);
  });

  describe("AssetPassportNFT (ERC-721 + ERC-4907 + ERC-2981 + Proof of Existence)", () => {
    it("mints multi-category NFT, stores royalty and verifies document SHA-256 hash", async () => {
      await expect(assetNFT.connect(seller).mintAsset(SAMPLE_URI, 1, DOC_HASH, 500))
        .to.emit(assetNFT, "AssetMinted")
        .withArgs(1n, seller.address, 1, DOC_HASH, SAMPLE_URI);

      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
      expect(await assetNFT.verifyDocumentHash(1, DOC_HASH)).to.be.true;
      expect(await assetNFT.verifyDocumentHash(1, ethers.ZeroHash)).to.be.false;

      const [receiver, royaltyAmount] = await assetNFT.royaltyInfo(1, ethers.parseEther("2"));
      expect(receiver).to.equal(seller.address);
      expect(royaltyAmount).to.equal(ethers.parseEther("0.1")); // 5%
    });

    it("rejects royalty above 10% and empty URI", async () => {
      await expect(assetNFT.connect(seller).mintAsset("", 0, DOC_HASH, 100)).to.be.revertedWithCustomError(
        assetNFT,
        "EmptyTokenURI",
      );
      await expect(assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 1001)).to.be.revertedWithCustomError(
        assetNFT,
        "RoyaltyTooHigh",
      );
    });

    it("handles ERC-4907 user assignment and automatic expiration", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      const now = await time.latest();
      const expires = now + 3600;

      await assetNFT.connect(seller).setUser(1, buyer.address, expires);
      expect(await assetNFT.userOf(1)).to.equal(buyer.address);
      expect(await assetNFT.userExpires(1)).to.equal(expires);

      await time.increaseTo(expires + 1);
      expect(await assetNFT.userOf(1)).to.equal(ethers.ZeroAddress);
    });
  });

  describe("AssetAttestationRegistry", () => {
    it("allows category-authorized verifier to issue and revoke attestation, blocks unauthorized category", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 1, DOC_HASH, 0); // Vehicle (1)
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 3, DOC_HASH, 0); // Luxury (3)

      const tx = await registry.connect(verifier).issueVerification(1, 2, DOC_HASH, "ODO verified");
      await tx.wait();
      expect(await registry.isAssetVerified(1)).to.be.true;

      await expect(
        registry.connect(verifier).issueVerification(2, 1, DOC_HASH, "Should fail"),
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCategoryVerifier");

      const atts = await registry.getAssetAttestations(1);
      expect(atts.length).to.equal(1);
      await registry.connect(verifier).revokeAttestation(atts[0].uid);
      expect(await registry.isAssetVerified(1)).to.be.false;
    });
  });

  describe("ReputationSBT (ERC-5192)", () => {
    it("locks soulbound tokens and reverts on transfer", async () => {
      const MINTER_ROLE = await sbt.MINTER_ROLE();
      await sbt.grantRole(MINTER_ROLE, admin.address);

      await expect(sbt.mintBadge(seller.address, 1, "ipfs://badge"))
        .to.emit(sbt, "Locked")
        .withArgs(1n);

      expect(await sbt.locked(1)).to.be.true;

      await expect(sbt.connect(seller).transferFrom(seller.address, buyer.address, 1)).to.be.revertedWithCustomError(
        sbt,
        "SoulboundNonTransferable",
      );
    });
  });

  describe("Sale Escrow + Royalties + SBT + Verified Review", () => {
    it("completes full sale escrow lifecycle atomically with pull-payment & SBT", async () => {
      // Original creator (admin) mints with 5% royalty and transfers to seller
      await assetNFT.connect(admin).mintAsset(SAMPLE_URI, 1, DOC_HASH, 500);
      await assetNFT.connect(admin).transferFrom(admin.address, seller.address, 1);

      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("2.0");
      await marketplace.connect(seller).listAssetForSale(1, price, 86400);

      // Fund escrow
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      expect(await assetNFT.ownerOf(1)).to.equal(await marketplace.getAddress());

      // Seller marks delivered, buyer confirms receipt
      await marketplace.connect(seller).markDelivered(1);
      await marketplace.connect(buyer).confirmReceipt(1);

      expect(await assetNFT.ownerOf(1)).to.equal(buyer.address);

      // 5% royalty (0.1 ETH) to admin, 1.9 ETH to seller via pull-payment
      expect(await marketplace.pendingWithdrawals(admin.address)).to.equal(ethers.parseEther("0.1"));
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("1.9"));

      const sellerBalBefore = await ethers.provider.getBalance(seller.address);
      const withdrawTx = await marketplace.connect(seller).withdraw();
      const receipt = await withdrawTx.wait();
      const gasUsed = receipt!.gasUsed * receipt!.gasPrice;
      const sellerBalAfter = await ethers.provider.getBalance(seller.address);
      expect(sellerBalAfter - sellerBalBefore + gasUsed).to.equal(ethers.parseEther("1.9"));

      // SBTs auto-minted for both seller and buyer
      expect((await sbt.getBadgesOf(seller.address)).length).to.equal(1);
      expect((await sbt.getBadgesOf(buyer.address)).length).to.equal(1);

      // Verified post-escrow review
      await marketplace.connect(buyer).submitReview(1, 5, "Xe dung mo ta, giao nhanh");
      const rep = await registry.getUserReputation(seller.address);
      expect(rep.completedDeals).to.equal(1n);
      expect(rep.totalReviews).to.equal(1n);
      expect(rep.totalScore).to.equal(5n);

      await expect(marketplace.connect(buyer).submitReview(1, 4, "Duplicate")).to.be.revertedWithCustomError(
        marketplace,
        "AlreadyReviewed",
      );
    });

    it("allows seller to claim payment after delivery deadline", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1");
      await marketplace.connect(seller).listAssetForSale(1, price, 3600);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });
      await marketplace.connect(seller).markDelivered(1);

      await expect(marketplace.connect(seller).confirmReceipt(1)).to.be.revertedWithCustomError(
        marketplace,
        "DeadlineNotReached",
      );

      await time.increase(3601);
      await marketplace.connect(seller).confirmReceipt(1);
      expect(await assetNFT.ownerOf(1)).to.equal(buyer.address);
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(price);
    });
  });

  describe("Rental Mode (ERC-4907 + Deposit Escrow)", () => {
    it("grants ERC-4907 user rights, expires automatically, and refunds security deposit", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);

      const pricePerDay = ethers.parseEther("0.1");
      const deposit = ethers.parseEther("0.5");
      await marketplace.connect(seller).listAssetForRent(1, pricePerDay, deposit, 10);

      const totalPaid = pricePerDay * 3n + deposit; // 0.8 ETH
      await marketplace.connect(buyer).rentAsset(1, 3, { value: totalPaid });

      expect(await assetNFT.userOf(1)).to.equal(buyer.address);

      await time.increase(3 * 86400 + 1);
      expect(await assetNFT.userOf(1)).to.equal(ethers.ZeroAddress);

      await marketplace.connect(seller).completeRental(1);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("0.3"));
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(deposit);
    });
  });

  describe("English Auction", () => {
    it("tracks bids, refunds outbid user via pull-payment, and finalizes into escrow", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 3, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);

      await marketplace.connect(seller).listAssetForAuction(1, ethers.parseEther("0.5"), 3600);
      await marketplace.connect(buyer).placeBid(1, { value: ethers.parseEther("0.6") });
      await marketplace.connect(bidder2).placeBid(1, { value: ethers.parseEther("1.0") });

      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(ethers.parseEther("0.6"));

      await time.increase(3601);
      await marketplace.finalizeAuction(1);

      const listing = await marketplace.getListing(1);
      expect(listing.status).to.equal(1n); // Funded escrow
      expect(listing.buyer).to.equal(bidder2.address);

      await marketplace.connect(bidder2).confirmReceipt(1);
      expect(await assetNFT.ownerOf(1)).to.equal(bidder2.address);
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("1.0"));
    });
  });

  describe("Commit-Reveal Dispute Resolution", () => {
    it("executes blinded commit-reveal arbitration and splits escrowed funds proportionally", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 2, DOC_HASH, 0);
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      const price = ethers.parseEther("1.0");
      await marketplace.connect(seller).listAssetForSale(1, price, 86400);
      await marketplace.connect(buyer).fundPurchase(1, { value: price });

      await marketplace.connect(buyer).openDispute(1, "ipfs://evidence");
      const listing = await marketplace.getListing(1);
      const disputeId = listing.disputeId;

      const salt1 = ethers.id("secret-salt-1");
      const salt2 = ethers.id("secret-salt-2");
      const share1 = 8000; // 80% buyer
      const share2 = 6000; // 60% buyer -> avg 70% buyer (7000 bps)

      const commit1 = ethers.solidityPackedKeccak256(
        ["uint16", "bytes32", "address"],
        [share1, salt1, arbiter1.address],
      );
      const commit2 = ethers.solidityPackedKeccak256(
        ["uint16", "bytes32", "address"],
        [share2, salt2, arbiter2.address],
      );

      await disputeCourt.connect(arbiter1).commitVote(disputeId, commit1);
      await disputeCourt.connect(arbiter2).commitVote(disputeId, commit2);
      await disputeCourt.advanceToReveal(disputeId);

      // Invalid salt must revert
      await expect(
        disputeCourt.connect(arbiter1).revealVote(disputeId, share1, ethers.id("wrong")),
      ).to.be.revertedWithCustomError(disputeCourt, "InvalidRevealHash");

      await disputeCourt.connect(arbiter1).revealVote(disputeId, share1, salt1);
      await disputeCourt.connect(arbiter2).revealVote(disputeId, share2, salt2);
      await disputeCourt.finalizeDispute(disputeId);

      // Avg buyerShareBps = 7000 (>= 5000 -> Refunded, NFT returns to seller)
      expect(await marketplace.pendingWithdrawals(buyer.address)).to.equal(ethers.parseEther("0.7"));
      expect(await marketplace.pendingWithdrawals(seller.address)).to.equal(ethers.parseEther("0.3"));
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);
    });
  });

  describe("Pause & Access Control & View Helpers", () => {
    it("allows admin to pause/unpause, update doc hash, cancel listing, and query view helpers", async () => {
      await assetNFT.connect(seller).mintAsset(SAMPLE_URI, 0, DOC_HASH, 0);
      const newHash = ethers.sha256(ethers.toUtf8Bytes("UPDATED_DOC"));
      await assetNFT.connect(seller).updateDocumentHash(1, newHash);
      expect(await assetNFT.verifyDocumentHash(1, newHash)).to.be.true;
      expect(await assetNFT.totalAssets()).to.equal(1n);
      expect((await assetNFT.getAllAssets()).length).to.equal(1);
      expect((await assetNFT.getAssetsByOwner(seller.address)).length).to.equal(1);

      expect((await registry.getAllVerifiers()).length).to.equal(1);
      await registry.connect(admin).revokeVerifier(verifier.address);
      expect(await registry.isRegisteredVerifier(verifier.address)).to.be.false;

      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 3600);
      expect(await marketplace.totalListings()).to.equal(1n);
      expect((await marketplace.getAllListings()).length).to.equal(1);

      await marketplace.connect(seller).cancelListing(1);
      expect(await assetNFT.ownerOf(1)).to.equal(seller.address);

      await expect(marketplace.connect(seller).withdraw()).to.be.revertedWithCustomError(
        marketplace,
        "NothingToWithdraw",
      );

      await marketplace.connect(admin).pause();
      await assetNFT.connect(seller).approve(await marketplace.getAddress(), 1);
      await expect(marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 3600)).to.be.revertedWith(
        "Pausable: paused",
      );

      await marketplace.connect(admin).unpause();
      await marketplace.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 3600);
      expect(await assetNFT.ownerOf(1)).to.equal(await marketplace.getAddress());
    });
  });
});
