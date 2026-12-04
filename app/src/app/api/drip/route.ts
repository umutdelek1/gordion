// Gas for the live page: sends a little test AVAX to the key a visitor's browser just made, so the visitor can run a
// cluster of their own on Fuji without a wallet. Only ever on Fuji (chain id 43113): the route checks the chain
// before it signs anything. The key comes from the RELAYER_KEY environment variable, which holds a Fuji-only key with
// test AVAX and nothing else; without it the route says it is off and the page offers the public faucet instead.
import { NextResponse } from "next/server";
import { createPublicClient, formatEther, http, isAddress, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FUJI = 43113;
const RPC = process.env.FUJI_RPC_URL ?? process.env.NEXT_PUBLIC_FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc";
const AMOUNT = parseEther(process.env.DRIP_AVAX ?? "0.006");
/** A key that already holds this much gets nothing more. */
const ENOUGH = AMOUNT / 2n;
/** The relayer keeps this much back, so a drained relayer fails loudly instead of sending dust. */
const RESERVE = parseEther("0.01");

// Best-effort limits, per server instance: a few drips per IP per hour, three per address, a ceiling per hour overall.
const PER_IP = 5;
const PER_HOUR = 120;
const HOUR = 3_600_000;
const byIp = new Map<string, number[]>();
const PER_ADDRESS = 3;
const served = new Map<string, number>();
let recent: number[] = [];

function key(): Hex | undefined {
  const k = process.env.RELAYER_KEY?.trim();
  if (!k) return undefined;
  return (k.startsWith("0x") ? k : `0x${k}`) as Hex;
}

const client = createPublicClient({ chain: avalancheFuji, transport: http(RPC) });

export async function GET() {
  return NextResponse.json({ enabled: Boolean(key()), amount: formatEther(AMOUNT) });
}

export async function POST(req: Request) {
  const pk = key();
  if (!pk) return NextResponse.json({ error: "off" }, { status: 503 });

  let address: string | undefined;
  try {
    address = ((await req.json()) as { address?: string }).address;
  } catch {
    // fall through
  }
  if (!address || !isAddress(address)) return NextResponse.json({ error: "bad-address" }, { status: 400 });
  const who = address.toLowerCase();

  const now = Date.now();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
  const mine = (byIp.get(ip) ?? []).filter((t) => now - t < HOUR);
  recent = recent.filter((t) => now - t < HOUR);
  if ((served.get(who) ?? 0) >= PER_ADDRESS) return NextResponse.json({ error: "already" }, { status: 429 });
  if (mine.length >= PER_IP || recent.length >= PER_HOUR) return NextResponse.json({ error: "busy" }, { status: 429 });

  try {
    if ((await client.getChainId()) !== FUJI) return NextResponse.json({ error: "wrong-chain" }, { status: 500 });
    if ((await client.getBalance({ address: address as Hex })) >= ENOUGH) return NextResponse.json({ ok: true, skipped: true });

    const relayer = privateKeyToAccount(pk);
    const [balance, nonce, block] = await Promise.all([
      client.getBalance({ address: relayer.address }),
      client.getTransactionCount({ address: relayer.address, blockTag: "pending" }),
      client.getBlock(),
    ]);
    if (balance < AMOUNT + RESERVE) return NextResponse.json({ error: "empty" }, { status: 503 });
    const base = block.baseFeePerGas ?? 25_000_000_000n;
    const tip = 1_000n;
    const maxFee = base * 3n + tip > 1_000_000_000n ? base * 3n + tip : 1_000_000_000n;
    const raw = await relayer.signTransaction({
      chainId: FUJI,
      type: "eip1559",
      nonce,
      to: address as Hex,
      value: AMOUNT,
      gas: 21_000n,
      maxFeePerGas: maxFee,
      maxPriorityFeePerGas: tip,
    });
    const hash = await client.sendRawTransaction({ serializedTransaction: raw });
    served.set(who, (served.get(who) ?? 0) + 1);
    mine.push(now);
    byIp.set(ip, mine);
    recent.push(now);
    return NextResponse.json({ ok: true, hash, amount: formatEther(AMOUNT) });
  } catch (e) {
    return NextResponse.json({ error: "rpc", message: (e instanceof Error ? e.message : String(e)).split("\n")[0] }, { status: 502 });
  }
}
