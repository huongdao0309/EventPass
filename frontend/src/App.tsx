import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  formatEther,
  http,
  type Abi,
  type Address,
} from "viem";
import { hardhat } from "viem/chains";
import config from "./config.json";

type EventPassConfig = {
  chainId: number;
  contractAddress: Address;
  admin: Address;
  scanner: Address;
  payoutWallet: Address;
  abi: Abi;
};

const cfg = config as EventPassConfig;

type PassStats = {
  name: string;
  symbol: string;
  maxSupply: bigint;
  maxPerWallet: bigint;
  totalMinted: bigint;
  ticketPriceWei: bigint;
  totalRevenue: bigint;
  contractBalanceWei: bigint;
  salesActive: boolean;
  userMinted: bigint;
};

export function App() {
  const [account, setAccount] = useState<Address | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [stats, setStats] = useState<PassStats | null>(null);
  const [tokenIdInput, setTokenIdInput] = useState("1");
  const [status, setStatus] = useState<string>("Ready");
  const [busy, setBusy] = useState(false);
  const [passInfo, setPassInfo] = useState<string | null>(null);

  const publicClient = useMemo(
    () =>
      createPublicClient({
        chain: { ...hardhat, id: cfg.chainId },
        transport: http("http://127.0.0.1:8545"),
      }),
    []
  );

  const isWrongChain = account !== null && walletChainId !== null && walletChainId !== cfg.chainId;

  const refreshStats = useCallback(async () => {
    const [
      name,
      symbol,
      maxSupply,
      maxPerWallet,
      totalMinted,
      ticketPriceWei,
      totalRevenue,
      salesActive,
      contractBalanceWei,
    ] = await Promise.all([
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "name" }) as Promise<string>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "symbol" }) as Promise<string>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "maxSupply" }) as Promise<bigint>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "maxPerWallet" }) as Promise<bigint>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "totalMinted" }) as Promise<bigint>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "ticketPriceWei" }) as Promise<bigint>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "totalRevenue" }) as Promise<bigint>,
      publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "salesActive" }) as Promise<boolean>,
      publicClient.getBalance({ address: cfg.contractAddress }),
    ]);

    let userMinted = 0n;
    if (account) {
      userMinted = (await publicClient.readContract({
        address: cfg.contractAddress,
        abi: cfg.abi,
        functionName: "mintedByWallet",
        args: [account],
      })) as bigint;
    }

    setStats({
      name,
      symbol,
      maxSupply,
      maxPerWallet,
      totalMinted,
      ticketPriceWei,
      totalRevenue,
      contractBalanceWei,
      salesActive,
      userMinted,
    });
  }, [account, publicClient]);

  useEffect(() => {
    void refreshStats();
  }, [refreshStats]);

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth?.on) return;

    const handleAccounts = (accounts: unknown) => {
      const list = Array.isArray(accounts) ? (accounts as Address[]) : [];
      setAccount(list[0] ?? null);
    };
    const handleChain = (hexChainId: unknown) => {
      if (typeof hexChainId === "string") {
        setWalletChainId(Number.parseInt(hexChainId, 16));
      }
    };

    eth.on("accountsChanged", handleAccounts);
    eth.on("chainChanged", handleChain);
    return () => {
      eth.removeListener?.("accountsChanged", handleAccounts);
      eth.removeListener?.("chainChanged", handleChain);
    };
  }, []);

  async function ensureChain31337() {
    const eth = window.ethereum;
    if (!eth) throw new Error("MetaMask / injected wallet not found");
    const hexId = `0x${cfg.chainId.toString(16)}`;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: hexId,
              chainName: "Hardhat Local",
              rpcUrls: ["http://127.0.0.1:8545"],
              nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
            },
          ],
        });
      } else {
        throw err;
      }
    }
    setWalletChainId(cfg.chainId);
  }

  async function connectWallet() {
    try {
      setBusy(true);
      const eth = window.ethereum;
      if (!eth) throw new Error("No injected wallet detected");
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
      const chainHex = (await eth.request({ method: "eth_chainId" })) as string;
      setAccount(accounts[0] ?? null);
      setWalletChainId(Number.parseInt(chainHex, 16));
      await ensureChain31337();
      setStatus("Connected to Hardhat Local (31337)");
    } catch (err) {
      setStatus(`Connect failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function writePass(functionName: "mintTicket" | "checkIn" | "withdrawRevenue", args: unknown[] = [], value?: bigint) {
    try {
      setBusy(true);
      if (!account) throw new Error("Connect wallet first");
      await ensureChain31337();

      const walletClient = createWalletClient({
        account,
        chain: { ...hardhat, id: cfg.chainId },
        transport: custom(window.ethereum!),
      });

      const hash = await walletClient.writeContract({
        address: cfg.contractAddress,
        abi: cfg.abi,
        functionName,
        args,
        value,
        ...(functionName === "checkIn" ? { gas: 300_000n } : {}),
      });

      setStatus(`Submitted ${functionName}: ${hash.slice(0, 12)}...`);
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus(`${functionName} confirmed`);
      await refreshStats();
    } catch (err) {
      setStatus(`Error: ${(err as { shortMessage?: string; message?: string }).shortMessage ?? (err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

    async function lookupPass() {
    try {
      if (parsedTokenId <= 0n) return;
      const [owner, used] = await Promise.all([
        publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "ownerOf", args: [parsedTokenId] }) as Promise<Address>,
        publicClient.readContract({ address: cfg.contractAddress, abi: cfg.abi, functionName: "checkedIn", args: [parsedTokenId] }) as Promise<boolean>,
      ]);
      setPassInfo("Owner: " + owner + " | Checked In: " + (used ? "Yes" : "No"));
    } catch (err) {
      setPassInfo("Lookup failed: " + ((err as { shortMessage?: string; message?: string }).shortMessage ?? (err as Error).message));
    }
  }
  const parsedTokenId = BigInt(tokenIdInput.trim() || "0");

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", fontFamily: "system-ui, sans-serif", padding: "0 1rem" }}>
      <h1>EventPass Ticketing</h1>
      <p style={{ color: "#555" }}>
        Contract: <code>{cfg.contractAddress}</code> | Target Chain: <span className="pill">{cfg.chainId}</span>
      </p>

      <section className="card" style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
        <button onClick={connectWallet} disabled={busy}>
          {account ? `Connected: ${account.slice(0, 6)}...${account.slice(-4)}` : "Connect Wallet"}
        </button>
        {isWrongChain && (
          <button onClick={() => void ensureChain31337()} disabled={busy}>
            Switch to Chain {cfg.chainId}
          </button>
        )}
        <button onClick={() => void refreshStats()} disabled={busy}>
          Refresh
        </button>
      </section>

      {isWrongChain && (
        <div style={{ padding: "0.75rem", background: "#fff3cd", border: "1px solid #ffe69c", marginBottom: "1rem" }}>
          Wrong network detected (wallet is on {walletChainId}). Switch to Hardhat Local ({cfg.chainId}).
        </div>
      )}

      {stats && (
        <section className="card" style={{ border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem" }}>
          <strong>{stats.name} ({stats.symbol})</strong>
          <ul className="stats-list">
            <li>Sales Active: {stats.salesActive ? "Yes" : "No"}</li>
            <li>Minted: {stats.totalMinted.toString()} / {stats.maxSupply.toString()}</li>
            <li>Price: {formatEther(stats.ticketPriceWei)} ETH</li>
            <li>Your Minted: {stats.userMinted.toString()} / {stats.maxPerWallet.toString()}</li>
            <li>Total Revenue: {formatEther(stats.totalRevenue)} ETH</li>
            <li>Contract Balance: {formatEther(stats.contractBalanceWei)} ETH</li>
          </ul>
          <button
            disabled={!account || busy || isWrongChain || !stats.salesActive}
            onClick={() => void writePass("mintTicket", [], stats.ticketPriceWei)}
          >
            Mint Pass ({formatEther(stats.ticketPriceWei)} ETH)
          </button>
        </section>
      )}

      <section className="card" style={{ border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem" }}>
        <h3>Scanner Check-In</h3>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <input
            type="number"
            min="1"
            value={tokenIdInput}
            onChange={(e) => setTokenIdInput(e.target.value)}
            placeholder="Token ID"
          />
          <button
            disabled={!account || busy || isWrongChain || parsedTokenId <= 0n}
            onClick={() => void writePass("checkIn", [parsedTokenId])}
          >
            Check In Pass</button>
          <button type="button" disabled={parsedTokenId <= 0n} onClick={() => void lookupPass()}>Lookup</button>
        </div>
        {passInfo && <p style={{ marginTop: "0.5rem" }}>{passInfo}</p>}
      </section>
      <section className="card" style={{ border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem" }}>
        <h3>Admin Payout</h3>
        <button
          disabled={busy || isWrongChain || !stats || stats.contractBalanceWei === 0n}
          onClick={() => void writePass("withdrawRevenue")}
        >
          Withdraw Revenue to Payout Wallet
        </button>
      </section>

      <p><strong>Status:</strong> {status}</p>
    </main>
  );
}

export default App;

