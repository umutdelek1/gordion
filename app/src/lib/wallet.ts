// The visitor's own wallet (Core, MetaMask or any EIP-1193 wallet) as Arasta's operations key on the live page.
// Arasta's admin key stays in the browser (it signs the join message and owns the firm's place in the cluster); the
// wallet is the key that mints Arasta's test cash, accepts the invoices Arasta owes, deposits its cash in each round,
// and receives its payouts. Every one of those is a Fuji transaction the visitor approves in the wallet.
import type { Hex } from "viem";

type Addr = `0x${string}`;

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
}

const FUJI_HEX = "0xa869"; // 43113

export function injected(): Eip1193 | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { ethereum?: Eip1193 & { providers?: Eip1193[] }; avalanche?: Eip1193 };
  // Core injects window.avalanche; most wallets (Core too, when it is the default) inject window.ethereum.
  return w.ethereum ?? w.avalanche;
}

export class WalletError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

function wrap(e: unknown): WalletError {
  const err = e as { code?: number; message?: string };
  if (err?.code === 4001) return new WalletError("rejected in the wallet", 4001);
  return new WalletError((err?.message ?? String(e)).split("\n")[0]!, err?.code);
}

export async function ensureFuji(p: Eip1193) {
  const id = (await p.request({ method: "eth_chainId" })) as string;
  if (id?.toLowerCase() === FUJI_HEX) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: FUJI_HEX }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw wrap(e);
    try {
      await p.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: FUJI_HEX,
            chainName: "Avalanche Fuji C-Chain",
            nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 },
            rpcUrls: ["https://api.avax-test.network/ext/bc/C/rpc"],
            blockExplorerUrls: ["https://testnet.snowtrace.io"],
          },
        ],
      });
    } catch (e2) {
      throw wrap(e2);
    }
  }
}

/** Asks the wallet for an account and puts it on Fuji. */
export async function connectWallet(): Promise<Addr> {
  const p = injected();
  if (!p) throw new WalletError("no wallet in this browser");
  let accounts: string[];
  try {
    accounts = (await p.request({ method: "eth_requestAccounts" })) as string[];
  } catch (e) {
    throw wrap(e);
  }
  if (!accounts?.[0]) throw new WalletError("the wallet shared no account");
  await ensureFuji(p);
  return accounts[0] as Addr;
}

/** The wallet's current account, if it is connected to this site already (no prompt). */
export async function currentAccount(): Promise<Addr | undefined> {
  const p = injected();
  if (!p) return undefined;
  try {
    const a = (await p.request({ method: "eth_accounts" })) as string[];
    return (a?.[0] as Addr | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

// What the page shows while the wallet waits for the visitor: the label of the transaction to approve.
type Listener = (label: string | null) => void;
const listeners = new Set<Listener>();
export function onWalletPrompt(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const prompt = (label: string | null) => listeners.forEach((f) => f(label));

const hex = (v: bigint) => `0x${v.toString(16)}`;

/** Sends one transaction through the wallet, with the page's gas and fee caps, and returns its hash. */
export async function walletSend(
  label: string,
  from: Addr,
  tx: { to?: Addr; data: Hex; value?: bigint; gas: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint },
): Promise<Hex> {
  const p = injected();
  if (!p) throw new WalletError("no wallet in this browser");
  await ensureFuji(p);
  const accounts = (await p.request({ method: "eth_accounts" })) as string[];
  if (!accounts?.some((a) => a.toLowerCase() === from.toLowerCase())) {
    throw new WalletError(`switch the wallet to ${from.slice(0, 6)}…${from.slice(-4)}, the account that plays Arasta`);
  }
  prompt(label);
  try {
    return (await p.request({
      method: "eth_sendTransaction",
      params: [
        {
          from,
          ...(tx.to ? { to: tx.to } : {}),
          data: tx.data,
          value: hex(tx.value ?? 0n),
          gas: hex(tx.gas),
          maxFeePerGas: hex(tx.maxFeePerGas),
          maxPriorityFeePerGas: hex(tx.maxPriorityFeePerGas),
        },
      ],
    })) as Hex;
  } catch (e) {
    throw wrap(e);
  } finally {
    prompt(null);
  }
}

/** Asks the wallet to sign a 32-byte message the EIP-191 way (personal_sign), as the join message needs. */
export async function walletSignRaw(label: string, from: Addr, hash: Hex): Promise<Hex> {
  const p = injected();
  if (!p) throw new WalletError("no wallet in this browser");
  prompt(label);
  try {
    return (await p.request({ method: "personal_sign", params: [hash, from] })) as Hex;
  } catch (e) {
    throw wrap(e);
  } finally {
    prompt(null);
  }
}
