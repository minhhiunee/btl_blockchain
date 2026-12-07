import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";

describe("Demo deadline regressions", function () {
  this.timeout(120000);
  it("rejects late delivery and votes, and uses the refund fallback for insufficient quorum after timeout", async function () {
    const [admin, seller, buyer, a, b] = await ethers.getSigners();
    const nft = await (await ethers.getContractFactory("AssetPassportNFT")).deploy();
    const registry = await (await ethers.getContractFactory("AssetAttestationRegistry")).deploy(await nft.getAddress());
    const sbt = await (await ethers.getContractFactory("ReputationSBT")).deploy();
    const court = await (await ethers.getContractFactory("DisputeResolution")).deploy(60, 60, 2);
    const market = await (
      await ethers.getContractFactory("AssetMarketplaceEscrow")
    ).deploy(await nft.getAddress(), await registry.getAddress(), await sbt.getAddress(), await court.getAddress());
    const ma = await market.getAddress();
    await nft.grantRole(await nft.MARKETPLACE_ROLE(), ma);
    await registry.grantRole(await registry.MARKETPLACE_ROLE(), ma);
    await sbt.grantRole(await sbt.MINTER_ROLE(), ma);
    await court.setMarketplace(ma);
    await court.connect(a).stakeAsArbiter({ value: ethers.parseEther("0.1") });
    await court.connect(b).stakeAsArbiter({ value: ethers.parseEther("0.1") });
    await nft.connect(seller).mintAsset("data:demo", 0, ethers.id("original"), 0);
    await registry.registerVerifier(admin.address, "Demo verifier", [0]);
    await nft.connect(seller).approve(ma, 1);
    await market.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 86400);
    await market.connect(buyer).fundPurchase(1, { value: ethers.parseEther("1") });
    const originalDeadline = (await market.getListing(1)).deadline;
    await time.increaseTo(originalDeadline + 1n);
    await expect(market.connect(seller).markDelivered(1)).to.be.revertedWithCustomError(
      market,
      "DeliveryDeadlinePassed",
    );
    await market.connect(buyer).openDispute(1, "demo evidence");
    const salt = ethers.id("review salt");
    const hash = ethers.solidityPackedKeccak256(["uint16", "bytes32", "address"], [6000, salt, a.address]);
    await court.connect(a).commitVote(1, hash);
    const d = await court.getDispute(1);
    await time.increaseTo(d.commitDeadline);
    await expect(court.connect(b).commitVote(1, hash)).to.be.revertedWithCustomError(court, "VotingDeadlinePassed");
    await court.advanceToReveal(1);
    const revealDeadline = (await court.getDispute(1)).revealDeadline;
    await court.connect(a).revealVote(1, 6000, salt);
    await expect(court.finalizeDispute(1)).to.be.revertedWithCustomError(court, "QuorumNotMet");
    await time.increaseTo(revealDeadline);
    await expect(court.connect(a).revealVote(1, 6000, salt)).to.be.revertedWithCustomError(
      court,
      "VotingDeadlinePassed",
    );
    await expect(court.finalizeDispute(1)).to.be.revertedWithCustomError(court, "QuorumNotMet");
    await court.resolveExpiredDispute(1);
    expect(Number((await court.getDispute(1)).status)).to.equal(2);
    expect(await market.pendingWithdrawals(buyer.address)).to.equal(ethers.parseEther("1"));
  });
  it("requires matching nonzero document hashes and invalidates ownership attestations after transfer", async () => {
    const [admin, seller, buyer] = await ethers.getSigners();
    const nft = await (await ethers.getContractFactory("AssetPassportNFT")).deploy();
    const registry = await (await ethers.getContractFactory("AssetAttestationRegistry")).deploy(await nft.getAddress());
    const hash = ethers.id("legal-v1");
    await nft.connect(seller).mintAsset("data:demo", 0, hash, 0);
    await registry.registerVerifier(admin.address, "Verifier", [0]);
    await expect(registry.issueVerification(1, 0, ethers.ZeroHash, "Empty")).to.be.revertedWithCustomError(
      registry,
      "InvalidDocumentHash",
    );
    await expect(registry.issueVerification(1, 1, ethers.id("wrong"), "Wrong")).to.be.revertedWithCustomError(
      registry,
      "InvalidDocumentHash",
    );
    await registry.issueVerification(1, 3, ethers.ZeroHash, "Maintenance only");
    expect(await registry.isAssetVerified(1)).to.equal(false);
    await registry.issueVerification(1, 0, hash, "Ownership");
    expect(await registry.isAssetVerified(1)).to.equal(true);
    await nft.connect(seller).transferFrom(seller.address, buyer.address, 1);
    expect(await registry.isAssetVerified(1)).to.equal(false);
    await registry.issueVerification(1, 1, hash, "Authenticity follows the asset");
    expect(await registry.isAssetVerified(1)).to.equal(true);
    await nft.connect(buyer).updateDocumentHash(1, ethers.id("legal-v2"));
    expect(await registry.isAssetVerified(1)).to.equal(false);
  });

  it("uses a separate VUSDC badge threshold without changing the ETH threshold", async () => {
    const [, seller, buyer] = await ethers.getSigners();
    const nft = await (await ethers.getContractFactory("AssetPassportNFT")).deploy();
    const registry = await (await ethers.getContractFactory("AssetAttestationRegistry")).deploy(await nft.getAddress());
    const sbt = await (await ethers.getContractFactory("ReputationSBT")).deploy();
    const court = await (await ethers.getContractFactory("DisputeResolution")).deploy(60, 60, 2);
    const token = await (await ethers.getContractFactory("MockUSDC")).deploy();
    const market = await (
      await ethers.getContractFactory("AssetMarketplaceEscrow")
    ).deploy(await nft.getAddress(), await registry.getAddress(), await sbt.getAddress(), await court.getAddress());
    const ma = await market.getAddress();
    await nft.grantRole(await nft.MARKETPLACE_ROLE(), ma);
    await registry.grantRole(await registry.MARKETPLACE_ROLE(), ma);
    await sbt.grantRole(await sbt.MINTER_ROLE(), ma);
    await expect(market.connect(buyer).setMinimumBadgeValue(await token.getAddress(), 1)).to.be.reverted;
    await market.setMinimumBadgeValue(await token.getAddress(), ethers.parseEther("100"));
    expect(await market.minimumBadgeValue(ethers.ZeroAddress)).to.equal(ethers.parseEther("0.05"));
    await token.connect(buyer).faucetMint(ethers.parseEther("200"));
    await token.connect(buyer).approve(ma, ethers.MaxUint256);
    await nft.connect(seller).setApprovalForAll(ma, true);
    for (const [index, price] of ["1", "100"].entries()) {
      await nft.connect(seller).mintAsset("data:demo", 0, ethers.id("doc"), 0);
      await market
        .connect(seller)
        .listAssetForSaleWithToken(index + 1, await token.getAddress(), ethers.parseEther(price), 86400);
      await market.connect(buyer).fundPurchaseWithToken(index + 1);
      await market.connect(buyer).confirmReceipt(index + 1);
      expect(await sbt.hasBadge(buyer.address, 0)).to.equal(index === 1);
    }
  });

  it("blocks openDispute after inspection window expires in Delivered and CheckoutRequested", async () => {
    const [, seller, buyer] = await ethers.getSigners();
    const nft = await (await ethers.getContractFactory("AssetPassportNFT")).deploy();
    const registry = await (await ethers.getContractFactory("AssetAttestationRegistry")).deploy(await nft.getAddress());
    const sbt = await (await ethers.getContractFactory("ReputationSBT")).deploy();
    const court = await (await ethers.getContractFactory("DisputeResolution")).deploy(60, 60, 2);
    const market = await (
      await ethers.getContractFactory("AssetMarketplaceEscrow")
    ).deploy(await nft.getAddress(), await registry.getAddress(), await sbt.getAddress(), await court.getAddress());
    const ma = await market.getAddress();
    await nft.grantRole(await nft.MARKETPLACE_ROLE(), ma);
    await registry.grantRole(await registry.MARKETPLACE_ROLE(), ma);
    await sbt.grantRole(await sbt.MINTER_ROLE(), ma);
    await court.setMarketplace(ma);

    // 1) Sale Delivered past INSPECTION_WINDOW
    await nft.connect(seller).mintAsset("data:sale", 0, ethers.id("sale-doc"), 0);
    await nft.connect(seller).approve(ma, 1);
    await market.connect(seller).listAssetForSale(1, ethers.parseEther("1"), 86400);
    await market.connect(buyer).fundPurchase(1, { value: ethers.parseEther("1") });
    await market.connect(seller).markDelivered(1);
    const saleDeadline = (await market.getListing(1)).deadline;
    await time.increaseTo(saleDeadline);
    await expect(market.connect(buyer).openDispute(1, "late-dispute")).to.be.revertedWithCustomError(
      market,
      "DisputeWindowClosed",
    );
    await market.connect(seller).confirmReceipt(1);

    // 2) Rent CheckoutRequested past RENTAL_INSPECTION_WINDOW
    await nft.connect(seller).mintAsset("data:rent", 0, ethers.id("rent-doc"), 0);
    await nft.connect(seller).approve(ma, 2);
    await market.connect(seller).listAssetForRent(2, ethers.parseEther("0.1"), ethers.parseEther("0.5"), 10);
    await market.connect(buyer).rentAsset(2, 1, { value: ethers.parseEther("0.6") });
    await time.increase(86401);
    await market.connect(buyer).requestRentalCheckout(2);
    const rentDeadline = (await market.getListing(2)).deadline;
    await time.increaseTo(rentDeadline);
    await expect(market.connect(seller).openDispute(2, "late-rent-dispute")).to.be.revertedWithCustomError(
      market,
      "DisputeWindowClosed",
    );
    await market.connect(buyer).completeRental(2);
  });
});
