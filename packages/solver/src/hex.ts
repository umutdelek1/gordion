// Ids as the contract sees them: members are 20-byte addresses, invoices are bytes32, both as 0x-hex.
// Wallet libraries return checksummed (mixed-case) addresses; the solver works on lowercase only, so the same
// account can never appear twice under two spellings.

export type Hex = `0x${string}`;

const WHOLE_BYTES = /^0x(?:[0-9a-f]{2})+$/;

/** Lowercase form of a 0x-hex id; throws if it is not whole bytes of hex. */
export function toHex(value: string): Hex {
  const lower = value.toLowerCase();
  if (!WHOLE_BYTES.test(lower)) throw new Error(`expected 0x-prefixed hex bytes, got "${value}"`);
  return lower as Hex;
}

/**
 * Orders two ids by their bytes. Equal-length lowercase hex compares the same way as the bytes it encodes, which is
 * also how the contract compares bytes32 invoice ids (as uint256) when it checks that legs are strictly ascending.
 */
export function byBytes(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.length !== y.length) return x.length - y.length;
  return x < y ? -1 : x > y ? 1 : 0;
}
