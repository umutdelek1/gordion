import { createPublicClient, http } from "viem";
import { avalancheFuji } from "viem/chains";
import deployment from "../../../contracts/deployments/43113.json";

export const chain = avalancheFuji;
export const RPC_URL = process.env.NEXT_PUBLIC_FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc";
export const EXPLORER = "https://testnet.snowtrace.io";

export const ADDRESSES = {
  gordion: deployment.Gordion as `0x${string}`,
  pimVault: deployment.PimVault as `0x${string}`,
  token: deployment.GordionTestToken as `0x${string}`,
};

export const publicClient = createPublicClient({ chain, transport: http(RPC_URL, { batch: true }) });

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (address: string) => `${EXPLORER}/address/${address}`;

/** Token units per euro (6 decimals). */
export const EUR = 1_000_000n;

export function formatEur(units: bigint, locale: "tr" | "en" = "tr"): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / EUR;
  const cents = (abs % EUR) / 10_000n;
  const fmt = new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-GB");
  const body = cents === 0n ? fmt.format(Number(whole)) : `${fmt.format(Number(whole))}${locale === "tr" ? "," : "."}${cents.toString().padStart(2, "0")}`;
  return `${negative ? "−" : ""}€${body}`;
}
