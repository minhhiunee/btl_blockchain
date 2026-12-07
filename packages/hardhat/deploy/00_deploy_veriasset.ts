import { HardhatRuntimeEnvironment } from "hardhat/types";
import { DeployFunction } from "hardhat-deploy/types";

const deployVeriAsset: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  const signers = await hre.ethers.getSigners();

  // 1. Deploy AssetPassportNFT
  const assetNFTDeploy = await deploy("AssetPassportNFT", {
    from: deployer,
    args: [],
    log: true,
    autoMine: true,
  });

  // 2. Deploy AssetAttestationRegistry
  const attestationDeploy = await deploy("AssetAttestationRegistry", {
    from: deployer,
    args: [assetNFTDeploy.address],
    log: true,
    autoMine: true,
  });

  // 3. Deploy ReputationSBT
  const sbtDeploy = await deploy("ReputationSBT", {
    from: deployer,
    args: [],
    log: true,
    autoMine: true,
  });

  // 4. Deploy DisputeResolution (commitDuration=1 day, revealDuration=1 day, minQuorum=2)
  const disputeDeploy = await deploy("DisputeResolution", {
    from: deployer,
    args: [86400, 86400, 2],
    log: true,
    autoMine: true,
  });

  // 5. Deploy AssetMarketplaceEscrow
  const marketplaceDeploy = await deploy("AssetMarketplaceEscrow", {
    from: deployer,
    args: [
      assetNFTDeploy.address,
      attestationDeploy.address,
      sbtDeploy.address,
      disputeDeploy.address,
    ],
    log: true,
    autoMine: true,
  });

  // Wire up roles and relationships
  const assetNFT = await hre.ethers.getContractAt("AssetPassportNFT", assetNFTDeploy.address);
  const attestationRegistry = await hre.ethers.getContractAt(
    "AssetAttestationRegistry",
    attestationDeploy.address,
  );
  const reputationSBT = await hre.ethers.getContractAt("ReputationSBT", sbtDeploy.address);
  const disputeResolution = await hre.ethers.getContractAt("DisputeResolution", disputeDeploy.address);
  const marketplace = await hre.ethers.getContractAt("AssetMarketplaceEscrow", marketplaceDeploy.address);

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
  if ((await disputeResolution.marketplace()) !== marketplaceDeploy.address) {
    await (await disputeResolution.setMarketplace(marketplaceDeploy.address)).wait();
  }

  // Register default Verifiers & Arbiters for immediate demo usability
  const isDeployerVerifier = await attestationRegistry.isRegisteredVerifier(deployer);
  if (!isDeployerVerifier) {
    // Deployer: authorized across all categories for demo convenience
    await (
      await attestationRegistry.registerVerifier(deployer, "Hội đồng Thẩm định VeriAsset", [0, 1, 2, 3, 4, 5])
    ).wait();
  }
  if (!(await disputeResolution.hasRole(ARBITER_ROLE, deployer))) {
    await (await disputeResolution.grantRole(ARBITER_ROLE, deployer)).wait();
  }

  if (signers.length > 1) {
    const verifier1 = signers[1].address;
    if (!(await attestationRegistry.isRegisteredVerifier(verifier1))) {
      await (
        await attestationRegistry.registerVerifier(verifier1, "Văn phòng Đăng ký Đất đai & Đăng kiểm", [0, 1])
      ).wait();
    }
    if (!(await disputeResolution.hasRole(ARBITER_ROLE, verifier1))) {
      await (await disputeResolution.grantRole(ARBITER_ROLE, verifier1)).wait();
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
      await (await disputeResolution.grantRole(ARBITER_ROLE, verifier2)).wait();
    }
  }

  // Seed diverse multi-category demo assets on local networks
  const isLocal = hre.network.name === "localhost" || hre.network.name === "hardhat";
  const currentTotal = await assetNFT.totalAssets();

  if (isLocal && currentTotal === 0n) {
    const encodeMetadata = (meta: Record<string, unknown>) =>
      `data:application/json;utf8,${encodeURIComponent(JSON.stringify(meta))}`;

    const sellerSigner = signers[0];
    const nftAsSeller = assetNFT.connect(sellerSigner);
    const marketAsSeller = marketplace.connect(sellerSigner);

    await (await nftAsSeller.setApprovalForAll(marketplaceDeploy.address, true)).wait();

    // Asset 1: Real Estate (Rent via ERC-4907)
    const docHash1 = hre.ethers.sha256(hre.ethers.toUtf8Bytes("SO_HONG_C12_LUMIERE_RIVERSIDE_2026"));
    const meta1 = encodeMetadata({
      name: "Căn hộ Lumiere Riverside #12A",
      description:
        "Căn hộ 2 phòng ngủ view sông Sài Gòn, đầy đủ nội thất chuẩn khách sạn. Hỗ trợ thuê ngắn/dài hạn qua hợp đồng thông minh ERC-4907 và hoàn cọc tự động.",
      image: "/demo/realestate.svg",
      location: "TP. Thủ Đức, TP. Hồ Chí Minh",
      attributes: {
        "Diện tích": "78 m²",
        "Số phòng ngủ": "2 phòng",
        "Pháp lý": "Sổ hồng riêng",
        "Tầng": "12A - Tháp Đông",
      },
    });
    await (await nftAsSeller.mintAsset(meta1, 0, docHash1, 250)).wait();
    await (
      await attestationRegistry.issueVerification(
        1,
        0, // OwnershipVerified
        docHash1,
        "Đã đối chiếu sổ hồng điện tử và quyền sở hữu hợp pháp của chủ nhà.",
      )
    ).wait();
    await (
      await marketAsSeller.listAssetForRent(
        1,
        hre.ethers.parseEther("0.05"), // 0.05 ETH / ngày
        hre.ethers.parseEther("0.2"), // 0.2 ETH tiền cọc
        30,
      )
    ).wait();

    // Asset 2: Vehicle (Sale via Smart Escrow)
    const docHash2 = hre.ethers.sha256(hre.ethers.toUtf8Bytes("DANG_KIEM_VF8_PLUS_51K88899"));
    const meta2 = encodeMetadata({
      name: "VinFast VF 8 Plus AWD (2024)",
      description:
        "Xe điện 2 cầu bản Plus màu Xanh VinFast, pin sở hữu, lịch sử bảo dưỡng chính hãng minh bạch onchain chống tua công-tơ-mét.",
      image: "/demo/vehicle.svg",
      location: "Quận Cầu Giấy, Hà Nội",
      attributes: {
        "Số ODO": "12.400 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "51K-888.99 / RLNVF8...",
        "Tình trạng pin": "98% SOH (Mua đứt pin)",
      },
    });
    await (await nftAsSeller.mintAsset(meta2, 1, docHash2, 300)).wait();
    await (
      await attestationRegistry.issueVerification(
        2,
        2, // InspectionPassed
        docHash2,
        "Kiểm định ODO 12.400 km chuẩn xác, không thủy kích, không đâm đụng.",
      )
    ).wait();
    await (
      await attestationRegistry.issueVerification(
        2,
        3, // MaintenanceLog
        hre.ethers.ZeroHash,
        "Bảo dưỡng định kỳ mốc 10.000 km tại xưởng dịch vụ chính hãng.",
      )
    ).wait();
    await (
      await marketAsSeller.listAssetForSale(2, hre.ethers.parseEther("1.5"), 7 * 86400)
    ).wait();

    // Asset 3: Luxury Watch (English Auction)
    const docHash3 = hre.ethers.sha256(hre.ethers.toUtf8Bytes("OMEGA_SPEEDMASTER_SN_88421099"));
    const meta3 = encodeMetadata({
      name: "Omega Speedmaster Moonwatch Professional",
      description:
        "Phiên bản kính Hesalite Calibre 3861 fullbox sổ thẻ 2024. Đấu giá công khai trên chuỗi, người thắng được bảo vệ bởi ký quỹ Escrow.",
      image: "/demo/luxury.svg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "Omega",
        "Mã tham chiếu": "310.30.42.50.01.001",
        "Serial": "88421099",
        "Phụ kiện": "Fullbox, thẻ bảo hành 2024",
      },
    });
    await (await nftAsSeller.mintAsset(meta3, 3, docHash3, 500)).wait();
    await (
      await attestationRegistry.issueVerification(
        3,
        1, // AuthenticityVerified
        docHash3,
        "Giám định bộ máy Calibre 3861 và số serial trùng thẻ bảo hành chính hãng.",
      )
    ).wait();
    await (
      await marketAsSeller.listAssetForAuction(3, hre.ethers.parseEther("0.8"), 3 * 86400)
    ).wait();

    // Asset 4: Electronics (Sale Escrow - Unverified so users can test Verifier Portal)
    const docHash4 = hre.ethers.sha256(hre.ethers.toUtf8Bytes("MACBOOK_PRO_M3_MAX_C02ZN1234"));
    const meta4 = encodeMetadata({
      name: "MacBook Pro 16 M3 Max 64GB / 2TB",
      description:
        "Máy trạm cấu hình cao dành cho kỹ sư AI & Blockchain, còn AppleCare+ 2027. Đang chờ cơ quan thẩm định xác thực IMEI/Serial.",
      image: "/demo/electronics.svg",
      location: "Quận Hải Châu, Đà Nẵng",
      attributes: {
        "Serial": "C02ZN1234MD6",
        "Cấu hình": "M3 Max 16-core / 64GB RAM / 2TB SSD",
        "Bảo hành": "AppleCare+ đến 08/2027",
        "Chu kỳ sạc": "24 lần",
      },
    });
    await (await nftAsSeller.mintAsset(meta4, 2, docHash4, 200)).wait();
    await (
      await marketAsSeller.listAssetForSale(4, hre.ethers.parseEther("0.45"), 5 * 86400)
    ).wait();

    console.log("✅ Seeded 4 demo multi-category assets (Rent, Sale, Auction, Unverified)");
  }
};

export default deployVeriAsset;
deployVeriAsset.tags = ["VeriAsset"];
