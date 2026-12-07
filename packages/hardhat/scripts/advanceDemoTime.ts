import { network } from "hardhat";

async function main() {
  if (network.name !== "localhost" && network.name !== "hardhat") {
    throw new Error("Time travel is available only on local Hardhat networks");
  }
  const seconds = Number(process.env.DEMO_SECONDS || 86401);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error("Invalid DEMO_SECONDS");
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine");
  console.log(`Advanced local blockchain by ${seconds} seconds`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
