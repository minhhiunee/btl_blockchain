import { HardhatRuntimeEnvironment } from "hardhat/types";
import { DeployFunction } from "hardhat-deploy/types";
import { SEED_ASSETS } from "../data/seedAssets";

const deployVeriAsset: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  const signers = await hre.ethers.getSigners();

  // 1. Deploy MockUSDC (VUSDC stablecoin)
  const usdcDeploy = await deploy("MockUSDC", {
    from: deployer,
    args: [],
    log: true,
    autoMine: true,
  });

  // 2. Deploy AssetPassportNFT
  const assetNFTDeploy = await deploy("AssetPassportNFT", {
    from: deployer,
    args: [],
    log: true,
    autoMine: true,
  });

  // 3. Deploy AssetAttestationRegistry
  const attestationDeploy = await deploy("AssetAttestationRegistry", {
    from: deployer,
    args: [assetNFTDeploy.address],
    log: true,
    autoMine: true,
  });

  // 4. Deploy ReputationSBT
  const sbtDeploy = await deploy("ReputationSBT", {
    from: deployer,
    args: [],
    log: true,
    autoMine: true,
  });

  // 5. Deploy DisputeResolution (commitDuration=1 day, revealDuration=1 day, minQuorum=2)
  const disputeDeploy = await deploy("DisputeResolution", {
    from: deployer,
    args: [86400, 86400, 2],
    log: true,
    autoMine: true,
  });

  // 6. Deploy AssetMarketplaceEscrow
  const marketplaceDeploy = await deploy("AssetMarketplaceEscrow", {
    from: deployer,
    args: [assetNFTDeploy.address, attestationDeploy.address, sbtDeploy.address, disputeDeploy.address],
    log: true,
    autoMine: true,
  });

  const mockUSDC = await hre.ethers.getContractAt("MockUSDC", usdcDeploy.address);
  const assetNFT = await hre.ethers.getContractAt("AssetPassportNFT", assetNFTDeploy.address);
  const attestationRegistry = await hre.ethers.getContractAt("AssetAttestationRegistry", attestationDeploy.address);
  const reputationSBT = await hre.ethers.getContractAt("ReputationSBT", sbtDeploy.address);
  const disputeResolution = await hre.ethers.getContractAt("DisputeResolution", disputeDeploy.address);
  const marketplace = await hre.ethers.getContractAt("AssetMarketplaceEscrow", marketplaceDeploy.address);

  // MockUSDC uses 18 decimals; no price oracle is needed for the demo.
  await (await marketplace.setMinimumBadgeValue(usdcDeploy.address, hre.ethers.parseEther("100"))).wait();

  const MARKETPLACE_ROLE = await assetNFT.MARKETPLACE_ROLE();
  const MINTER_ROLE = await reputationSBT.MINTER_ROLE();
  const ARBITER_ROLE = await disputeResolution.ARBITER_ROLE();

  if (!(await assetNFT.hasRole(MARKETPLACE_ROLE, marketplaceDeploy.address))) {
    await (await assetNFT.grantRole(MARKETPLACE_ROLE, marketplaceDeploy.address)).wait();
  }
  if (!(await attestationRegistry.hasRole(MARKETPLACE_ROLE, marketplaceDeploy.address))) {
    await (await attestationRegistry.grantRole(MARKETPLACE_ROLE, marketplaceDeploy.address)).wait();
  }
  if (!(await reputationSBT.hasRole(MINTER_ROLE, marketplaceDeploy.address))) {
    await (await reputationSBT.grantRole(MINTER_ROLE, marketplaceDeploy.address)).wait();
  }
  if (!(await reputationSBT.hasRole(MINTER_ROLE, disputeDeploy.address))) {
    await (await reputationSBT.grantRole(MINTER_ROLE, disputeDeploy.address)).wait();
  }
  if ((await disputeResolution.marketplace()) !== marketplaceDeploy.address) {
    await (await disputeResolution.setMarketplace(marketplaceDeploy.address)).wait();
  }
  if ((await disputeResolution.reputationSBT()) !== sbtDeploy.address) {
    await (await disputeResolution.setReputationSBT(sbtDeploy.address)).wait();
  }

  // Register Verifiers & Stake Arbiters
  if (!(await attestationRegistry.isRegisteredVerifier(deployer))) {
    await (
      await attestationRegistry.registerVerifier(deployer, "Hội đồng Thẩm định VeriAsset", [0, 1, 2, 3, 4, 5])
    ).wait();
  }
  if (!(await disputeResolution.hasRole(ARBITER_ROLE, deployer))) {
    await (await disputeResolution.stakeForArbiter(deployer, { value: hre.ethers.parseEther("0.1") })).wait();
  }

  if (signers.length > 1) {
    const verifier1 = signers[1].address;
    if (!(await attestationRegistry.isRegisteredVerifier(verifier1))) {
      await (
        await attestationRegistry.registerVerifier(verifier1, "Văn phòng Đăng ký Đất đai & Đăng kiểm", [0, 1])
      ).wait();
    }
    if (!(await disputeResolution.hasRole(ARBITER_ROLE, verifier1))) {
      await (await disputeResolution.stakeForArbiter(verifier1, { value: hre.ethers.parseEther("0.1") })).wait();
    }
  }

  if (signers.length > 2) {
    const verifier2 = signers[2].address;
    if (!(await attestationRegistry.isRegisteredVerifier(verifier2))) {
      await (
        await attestationRegistry.registerVerifier(verifier2, "Trung tâm Giám định Chính hãng & Điện tử", [2, 3])
      ).wait();
    }
    if (!(await disputeResolution.hasRole(ARBITER_ROLE, verifier2))) {
      await (await disputeResolution.stakeForArbiter(verifier2, { value: hre.ethers.parseEther("0.1") })).wait();
    }
  }

  // Seed diverse multi-category demo assets & VUSDC balances on local networks
  const isLocal = hre.network.name === "localhost" || hre.network.name === "hardhat";
  const currentTotal = await assetNFT.totalAssets();

  if (isLocal && currentTotal === 0n) {
    for (let i = 1; i < Math.min(signers.length, 5); i++) {
      await (await mockUSDC.connect(signers[i]).faucetMint(hre.ethers.parseEther("5000"))).wait();
    }

    const encodeMetadata = (meta: Record<string, unknown>) =>
      `data:application/json;utf8,${encodeURIComponent(JSON.stringify(meta))}`;

    const sellerSigner = signers[0];
    const nftAsSeller = assetNFT.connect(sellerSigner);
    const marketAsSeller = marketplace.connect(sellerSigner);

    await (await nftAsSeller.setApprovalForAll(marketplaceDeploy.address, true)).wait();

    for (const asset of SEED_ASSETS) {
      const docHash = hre.ethers.sha256(hre.ethers.toUtf8Bytes(asset.docSecret));
      const metaUri = encodeMetadata(asset.metadata);

      await (await nftAsSeller.mintAsset(metaUri, asset.category, docHash, asset.royaltyBps)).wait();

      for (const att of asset.attestations) {
        const idx = att.verifierIndex ?? 0;
        const attSigner = idx < signers.length ? signers[idx] : signers[0];
        const hashArg = att.useZeroHash ? hre.ethers.ZeroHash : docHash;
        await (
          await attestationRegistry.connect(attSigner).issueVerification(asset.id, att.attType, hashArg, att.summary)
        ).wait();
      }

      const l = asset.listing;
      if (l.kind === "sale-eth") {
        await (
          await marketAsSeller.listAssetForSale(asset.id, hre.ethers.parseEther(l.priceEth), l.durationDays * 86400)
        ).wait();
      } else if (l.kind === "sale-vusdc") {
        await (
          await marketAsSeller.listAssetForSaleWithToken(
            asset.id,
            usdcDeploy.address,
            hre.ethers.parseEther(l.priceVusdc),
            l.durationDays * 86400,
          )
        ).wait();
      } else if (l.kind === "rent") {
        await (
          await marketAsSeller.listAssetForRent(
            asset.id,
            hre.ethers.parseEther(l.dailyPriceEth),
            hre.ethers.parseEther(l.depositEth),
            l.maxRentDays,
          )
        ).wait();
      } else if (l.kind === "auction") {
        await (
          await marketAsSeller.listAssetForAuction(
            asset.id,
            hre.ethers.parseEther(l.startPriceEth),
            l.durationDays * 86400,
          )
        ).wait();
      }
    }

    console.log(
      `✅ Seeded MockUSDC + ${SEED_ASSETS.length} diverse multi-category assets (Rent, ETH Sale, Auction, VUSDC Sale)`,
    );
  }
};

export default deployVeriAsset;
deployVeriAsset.tags = ["VeriAsset"];
