<p align="center"><img src="public/brand/proof-logo-512.png" width="96" alt="PROOF"></p>

# PROOF

**Don’t trust the hype. Verify the token.**

Evidence-backed onchain token intelligence, contract security inspection, holder concentration, liquidity depth, and real-time Telegram alerts for **Robinhood Chain**.

- **Live App:** [https://zero-rdbn.onrender.com](https://zero-rdbn.onrender.com)
- **X:** [@futurelaunchxyz](https://x.com/futurelaunchxyz)

## Supported Networks

| Network | Chain ID | Official RPC | Official Explorer |
| --- | --- | --- | --- |
| Robinhood Chain Mainnet | `4663` | `https://rpc.mainnet.chain.robinhood.com` | `https://robinhoodchain.blockscout.com` |
| Robinhood Chain Testnet | `46630` | `https://rpc.testnet.chain.robinhood.com` | `https://explorer.testnet.chain.robinhood.com` |

## Capabilities

- **Token Scanner & Evidence Report:** Paste any Robinhood Chain ERC-20 address without connecting a wallet or spending gas. Reads live ERC-20 metadata, owner/admin/pause state, EIP-1967/1822/1167 proxy slots, verified Sourcify & Blockscout source/ABI, and bytecode selectors.
- **Severity-Grouped Findings:** Critical, High, Medium, Low, and Informational findings linked directly to Robinhood Chain explorer evidence. Explicitly separates confirmed onchain checks from items that could not be verified. No arbitrary single score.
- **Holder Intelligence:** Top 10 and Top 20 holder concentration excluding burn addresses, DEX LP pools, and smart-contract infrastructure wallets.
- **Liquidity & Activity:** Live DEX pools, reserves, volume, and pricing from DexScreener alongside onchain `Transfer` activity charts and large-movement flags.
- **Watchlist & Telegram Alerts:** SIWE (wagmi) or email sign-in, per-token alert thresholds, onchain event monitor with `event_id` deduplication, and secure one-time `/start <token>` Telegram bot linking.

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Database & Supabase Migration

PROOF runs out of the box with a local ephemeral JSON store when `DATABASE_URL` is unset. For durable production persistence (Supabase Postgres or Render Postgres), set `DATABASE_URL` and PROOF automatically initializes a dedicated `proof` schema (also provided in `supabase/schema.sql`).

## Telegram Bot Setup

1. Create a dedicated bot with `@BotFather`.
2. Set `PROOF_TELEGRAM_BOT_TOKEN`, `PROOF_TELEGRAM_BOT_USERNAME`, and `PROOF_TELEGRAM_WEBHOOK_SECRET` in Render.
3. Point the Telegram webhook to `https://zero-rdbn.onrender.com/api/telegram/webhook`.

---

**PROOF — Know what you’re holding.**
