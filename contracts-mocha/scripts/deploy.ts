import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import hre, { artifacts, network } from "hardhat";
import { parseEther } from "viem";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const connection = await network.create();
  const { viem } = connection;
  const publicClient = await viem.getPublicClient();
  const [admin, scanner, payout] = await viem.getWalletClients();

  const pass = await viem.deployContract("EventPass", [
    "DevCon Saigon Pass",
    "DCSP",
    100n,
    3n,
    parseEther("0.05"),
    admin.account.address,
    payout.account.address,
  ]);

  const scannerRole = await pass.read.SCANNER_ROLE();
  const grantHash = await pass.write.grantRole([scannerRole, scanner.account.address]);
  await publicClient.waitForTransactionReceipt({ hash: grantHash });

  const chainId = Number(await publicClient.getChainId());
  const artifact = await (artifacts ?? hre.artifacts).readArtifact("EventPass");

  const outDir = path.resolve(__dirname, "../../frontend/src");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "config.json");

  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        chainId,
        contractAddress: pass.address,
        admin: admin.account.address,
        scanner: scanner.account.address,
        payoutWallet: payout.account.address,
        abi: artifact.abi,
      },
      null,
      2
    )
  );

  console.log(`EventPass deployed to ${pass.address} on chainId ${chainId}`);
  console.log(`Synced config -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});