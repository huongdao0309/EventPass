import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { parseEther } from "viem";

describe("EventPass", async function () {
  const connection = await network.create();
  const { viem } = connection;

  async function deployFixture() {
    const publicClient = await viem.getPublicClient();
    const [admin, scanner, payout, buyer1, buyer2] = await viem.getWalletClients();

    const pass = await viem.deployContract("EventPass", [
      "DevCon Saigon Pass",
      "DCSP",
      5n,
      2n,
      parseEther("0.05"),
      admin.account.address,
      payout.account.address,
    ]);

    const scannerRole = await pass.read.SCANNER_ROLE();
    const grantHash = await pass.write.grantRole([scannerRole, scanner.account.address]);
    await publicClient.waitForTransactionReceipt({ hash: grantHash });

    return { pass, publicClient, admin, scanner, payout, buyer1, buyer2, scannerRole };
  }

  it("mints a pass, enforces per-wallet limit, and rejects wrong payment", async function () {
    const { pass, publicClient, buyer1 } = await deployFixture();

    await assert.rejects(
      pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.01") }),
      /IncorrectPayment/
    );

    const h1 = await pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.05") });
    await publicClient.waitForTransactionReceipt({ hash: h1 });

    const h2 = await pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.05") });
    await publicClient.waitForTransactionReceipt({ hash: h2 });

    assert.equal(await pass.read.mintedByWallet([buyer1.account.address]), 2n);
    assert.equal((await pass.read.ownerOf([1n])).toLowerCase(), buyer1.account.address.toLowerCase());

    await assert.rejects(
      pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.05") }),
      /WalletLimitReached/
    );
  });

  it("checks in a pass with SCANNER_ROLE and blocks double check-in or non-scanners", async function () {
    const { pass, publicClient, scanner, buyer1, buyer2 } = await deployFixture();

    const mintHash = await pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.05") });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });

    await assert.rejects(
      pass.write.checkIn([1n], { account: buyer2.account }),
      /AccessControlUnauthorizedAccount/
    );

    const checkInHash = await pass.write.checkIn([1n], { account: scanner.account });
    await publicClient.waitForTransactionReceipt({ hash: checkInHash });
    assert.equal(await pass.read.checkedIn([1n]), true);

    await assert.rejects(
      pass.write.checkIn([1n], { account: scanner.account }),
      /AlreadyCheckedIn/
    );
  });

  it("enforces max supply and withdraws revenue to payoutWallet", async function () {
    const { pass, publicClient, admin, payout, buyer1, buyer2 } = await deployFixture();
    const wallets = [buyer1, buyer2, admin];

    // Total maxSupply = 5, maxPerWallet = 2 -> mint 2 + 2 + 1 = 5
    for (const w of wallets) {
      const count = w.account.address === admin.account.address ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const hash = await pass.write.mintTicket({ account: w.account, value: parseEther("0.05") });
        await publicClient.waitForTransactionReceipt({ hash });
      }
    }

    assert.equal(await pass.read.totalMinted(), 5n);
    await assert.rejects(
      pass.write.mintTicket({ account: payout.account, value: parseEther("0.05") }),
      /SoldOut/
    );

    const payoutBefore = await publicClient.getBalance({ address: payout.account.address });
    const withdrawHash = await pass.write.withdrawRevenue({ account: admin.account });
    await publicClient.waitForTransactionReceipt({ hash: withdrawHash });
    const payoutAfter = await publicClient.getBalance({ address: payout.account.address });

    assert.equal(payoutAfter - payoutBefore, parseEther("0.25"));
    assert.equal(await publicClient.getBalance({ address: pass.address }), 0n);
  });

  it("supports admin setters and rejects unauthorized callers", async function () {
    const { pass, publicClient, admin, buyer1, buyer2 } = await deployFixture();

    await assert.rejects(
      pass.write.setSalesActive([false], { account: buyer1.account }),
      /AccessControlUnauthorizedAccount/
    );
    await assert.rejects(
      pass.write.setTicketPrice([parseEther("0.1")], { account: buyer1.account }),
      /AccessControlUnauthorizedAccount/
    );
    await assert.rejects(
      pass.write.setPayoutWallet([buyer2.account.address], { account: buyer1.account }),
      /AccessControlUnauthorizedAccount/
    );

    const pauseHash = await pass.write.setSalesActive([false], { account: admin.account });
    await publicClient.waitForTransactionReceipt({ hash: pauseHash });
    assert.equal(await pass.read.salesActive(), false);

    await assert.rejects(
      pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.05") }),
      /SalesClosed/
    );

    const priceHash = await pass.write.setTicketPrice([parseEther("0.08")], { account: admin.account });
    await publicClient.waitForTransactionReceipt({ hash: priceHash });
    assert.equal(await pass.read.ticketPriceWei(), parseEther("0.08"));

    const payoutHash = await pass.write.setPayoutWallet([buyer2.account.address], { account: admin.account });
    await publicClient.waitForTransactionReceipt({ hash: payoutHash });
    assert.equal((await pass.read.payoutWallet()).toLowerCase(), buyer2.account.address.toLowerCase());

    await assert.rejects(
      pass.write.setPayoutWallet(["0x0000000000000000000000000000000000000000"], { account: admin.account }),
      /ZeroAddress/
    );

    const resumeHash = await pass.write.setSalesActive([true], { account: admin.account });
    await publicClient.waitForTransactionReceipt({ hash: resumeHash });

    const mintHash = await pass.write.mintTicket({ account: buyer1.account, value: parseEther("0.08") });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });
    assert.equal(await pass.read.totalRevenue(), parseEther("0.08"));
  });
});