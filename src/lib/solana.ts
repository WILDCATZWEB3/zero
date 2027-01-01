import crypto from "node:crypto";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import { CHAINS, type ChainKey } from "./chains";
import { cached } from "./cache";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const METAPLEX_METADATA_PROGRAM_ID = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
export const PUMP_FUN_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const BPF_LOADER_UPGRADEABLE_PROGRAM_ID = "BPFLoaderUpgradeab1e11111111111111111111111";
export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

export const KNOWN_SOLANA_ACCOUNTS: Record<
  string,
  { category: "burn" | "lp" | "cex" | "infrastructure" | "bonding_curve"; label: string }
> = {
  "11111111111111111111111111111111": { category: "burn", label: "System / Null Burn" },
  "1nc1nerator11111111111111111111111111111111": { category: "burn", label: "Sol Incinerator Burn" },
  "deaddeaddeaddeaddeaddeaddeaddeaddeaddeaddead": { category: "burn", label: "Burn Address" },
  // Major CEX wallets
  "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM": { category: "cex", label: "Binance Hot Wallet" },
  "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9": { category: "cex", label: "Binance Wallet" },
  "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S": { category: "cex", label: "Binance Wallet" },
  "H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS": { category: "cex", label: "Coinbase Hot Wallet" },
  "GJRs4FwHtemZ5ZE9x3FNvJ8TMwitKTh21yxdRPqn7npE": { category: "cex", label: "Coinbase Cold Wallet" },
  "2AQdpHJ2JpcEgPiATUXjQxA8QmafFegfQwSLWSprPicm": { category: "cex", label: "Coinbase Wallet" },
  "5VCwKtCXgCJ6kit5FybXjvriW3xELsFDhYrPSqtJNmcD": { category: "cex", label: "OKX Wallet" },
  "AC5RDfQFmDS1deWZos921JfqscXdByf8BKHs5ACWjtW2": { category: "cex", label: "Bybit Wallet" },
  "FWznbcNXWQuHTawe9RxvQ2LdCENssh12dsznf4RiouN5": { category: "cex", label: "Kraken Wallet" },
  "u6PJ8DtQuPFnfmwHbGFULQ4u4EgjDiyYKjVEsynXq2w": { category: "cex", label: "Gate.io Wallet" },
  "ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ": { category: "cex", label: "MEXC Wallet" },
  // Major DEX / AMM / Launchpad authorities
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1": { category: "lp", label: "Raydium Authority V4" },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { category: "lp", label: "Raydium AMM Program" },
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": { category: "lp", label: "Raydium CLMM" },
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C": { category: "lp", label: "Raydium CPMM" },
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": { category: "lp", label: "Orca Whirlpool" },
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": { category: "lp", label: "Meteora DLMM" },
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB": { category: "lp", label: "Meteora Pools" },
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": { category: "bonding_curve", label: "Pump.fun Program" },
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA": { category: "lp", label: "PumpSwap AMM" },
  "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4": { category: "infrastructure", label: "Jupiter Aggregator" },
};

export function isValidSolanaAddress(input: string | null | undefined): boolean {
  const trimmed = (input || "").trim();
  if (!trimmed || trimmed.length < 32 || trimmed.length > 44) return false;
  if (trimmed.startsWith("0x")) return false;
  try {
    const decoded = bs58.decode(trimmed);
    return decoded.length === 32;
  } catch {
    return false;
  }
}

export function normalizeSolanaAddress(input: string): string {
  const trimmed = input.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error("Invalid Solana base58 address");
  }
  return new PublicKey(trimmed).toBase58();
}

export async function deriveMetaplexMetadataPda(mintAddress: string): Promise<string> {
  const mintPk = new PublicKey(mintAddress);
  const metaProgram = new PublicKey(METAPLEX_METADATA_PROGRAM_ID);
  const [pda] = await PublicKey.findProgramAddress(
    [Buffer.from("metadata"), metaProgram.toBytes(), mintPk.toBytes()],
    metaProgram
  );
  return pda.toBase58();
}

export async function derivePumpFunBondingCurvePda(mintAddress: string): Promise<string> {
  const mintPk = new PublicKey(mintAddress);
  const pumpProgram = new PublicKey(PUMP_FUN_PROGRAM_ID);
  const [pda] = await PublicKey.findProgramAddress(
    [Buffer.from("bonding-curve"), mintPk.toBytes()],
    pumpProgram
  );
  return pda.toBase58();
}

export interface ParsedMetaplexMetadata {
  updateAuthority: string;
  mint: string;
  name: string;
  symbol: string;
  uri: string;
  isMutable: boolean;
}

export function parseMetaplexMetadataAccount(data: Buffer): ParsedMetaplexMetadata | null {
  try {
    if (data.length < 1 + 32 + 32 + 12) return null;
    let offset = 1; // key byte (4 = MetadataV1)
    const updateAuthority = bs58.encode(data.subarray(offset, offset + 32));
    offset += 32;
    const mint = bs58.encode(data.subarray(offset, offset + 32));
    offset += 32;

    const readBorshString = (): string => {
      if (offset + 4 > data.length) throw new Error("EOF");
      const len = data.readUInt32LE(offset);
      offset += 4;
      if (len > 1024 || offset + len > data.length) throw new Error("Invalid string len");
      const str = data.subarray(offset, offset + len).toString("utf8").replace(/\0/g, "").trim();
      offset += len;
      return str;
    };

    const name = readBorshString();
    const symbol = readBorshString();
    const uri = readBorshString();

    if (offset + 2 > data.length) return { updateAuthority, mint, name, symbol, uri, isMutable: true };
    offset += 2; // sellerFeeBasisPoints u16

    // Option<Vec<Creator>>
    if (offset >= data.length) return { updateAuthority, mint, name, symbol, uri, isMutable: true };
    const hasCreators = data[offset++];
    if (hasCreators === 1) {
      if (offset + 4 > data.length) return { updateAuthority, mint, name, symbol, uri, isMutable: true };
      const count = data.readUInt32LE(offset);
      offset += 4;
      offset += count * (32 + 1 + 1); // address(32) + verified(1) + share(1)
    }

    if (offset + 2 > data.length) return { updateAuthority, mint, name, symbol, uri, isMutable: true };
    offset += 1; // primarySaleHappened
    const isMutable = data[offset] === 1;

    return { updateAuthority, mint, name, symbol, uri, isMutable };
  } catch {
    return null;
  }
}

