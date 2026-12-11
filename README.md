# Solana Long-Tail Agent

Zero-hallucination **Solana long-tail token due-diligence agent**, **"Why Did It Move?" causal explainer**, **treasury runway/concentration auditor**, and **4-tool MCP server** powered by **CoinGecko API** and live **Solana Mainnet-Beta JSON-RPC**.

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

## Features
- **Zero-Hallucination Token Due Diligence (`scoreTokenDiligence`):** Every claim cites exact upstream fields (`reserveUsd`, `txns24hBuys/Sells`, `mintAuthority`, `freezeAuthority`, Token-2022 `permanentDelegate` / `transferFeeConfig`, and `top10Pct` holder share).
- **Causal Move Attribution (`attributeTokenMove`):** Explains *"Why Did It Move?"* from multi-timeframe price trajectory (`5m`/`1h`/`6h`/`24h`), DEX orderflow buy pressure ratio, `volume / reserveUsd` turnover, and on-chain authority overlay.
- **Long-Tail Pool Scout (`fetchSolanaPools`):** Discovers live trending & newly launched Solana pools via CoinGecko Onchain (`/api/v2/networks/solana/{trending_pools,new_pools}`).
- **Treasury Runway & Risk Guard (`auditSolanaTreasury`):** Audits live Solana wallets or JSON allocations against `<20%` stablecoin runway, `>50%` single-asset concentration, and shallow long-tail exposure.
- **Stdio JSON-RPC MCP Server (`src/mcp-server.ts`):** Exposes `diligence_solana_token`, `scout_solana_pools`, `explain_token_move`, and `audit_solana_treasury`.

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

## Verified Live Output (`2026-12-11`)
```text
[CoinGecko Onchain OK] attribution="Data by CoinGecko API" trending_pools=5
[Scout Target] pair="TWO / SOL" mint=7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump reserve=$90315
[Diligence] symbol=TWO verdict=SAFE score=100/100 mintAuth=revoked freezeAuth=revoked top10=n/a%
[Why Moved] TWO (+11.68% 24h): Net Spot Accumulation with 54.2% buy share and 33.52x liquidity turnover.
```

## Built For
- Superteam × CoinGecko **Long Tail: A CoinGecko API Hackathon on Solana** (**AI Agents** track)
- Data attribution: **Data by CoinGecko API**
- MIT Licensed
