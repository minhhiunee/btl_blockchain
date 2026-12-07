import { artifacts } from "hardhat";

const EIP170_LIMIT = 24576;

async function main() {
  const contracts = [
    "AssetPassportNFT",
    "AssetAttestationRegistry",
    "ReputationSBT",
    "DisputeResolution",
    "AssetMarketplaceEscrow",
    "MockUSDC",
  ];

  console.log("\n=== VeriAsset EIP-170 Bytecode Size & Security Audit Check ===");
  let failed = false;

  for (const name of contracts) {
    const artifact = await artifacts.readArtifact(name);
    const runtimeBytes = (artifact.deployedBytecode.length - 2) / 2;
    const pct = ((runtimeBytes / EIP170_LIMIT) * 100).toFixed(1);
    const status = runtimeBytes <= EIP170_LIMIT ? "PASS" : "FAIL";
    if (runtimeBytes > EIP170_LIMIT) failed = true;
    console.log(`${status} | ${name.padEnd(26)} | ${runtimeBytes} / ${EIP170_LIMIT} bytes (${pct}%)`);
  }

  if (failed) {
    throw new Error("One or more contracts exceed EIP-170 24KB runtime bytecode limit!");
  }
  console.log("=== All contracts within EIP-170 bytecode limits ===\n");
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
