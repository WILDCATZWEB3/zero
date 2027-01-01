import {
  createPublicClient,
  http,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient,
  getAddress,
  zeroAddress,
} from "viem";
import { CHAINS, type ChainKey } from "./chains";

const clients: Partial<Record<ChainKey, PublicClient>> = {};

export function getClient(chainKey: ChainKey): PublicClient {
  if (!clients[chainKey]) {
    const cfg = CHAINS[chainKey];
    clients[chainKey] = createPublicClient({
      chain: cfg.viemChain,
      transport: http(cfg.rpcUrl, {
        timeout: 15_000,
        retryCount: 2,
      }),
    });
  }
  return clients[chainKey]!;
}

export const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function owner() view returns (address)",
  "function getOwner() view returns (address)",
  "function admin() view returns (address)",
  "function paused() view returns (bool)",
  "function DEFAULT_ADMIN_ROLE() view returns (bytes32)",
  "function MINTER_ROLE() view returns (bytes32)",
  "function PAUSER_ROLE() view returns (bytes32)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
]);

export const EIP1967_IMPLEMENTATION_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as Hex;
export const EIP1967_ADMIN_SLOT =
  "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103" as Hex;
export const EIP1967_BEACON_SLOT =
  "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50" as Hex;
export const EIP1822_UUPS_SLOT =
  "0xc5f16f0fcc639fa48a6947836d9850f504798523bf8c9a3a87d5876cf622bcf7" as Hex;

export const EVENT_TOPICS = {
  Transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex,
  OwnershipTransferred:
    "0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0" as Hex,
  RoleGranted:
    "0x2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d" as Hex,
  RoleRevoked:
    "0xf6391f5c32d9c69d2a47ea670b442974b53935d1edc7fd64eb21e047a839171b" as Hex,
  Paused: "0x62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258" as Hex,
  Unpaused: "0x5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa" as Hex,
  Upgraded: "0xbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b" as Hex,
};

export interface SelectorSignature {
  selector: string;
  name: string;
  category:
    | "mint"
    | "pause"
    | "blacklist"
    | "upgrade"
    | "fee"
    | "restriction"
    | "ownership"
    | "burn";
  description: string;
}

export const KNOWN_SELECTORS: SelectorSignature[] = [
  { selector: "40c10f19", name: "mint(address,uint256)", category: "mint", description: "Can mint tokens to an arbitrary address" },
  { selector: "a0712d68", name: "mint(uint256)", category: "mint", description: "Can mint additional token supply" },
  { selector: "4e6ec247", name: "mint(address,uint256) [alt]", category: "mint", description: "Token minting entry point" },
  { selector: "8456cb59", name: "pause()", category: "pause", description: "Can pause token transfers" },
  { selector: "3f4ba83a", name: "unpause()", category: "pause", description: "Can unpause token transfers" },
  { selector: "44337ea1", name: "blacklist(address)", category: "blacklist", description: "Can blacklist wallet addresses from transferring" },
  { selector: "0ecb93c0", name: "addBlackList(address)", category: "blacklist", description: "Can add addresses to a transfer blacklist" },
  { selector: "f9f92be4", name: "blacklist(address,bool)", category: "blacklist", description: "Can toggle blacklist status on addresses" },
  { selector: "8d1fdf2f", name: "freeze(address)", category: "blacklist", description: "Can freeze individual holder accounts" },
  { selector: "e5c2b0a6", name: "setBlacklist(address,bool)", category: "blacklist", description: "Can set blacklist status on addresses" },
  { selector: "3659cfe6", name: "upgradeTo(address)", category: "upgrade", description: "Can upgrade contract implementation logic" },
  { selector: "4f1ef286", name: "upgradeToAndCall(address,bytes)", category: "upgrade", description: "Can upgrade implementation and execute migration call" },
  { selector: "69fe0e2d", name: "setFee(uint256)", category: "fee", description: "Can modify transfer fee parameters" },
  { selector: "c0246668", name: "excludeFromFee(address,bool)", category: "fee", description: "Fee exclusion mechanism present (implies transfer tax logic)" },
  { selector: "ec28438a", name: "setMaxTxAmount(uint256)", category: "restriction", description: "Can change maximum transaction transfer size" },
  { selector: "a9059cbb", name: "transfer(address,uint256)", category: "ownership", description: "Standard ERC-20 transfer" },
  { selector: "f2fde38b", name: "transferOwnership(address)", category: "ownership", description: "Owner privilege can be transferred" },
  { selector: "715018a6", name: "renounceOwnership()", category: "ownership", description: "Contract supports renouncing ownership" },
  { selector: "2f2ff15d", name: "grantRole(bytes32,address)", category: "ownership", description: "Role-based access control (AccessControl)" },
  { selector: "79cc6790", name: "burnFrom(address,uint256)", category: "burn", description: "Supports allowance-based burnFrom" },
];

export function extractAddressFromSlot(slotHex: Hex | null | undefined): string | null {
  if (!slotHex || slotHex === "0x" || /^0x0+$/.test(slotHex)) return null;
  const clean = slotHex.replace(/^0x/, "").padStart(64, "0");
  const addr = "0x" + clean.slice(24);
  if (addr.toLowerCase() === zeroAddress) return null;
  try {
    return getAddress(addr);
  } catch {
    return null;
  }
}

export function detectMinimalProxyEip1167(bytecode: string): string | null {
  const hex = bytecode.toLowerCase().replace(/^0x/, "");
  const match = hex.match(/363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/);
  if (!match) return null;
  try {
    return getAddress("0x" + match[1]);
  } catch {
    return null;
  }
}

export function scanBytecodeSelectors(bytecode: string): SelectorSignature[] {
  const hex = bytecode.toLowerCase().replace(/^0x/, "");
  const found: SelectorSignature[] = [];
  for (const sig of KNOWN_SELECTORS) {
    if (sig.selector === "a9059cbb") continue;
    // PUSH4 <4-byte selector> (opcode 0x63)
    if (hex.includes("63" + sig.selector)) {
      found.push(sig);
    }
  }
  return found;
}

export async function safeReadContract<T>(
  client: PublicClient,
  address: Address,
  functionName:
    | "name"
    | "symbol"
    | "decimals"
    | "totalSupply"
    | "owner"
    | "getOwner"
    | "admin"
    | "paused"
    | "DEFAULT_ADMIN_ROLE",
  args?: readonly unknown[]
): Promise<T | null> {
  try {
    const res = await client.readContract({
      address,
      abi: ERC20_ABI,
      functionName: functionName as never,
      args: args as never,
    });
    return res as T;
  } catch {
    return null;
  }
}