export interface ParsedBondingCurve {
  virtualTokenReserves: bigint;
  virtualSolReserves: bigint;
  realTokenReserves: bigint;
  realSolReserves: bigint;
  tokenTotalSupply: bigint;
  complete: boolean;
}

export function parsePumpFunBondingCurve(data: Buffer): ParsedBondingCurve | null {
  try {
    // Anchor 8-byte discriminator + 5 * u64 (40 bytes) + bool (1 byte) = 49 bytes min
    if (data.length < 49) return null;
    const virtualTokenReserves = data.readBigUInt64LE(8);
    const virtualSolReserves = data.readBigUInt64LE(16);
    const realTokenReserves = data.readBigUInt64LE(24);
    const realSolReserves = data.readBigUInt64LE(32);
    const tokenTotalSupply = data.readBigUInt64LE(40);
    const complete = data[48] === 1;
    return {
      virtualTokenReserves,
      virtualSolReserves,
      realTokenReserves,
      realSolReserves,
      tokenTotalSupply,
      complete,
    };
  } catch {
    return null;
  }
}

export interface SolanaRpcResult<T> {
  result: T | null;
  error: string | null;
  rateLimited: boolean;
}

export async function solanaRpcCall<T>(
  chainKey: ChainKey,
  method: string,
  params: unknown[],
  timeoutMs = 10_000
): Promise<SolanaRpcResult<T>> {
  const chain = CHAINS[chainKey];
  const endpoints = [chain.rpcUrl, ...chain.fallbackRpcUrls].filter(Boolean);
  let lastError = "RPC request failed";
  let rateLimited = false;

  for (let idx = 0; idx < endpoints.length; idx++) {
    const url = endpoints[idx];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(timeoutMs),
          cache: "no-store",
        });

        if (res.status === 429) {
          rateLimited = true;
          lastError = "RPC rate limited (429)";
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          break;
        }

        const json = (await res.json().catch(() => null)) as {
          result?: T;
          error?: { code?: number; message?: string };
        } | null;

        if (!json) {
          lastError = `RPC HTTP ${res.status}`;
          break;
        }

        if (json.error) {
          const msg = json.error.message || "RPC error";
          lastError = msg;
          if (/too many requests|rate limit|429|blocked|personal token/i.test(msg)) {
            rateLimited = true;
            break;
          }
          return { result: null, error: msg, rateLimited: false };
        }

        return { result: (json.result ?? null) as T | null, error: null, rateLimited: false };
      } catch (e) {
        lastError = e instanceof Error ? e.message : "RPC network error";
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
      }
    }
  }

  return { result: null, error: lastError, rateLimited };
}

export async function inspectUpgradeableProgram(
  chainKey: ChainKey,
  programId: string
): Promise<{ upgradeable: boolean | null; upgradeAuthority: string | null }> {
  return cached(`sol:prog:${chainKey}:${programId}`, 10 * 60_000, async () => {
    const progRes = await solanaRpcCall<{
      value: {
        owner?: string;
        executable?: boolean;
        data?: { parsed?: { type?: string; info?: { programData?: string } } };
      } | null;
    }>(chainKey, "getAccountInfo", [programId, { encoding: "jsonParsed" }]);

    const val = progRes.result?.value;
    if (!val || !val.executable) return { upgradeable: null, upgradeAuthority: null };
    if (val.owner !== BPF_LOADER_UPGRADEABLE_PROGRAM_ID) {
      // Non-upgradeable BPF loader (BPFLoader2 or NativeLoader)
      return { upgradeable: false, upgradeAuthority: null };
    }
    const programDataAddr = val.data?.parsed?.info?.programData;
    if (!programDataAddr) return { upgradeable: null, upgradeAuthority: null };

    const pdRes = await solanaRpcCall<{
      value: {
        data?: { parsed?: { type?: string; info?: { authority?: string | null } } };
      } | null;
    }>(chainKey, "getAccountInfo", [programDataAddr, { encoding: "jsonParsed" }]);

    const authority = pdRes.result?.value?.data?.parsed?.info?.authority ?? null;
    if (pdRes.error) return { upgradeable: null, upgradeAuthority: null };
    return {
      upgradeable: Boolean(authority),
      upgradeAuthority: authority,
    };
  });
}

// SPKI DER prefix for 32-byte Ed25519 public key (RFC 8410)
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function verifySolanaSignature(
  address: string,
  message: string,
  signatureBase58: string
): boolean {
  try {
    const pubkeyBytes = Buffer.from(bs58.decode(address));
    const sigBytes = Buffer.from(bs58.decode(signatureBase58));
    if (pubkeyBytes.length !== 32 || sigBytes.length !== 64) return false;
    const keyObj = crypto.createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, pubkeyBytes]),
      format: "der",
      type: "spki",
    });
    return crypto.verify(null, Buffer.from(message, "utf8"), keyObj, sigBytes);
  } catch {
    return false;
  }
}
