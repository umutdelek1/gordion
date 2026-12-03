import { createPublicClient, http } from "viem";
import { avalancheFuji } from "viem/chains";

export * from "./format";

export const chain = avalancheFuji;
export const RPC_URL = process.env.NEXT_PUBLIC_FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc";

export const publicClient = createPublicClient({ chain, transport: http(RPC_URL, { batch: true }) });
