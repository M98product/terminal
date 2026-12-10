# M98 Terminal — Robinhood Chain

Non-custodial trading terminal for **Robinhood Chain** tokens (chain ID 4663), built around the **Pons v2** launchpad. Fully static site: no backend, no API key — everything is read straight from the chain over JSON-RPC.

## Features

- **Pulse** — three live columns: New, Final Stretch, Migrated. Each column has its own search, quick-buy amount, slippage preset (P1/P2/P3) and filters (market cap, bonding curve, age, transactions, volume, dev holding, creator tax, quote asset, logo, links, watchlist). A column freezes while the pointer is over it.
- **Token page** — TradingView Lightweight Charts candles built from on-chain trades (intervals, USD / quote asset, market cap / price, log scale, volume, ATH line, dev and own-trade markers), 5-minute activity, Trades / Holders / Top Traders tabs, your bought / sold / holding / PnL, token info tiles.
- **Trading settings** — three presets, each with separate buy and sell settings: slippage, gas (auto or custom gwei), max gas, max creator tax, max anti-snipe tax. Orders that break a limit are refused before you sign.
- **Buy / sell on the curve** from your own wallet (MetaMask, Rabby…), with a quote that includes protocol fee, creator tax and anti-snipe tax.
- **Wallet & profile** — ETH balance in the header, total balance, profile menu, notification center.
- **Portfolio** — positions, amount bought/sold and PnL rebuilt from your on-chain trades (roughly the last 10 days).
- **Trackers** — watchlist and followed wallets with live buy/sell alerts.
- **Discover** — top pools on the chain by volume (DexPaprika, optional).
- **Status bar** — ETH price (read from the WETH/USDG pool), gas, block, connection state.

Watchlist, tracked wallets, filters and settings live in the browser (no server, no e-mail account).

## Run

```bash
npx serve .        # or: python3 -m http.server 8080
```

Open the local URL. The page must be served over `http(s)` (not `file://`) for the wallet to inject. To publish: GitHub Pages (Settings → Pages → branch `main`, root folder).

## Config

Everything is at the top of `app.js` (`CFG`): default RPC `https://rpc.mainnet.chain.robinhood.com` (public and rate-limited — set a dedicated RPC in Settings for serious use), Pons v2 factory, WETH, USDG, and the WETH/USDG pool used for the ETH price. Addresses and signatures come from the Pons developer docs (docs.ponsfamily.com → Developers).

## Known limits — read before trading

- **Order execution has not been tested with real funds.** Start with a tiny amount.
- The quote reproduces the formula described in the Pons docs; if it drifts from the contract, the transaction reverts (`minTokensOut`) instead of filling at a bad price.
- ETH launches are treated as native (`msg.value`) when `pairToken` is the zero address or WETH.
- No execution yet on migrated tokens (Uniswap v4 pools with the Pons hook) or Pons v1 tokens.
- Holders and Top Traders are estimated from curve trades only; wallet-to-wallet transfers are not counted.
- The chart is TradingView's open-source Lightweight Charts. The full TradingView Advanced Charts library (drawing tools, indicators) needs a licence granted by TradingView and is not bundled.
- Tokens quoted in assets other than ETH or USDG (e.g. stock tokens) show market cap and volume in the quote asset, not in USD.
- Portfolio values tokens at the curve price; for a migrated token that is the last pre-migration price, not the Uniswap price.
- Pulse covers roughly the last 3 hours of launches; older tokens open through search by address.

## Credits

Charts: [Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0, see `vendor/`). Independent project, not affiliated with Robinhood Markets, Inc. or Pons Labs.
