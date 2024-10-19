import { network } from "hardhat";
import { isAddress } from "viem";

async function main() {
  const scanner = process.env.SCANNER_ADDRESS;
  if (!scanner || !isAddress(scanner)) {
    throw new Error(`Invalid SCANNER_ADDRESS: "${scanner}"`);
  }

  const { viem } = await network.connect();
  const [adminClient] = await viem.getWalletClients();
  const pass = await viem.getContractAt(
    "EventPass",
    "0x5fbdb2315678afecb367f032d93f642f64180aa3"
  );

  const role = await pass.read.SCANNER_ROLE();
  const hasRole = await pass.read.hasRole([role, scanner]);
  if (!hasRole) {
    const hash = await pass.write.grantRole([role, scanner], {
      account: adminClient.account,
    });
    const publicClient = await viem.getPublicClient();
    await publicClient.waitForTransactionReceipt({ hash });
  }

  console.log("hasRole:", await pass.read.hasRole([role, scanner]));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
