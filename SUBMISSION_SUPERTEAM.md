# Superteam × CoinGecko `Long Tail: AI Agents` — Submission Package

> **Deadline:** **`2026-12-15 23:59 UTC`** (`2026-12-16 08:59 JST`)
> **Prize Pool:** `$31,250 USDC` across 25 winners (5 tracks × 5 winners) + CoinGecko API plans

---

## Project Title
**Solana Long-Tail Agent — Grounded Token Due Diligence, Causal Move Explainer & Treasury Risk Auditor**

## Track
**AI Agents with CoinGecko Data** (`Long Tail: A CoinGecko API Hackathon on Solana`)

## Links
- **GitHub Repository:** https://github.com/seois011011-hue/solana-longtail-agent
- **Live Interactive Dashboard (GitHub Pages):** https://seois011011-hue.github.io/solana-longtail-agent/
- **Data Attribution:** All outputs, CLI JSON, MCP responses, README, and browser dashboard prominently credit **`Data by CoinGecko API`**.

## Problem & Solution
AI agents trading or monitoring Solana's 51M+ long-tail tokens routinely hallucinate risk metrics or miss SPL / Token-2022 trapdoors (`mintAuthority`, `freezeAuthority`, `permanentDelegate`, honeypot one-way orderflow).

**Solana Long-Tail Agent** pairs **CoinGecko Onchain & v3 API** market telemetry with direct **Solana Mainnet-Beta JSON-RPC** state checks inside a deterministic scoring engine — every evidence item cites exact raw metrics (`reserveUsd`, `buyPressureRatio`, `volume/reserve` turnover, `mintAuthority`, `top10Pct`), never invented numbers.

## Key Capabilities Built (`v0.2.0`)
1. **Live Long-Tail Pool Scout & Ranked Screener (`scout_solana_pools` & `batch_screen_solana_pools`):** Fetches live Solana `trending_pools` & `new_pools` from CoinGecko Onchain (`geckoterminal.com/api/v2/networks/solana`) and ranks pools by deterministic `safetyScore` with `HTTP 429` backoff + pool snapshot fallback.
2. **Token Due Diligence (`diligence_solana_token`):** Combines live DEX pool liquidity, `/tokens/{mint}/info` (`gt_score`, `holderCount`, `top_10` distribution fallback), pool age (`<24h`/`<72h`), FDV-to-liquidity exit depth (`>=100x`/`>=250x`), parabolic volatility guards, and 24h buy/sell counts with Solana RPC `getAccountInfo` (`jsonParsed`) + `getTokenLargestAccounts` to score `SAFE | CAUTION | HIGH_RISK | AVOID` (`0-100`). Penalizes missing holder distribution rather than assuming `100/100`.
3. **Causal Attribution ("Why Did It Move?", `explain_token_move`):** Links `5m`/`1h`/`6h`/`24h` price changes with orderflow imbalance and `volume24hUsd / reserveUsd` turnover + on-chain admin authority risk.
4. **Treasury Runway & Live Wallet Auditor (`audit_solana_treasury` / Browser Live Wallet):** Checks live Solana native SOL + SPL + Token-2022 balances priced via CoinGecko v3 (or JSON portfolios) for `<20%` stablecoin buffer, `>50%` single-asset exposure, and shallow long-tail concentration.
5. **5-Tool MCP Server + CLI + XSS-Safe Browser Playground (`docs/index.html`):** Works headless in Claude / Antigravity / Cursor agents or directly in the browser with `JUP`/`BONK`/`WIF` offline fallback, `Screen Top 3 Pools`, live wallet audit, and Markdown memo export.

## Verification Proof (`2026-12-12`, `v0.2.0`)
- `npm run typecheck`: **0 errors**
- `npm test`: **15/15 passing** across 6 Vitest suites (`coingecko`, `solana-rpc`, `risk-engine`, `treasury-guard`, `screener`, `mcp-server`)
- `npm run build`: `dist/` + browser `docs/agent-bundle.js` built cleanly
- `npm run smoke` (live CoinGecko Onchain + Solana Mainnet RPC):
  ```text
  [CoinGecko Onchain OK] attribution="Data by CoinGecko API" trending_pools=5
  [Scout Target] pair="Punch / SOL" mint=NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump reserve=$413747
  [Diligence] symbol=Punch verdict=SAFE score=90/100 mintAuth=revoked freezeAuth=revoked top10=15.444% holders=30023 gtScore=81.9
  [Why Moved] Punch (+575.18% 24h): Net Spot Accumulation with 57.4% buy share and 30.31x liquidity turnover.
  [Batch Screen OK] screened=2 top=TWO / SOL:SAFE(95), Punch / SOL:SAFE(90)
  ```
