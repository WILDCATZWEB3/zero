<p align="center"><img src="public/zero_logo_light.png" width="160" alt="zero"></p>

# zero: real traction check for Solana tokens

Paste a Solana token mint and zero tells you how much of its volume looks like real trading. Every flag comes with the transaction hashes behind it, linked to Solscan.

**Live app: [https://zero-rdbn.onrender.com](https://zero-rdbn.onrender.com)** (Render free tier; it sleeps when idle, so the first load can take about a minute.)

Built for **Long Tail**, the CoinGecko API x Superteam hackathon on Solana, in the Analytics, Data & Media track.

![result](docs/screenshots/result-vine.png)

## The problem

On Solana, volume is the signal that everyone reads: trending lists, screeners, bots, traders and AI agents. It is also cheap to fake.

- Bitquery reports that, **by its own tests, 58% of the DEX trading in the Solana pools it indexes between Aug 24 and Sep 22, 2026 was not real trading** ($117.7B of $201.4B). That figure is Bitquery's own measurement, not ours. Source: [Bitquery, *Solana Volume Bots*](https://bitquery.io/investigations/solana-volume-bots).
- Honest small projects can't prove their traction, while padded tokens reach trending lists.

zero gives anyone a free, explainable second opinion. It does not just give a score; it shows the receipts.

## What it does

1. **Real Volume score**: reported volume compared with estimated real volume, plus a % organic figure. zero reads the pool's latest trades and flags:
   - a buy and a sell inside **one transaction**
   - the same wallet buying and selling in **the same block**
   - **quick round trips**: the same wallet reverses a similar size within 5 minutes
   - **churn wallets**: many two-sided trades that net to roughly zero (only the net change counts as real)
   - **repeated identical tiny trades** from very few wallets (padding the transaction count)
   - **volume concentration**: the top 5 wallets' share of volume (shown for context, not subtracted)

   Each trade is counted once, even if several patterns hit it.
2. **Who's winning**: the top 50 traders by realized PnL from CoinGecko. It shows the share of profit taken by the #1 trader and the top 10%, and how many top traders also show up in flagged patterns. It also covers top-holder concentration, excluding pools.
3. **Receipts**: every pattern lists its tx hashes and wallets, linked to Solscan. The wording stays neutral ("flagged pattern"). These are patterns in data, not accusations.
4. **Most faked today**: runs the check across current Solana trending pools, or the top pools by volume via megafilter, and ranks them by flagged share.
5. **Share card**: `/t/<mint>` pages carry Open Graph tags, and `/api/card/<mint>.png` renders a 1200×630 card.
6. **Honest sample**: the UI always says "Based on the last N trades on this pool (about X)". The 24h "real" figure is an extrapolation: reported 24h volume × the organic share of the sample.

## Public JSON API

Wallets, Telegram bots and AI agents can call zero before they trade:

```
GET /api/check?mint=<mint or pool address>[&pool=<pool>][&compact=1]
GET /api/board?source=trending|volume
GET /api/card/<mint>.png   (or .svg)
GET /api/health
```

CORS is open and responses are cached for 60s.

## Run it

Requires Node.js 22.18+ or 24+. It runs TypeScript directly, with no build step.

```bash
git clone https://github.com/WILDCATZWEB3/zero && cd zero
npm install
cp .env.example .env    # add COINGECKO_API_KEY (optional)
set -a; . ./.env; set +a
npm start               # http://localhost:3000
npm test                # wash-detection unit tests
```

### Deploy on Render

Web service from this repo, runtime Node, plan Free, build `npm ci`, start `npm start`. Render sets `PORT` itself. Add `COINGECKO_API_KEY` and `PUBLIC_URL` (the onrender.com URL) under Environment. Without the key the app uses the free public GeckoTerminal API, which has a low rate limit, so the board fills slowly and each check is slower.

See [`.env.example`](.env.example). Without a key, zero runs on the free public GeckoTerminal API. That gives you 300 trades per pool, and the panels that need paid endpoints (top traders, top holders, top-volume board) are hidden. With a key, zero detects the plan on start-up. It tries `pro-api.coingecko.com` with `x-cg-pro-api-key`, then falls back to the demo base with `x-cg-demo-api-key`. You can override this with `COINGECKO_PLAN`, `COINGECKO_BASE_URL` and `COINGECKO_KEY_HEADER`. The key is only ever sent as a request header. It is never logged or returned.

## How CoinGecko API is used

All market data comes from the CoinGecko API onchain (GeckoTerminal) endpoints, for network `solana`:

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/trending_pools` | "Most faked today" board and the trending quick-picks |
| `GET /onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc` | "Top volume" board tab (paid) |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | find the token's most-traded pool and its 24h reported volume |
| `GET /onchain/networks/solana/pools/{pool}` | accept a pool address as input |
| `GET /onchain/networks/solana/pools/{pool}/trades?token={mint}&per_page=300&trading_period=1d&cursor=…` | the trade sample that the detector runs on (cursor pagination on paid plans; 300 trades keyless) |
| `GET /onchain/networks/solana/tokens/{mint}/info` | name, symbol, image, holder count and distribution, mint/freeze authority |
| `GET /onchain/networks/solana/tokens/{mint}/top_traders?traders=50` | "Who's winning" realized/unrealized PnL (paid) |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=40` | holder concentration excluding pools (paid) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?limit=24` | hourly volume chart |

Responses are cached in memory (60s for trades, 5 min for token/pool data, 10 min for the board). Calls go through a rate-limited queue, and user requests go ahead of background board work.

An honest note on the data: in our tests, CoinGecko's trade feed contained almost no same-transaction buy+sell pairs (0–1 per 300 trades), and no trades flagged `is_anomalous`. That suggests the feed already removes or nets much of the same-transaction pattern, which Bitquery found was most of the non-real volume. zero's percentages measure the patterns that remain in that feed, so they are **not directly comparable** to Bitquery's 58%.

## How Solana is used

- The input is a Solana SPL token mint (or a pool address). Every trade the detector looks at is a Solana DEX swap (PumpSwap, Raydium, Meteora, Orca and others), keyed by its transaction signature, its signer wallet and its slot.
- The same-block test uses Solana slots (~400ms). Round-trip and churn tests group trades by the signing wallet.
- Receipts link to `solscan.io/tx/<signature>` and `solscan.io/account/<wallet>`, so anyone can verify a flag on-chain.
- The JSON API is built so Solana wallets, trading bots and AI agents can check a mint before they swap.

## Screenshots

| | |
| --- | --- |
| Home and board ![home](docs/screenshots/home.png) | Receipts ![receipts](docs/screenshots/receipts-vine.png) |
| Result ![two](docs/screenshots/result-two.png) | Share card ![card](docs/screenshots/card-vine.png) |
| Mobile ![mobile](docs/screenshots/mobile.png) | Board ![board](docs/screenshots/board.png) |

Sample API responses captured during testing are in [`docs/samples/`](docs/samples).

## Limits

- It's a sample, not a full audit. The UI states the sample size and the time it covers, every time.
- Patterns are heuristics. Market makers and arbitrage bots can trip them, which is why the wording is "flagged pattern" and every flag can be checked through its receipts.
- The top traders/holders endpoints are in beta at CoinGecko.

## Project layout

```
src/detect.ts   pure wash-pattern detection (unit tested)
src/check.ts    pulls CoinGecko data and builds a result
src/board.ts    "Most faked today"
src/card.ts     share card (SVG -> PNG with resvg)
src/cg.ts       API client: cache, rate-limit queue, plan detection
src/server.ts   HTTP server, JSON API, OG tags
public/         web UI (no framework)
test/           fixtures and tests (node --test)
```

---

**Data provided by [CoinGecko](https://www.coingecko.com/en/api).** MIT licence.
