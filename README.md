# Solana Long-Tail Agent

Zero-hallucination **Solana long-tail token due-diligence agent (`v0.2.0`)**, **"Why Did It Move?" causal explainer**, **batch pool screener**, **treasury runway/concentration auditor**, and **5-tool MCP server** powered by **CoinGecko API** and live **Solana Mainnet-Beta JSON-RPC**.

**Attribution:** `Data by CoinGecko API`
**Live Interactive Dashboard (GitHub Pages):** https://seois011011-hue.github.io/solana-longtail-agent/

```mermaid
flowchart LR
  A[User / AI Agent / MCP] -->|mint / wallet| B[CoinGecko Onchain & v3 API]
  A -->|mint / wallet| C[Solana Mainnet JSON-RPC]
  B --> D[Deterministic Risk & Attribution Engine]
  C --> D
  D -->|DiligenceReport / MoveAttributionReport / TreasuryAuditReport| E[Grounded JSON + Markdown Memo]
```

## Features (`v0.2.0`)
- **Zero-Hallucination Token Due Diligence (`scoreTokenDiligence`):** Every claim cites exact upstream fields (`reserveUsd`, `txns24hBuys/Sells`, `mintAuthority`, `freezeAuthority`, Token-2022 `permanentDelegate` / `transferFeeConfig`, resolved `top10Pct` from Solana RPC or CoinGecko `/tokens/{mint}/info`, `holderCount`, `gtScore`, pool age `<24h`/`<72h`, FDV-to-liquidity exit depth `>=100x`/`>=250x`, and parabolic volatility `>=200%`). Missing holder distribution is explicitly penalized (`HOLDER_CONCENTRATION_UNAVAILABLE`) rather than silently scored `100/100`.
- **Batch Long-Tail Pool Screener (`screenSolanaPools` / `batch_screen_solana_pools`):** Scouts trending or new Solana pools via CoinGecko Onchain, runs RPC + `/info` diligence on each pool with `HTTP 429` backoff + pool snapshot caching, and ranks safest pools first.
- **Causal Move Attribution (`attributeTokenMove`):** Explains *"Why Did It Move?"* from multi-timeframe price trajectory (`5m`/`1h`/`6h`/`24h`), DEX orderflow buy pressure ratio, `volume / reserveUsd` turnover, and on-chain authority overlay.
- **Long-Tail Pool Scout (`fetchSolanaPools`):** Discovers live trending & newly launched Solana pools via CoinGecko Onchain (`/api/v2/networks/solana/{trending_pools,new_pools}`).
- **Treasury Runway & Risk Guard (`auditLiveWalletTreasury` / `auditSolanaTreasury`):** Audits live Solana wallets (native SOL + SPL + Token-2022 priced via CoinGecko v3) or JSON allocations against `<20%` stablecoin runway, `>50%` single-asset concentration, and shallow long-tail exposure.
- **Stdio JSON-RPC MCP Server (`src/mcp-server.ts`):** Exposes `diligence_solana_token`, `scout_solana_pools`, `explain_token_move`, `audit_solana_treasury`, and `batch_screen_solana_pools`.
- **XSS-Hardened Interactive Playground (`docs/index.html`):** All upstream token names/metrics are HTML-escaped; supports `Screen Top 3 Pools`, `Audit Live Wallet`, presets (`JUP`/`BONK`/`WIF`), and Markdown memo export.

## Quickstart & Security
> Never commit API keys to git. `COINGECKO_API_KEY` (optional, for higher CoinGecko v3 Demo/Pro limits) and `SOLANA_RPC_URL` are read strictly from environment variables at runtime.

```bash
npm install
npm run typecheck
npm test
npm run build
npm run smoke
```

### CLI Commands
```bash
# Discover & rank top trending pools by safetyScore (Data by CoinGecko API)
npx solana-longtail-agent screen --mode trending --limit 4

# Discover live trending Solana long-tail pools (Data by CoinGecko API)
npx solana-longtail-agent scout --mode trending

# Run full on-chain + CoinGecko due diligence on any SPL / Token-2022 mint
npx solana-longtail-agent diligence JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN

# Causal "Why Did It Move?" breakdown
npx solana-longtail-agent why DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263

# Audit a Solana wallet's runway and concentration
npx solana-longtail-agent treasury <SOLANA_WALLET_PUBKEY>

# Start stdio JSON-RPC MCP server
npx solana-longtail-agent mcp
```

## Verified Live Output (`2026-12-12`, `v0.2.0`)
```text
[CoinGecko Onchain OK] attribution="Data by CoinGecko API" trending_pools=5
[Scout Target] pair="Punch / SOL" mint=NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump reserve=$413747
[Diligence] symbol=Punch verdict=SAFE score=90/100 mintAuth=revoked freezeAuth=revoked top10=15.444% holders=30023 gtScore=81.9
[Why Moved] Punch (+575.18% 24h): Net Spot Accumulation with 57.4% buy share and 30.31x liquidity turnover.
[Batch Screen OK] screened=2 top=TWO / SOL:SAFE(95), Punch / SOL:SAFE(90)
```

## Built For
- Superteam × CoinGecko **Long Tail: A CoinGecko API Hackathon on Solana** (**AI Agents** track)
- Data attribution: **Data by CoinGecko API**
- MIT Licensed
