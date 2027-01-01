<p align="center"><img src="public/brand/zero-logo-512.png" width="96" alt="zero"></p>

# zero

**Don’t trust the hype. Verify the token.**

Evidence-backed onchain token intelligence, mint and freeze authority inspection, Token-2022 extension checks, holder concentration, liquidity depth, and real-time Telegram alerts for **Solana**.

- **Live App:** [https://zero-rdbn.onrender.com](https://zero-rdbn.onrender.com)

## Supported Networks

| Network | RPC | Explorer |
| --- | --- | --- |
| Solana Mainnet | `SOLANA_RPC_URL` (default `https://api.mainnet-beta.solana.com`) | [Solscan](https://solscan.io) |
| Solana Devnet | `SOLANA_DEVNET_RPC_URL` (default `https://api.devnet.solana.com`) | [Solscan Devnet](https://solscan.io/?cluster=devnet) |

## Capabilities

- **Token Scanner & Evidence Report:** Paste any Solana SPL or Token-2022 mint address without connecting a wallet or spending SOL. Validates base58 32-byte public keys, rejects non-mint accounts, and inspects mint/freeze authorities, Metaplex and Token-2022 metadata mutability, Token-2022 extensions, program upgradeability, Pump.fun bonding curve PDAs, and LP burn/lock status.
- **Severity-Grouped Findings:** Critical, High, Medium, Low, and Informational findings linked directly to Solscan evidence. Separates confirmed onchain checks from items that could not be verified. No arbitrary single score.
- **Holder Intelligence:** Top 10 and Top 20 holder concentration via Solana RPC `getTokenLargestAccounts` + owner resolution (with RugCheck indexed fallback when public RPC rate-limits), excluding LP vaults, bonding curves, burn addresses, and known CEX/program accounts.
- **Liquidity & Activity:** Per-token aggregated DEX pools, reserves, volume, and pricing from DexScreener and Jupiter, alongside recent Solana RPC transfers and swaps.
- **Watchlist & Telegram Alerts:** Solana wallet (Phantom/Solflare) or email sign-in, per-token alert thresholds, onchain event monitor with `event_id` deduplication, and secure one-time `/start <token>` Telegram bot linking.

## Environment Variables

- `SOLANA_RPC_URL` — optional dedicated Solana mainnet RPC (defaults to public `https://api.mainnet-beta.solana.com`).
- `DATABASE_URL` — Postgres connection string for durable watchlists, accounts, alerts, and Telegram links.
- `PROOF_SESSION_SECRET` (or `ZERO_SESSION_SECRET`) — HMAC signing secret for user sessions.
- `PROOF_CRON_SECRET` (or `ZERO_CRON_SECRET`) — secret for `/api/monitor/run` and `/api/admin/telegram-webhook`.
- `PROOF_TELEGRAM_WEBHOOK_SECRET` (or `ZERO_TELEGRAM_WEBHOOK_SECRET`) — secret header for `/api/telegram/webhook`.
- `ZERO_TELEGRAM_BOT_TOKEN` (or `PROOF_TELEGRAM_BOT_TOKEN`) — dedicated BotFather token.
- `ZERO_TELEGRAM_BOT_USERNAME` (or `PROOF_TELEGRAM_BOT_USERNAME`) — optional bot username (auto-resolved via `getMe` if omitted).

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```

---

**zero — Know what you’re holding.**
