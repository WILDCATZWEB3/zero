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

## Durable storage

Set `DATABASE_URL` to the shared Render Postgres instance `future-protocol-db`. PROOF creates and uses only the `proof` schema. It does not read or write `amphis`, `catz_intel`, `future_launchpad`, `public`, or `truemarket`.

That free Render Postgres instance expires on January 17, 2027. After that date, watchlists, accounts, alerts, and Telegram links stored there will stop being available unless the database is upgraded or moved, for example to Supabase.

Also set `PROOF_SESSION_SECRET`, `PROOF_CRON_SECRET`, and `PROOF_TELEGRAM_WEBHOOK_SECRET`.

## Alert monitor schedule

Render cron jobs are billed, so PROOF does not use one.

While the web service is awake, an in-process scheduler runs `/api/monitor/run` logic every 5 minutes and once shortly after startup. A caller can also `POST /api/monitor/run` with header `x-proof-cron-secret` set to `PROOF_CRON_SECRET`.

The free Render web service sleeps after inactivity. Sleeping stops the in-process timer. Monitoring does not continue in the background while the instance is asleep. The GitHub Actions workflow `.github/workflows/proof-monitor.yml` requests the live health endpoint every 10 minutes. That request wakes the service, and startup runs a monitor cycle. GitHub scheduled workflows can be delayed, so this is a wake-up, not a guaranteed exact interval. `GET /api/health` reports the scheduler state and the latest recorded monitor run.

## Telegram Bot Setup

1. Create a dedicated bot with `@BotFather`. Do not reuse another project's bot token.
2. Set `PROOF_TELEGRAM_BOT_TOKEN` on the zero Render service. `PROOF_TELEGRAM_BOT_USERNAME` is optional: if it is missing, PROOF asks Telegram for the bot username.
3. On startup, PROOF registers `https://zero-rdbn.onrender.com/api/telegram/webhook` automatically when the bot token and `PUBLIC_URL` are present.
4. To register it again, `POST /api/admin/telegram-webhook` with header `x-proof-cron-secret` set to `PROOF_CRON_SECRET`.

---

**PROOF — Know what you’re holding.**
