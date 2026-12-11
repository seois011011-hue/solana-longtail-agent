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

## Key Capabilities Built
1. **Live Long-Tail Pool Scout (`scout_solana_pools`):** Fetches live Solana `trending_pools` & `new_pools` from CoinGecko Onchain API (`geckoterminal.com/api/v2/networks/solana`).
2. **Token Due Diligence (`diligence_solana_token`):** Combines live DEX pool liquidity & 24h buy/sell transaction counts with Solana RPC `getAccountInfo` (`jsonParsed`) + `getTokenLargestAccounts` to score `SAFE | CAUTION | HIGH_RISK | AVOID` (`0-100`).
3. **Causal Attribution ("Why Did It Move?", `explain_token_move`):** Links `5m`/`1h`/`6h`/`24h` price changes with orderflow imbalance and `volume24hUsd / reserveUsd` turnover + on-chain admin authority risk.
4. **Treasury Runway & Concentration Auditor (`audit_solana_treasury`):** Checks live Solana SPL + Token-2022 holdings (or JSON portfolios) for `<20%` stablecoin buffer, `>50%` single-asset exposure, and shallow long-tail concentration.
5. **MCP Server + CLI + Browser Playground (`docs/index.html`):** Works headless in Claude / Antigravity / Cursor agents or directly in the browser with grounded offline fallback if public rate limits hit.

## Verification Proof (`2026-12-11`)
- `npm run typecheck`: **0 errors**
- `npm test`: **7/7 passing** across 3 Vitest suites (`tests/risk-engine.test.ts`, `tests/treasury-guard.test.ts`, `tests/mcp-server.test.ts`)
- `npm run build`: `dist/` + browser `docs/agent-bundle.js` built cleanly
- `npm run smoke` (live CoinGecko Onchain + Solana Mainnet RPC):
  ```text
  [CoinGecko Onchain OK] attribution="Data by CoinGecko API" trending_pools=5
  [Scout Target] pair="TWO / SOL" mint=7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump reserve=$90315
  [Diligence] symbol=TWO verdict=SAFE score=100/100 mintAuth=revoked freezeAuth=revoked top10=n/a%
  [Why Moved] TWO (+11.68% 24h): Net Spot Accumulation with 54.2% buy share and 33.52x liquidity turnover.
  ```
