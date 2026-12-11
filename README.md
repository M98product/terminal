# Loxley — automated liquidity for Robinhood Chain

Loxley places liquidity in a price band of a Uniswap V3 pool on **Robinhood Chain** (chain ID 4663), and a keeper moves the band when the price leaves it, without swapping what the position holds.

This version runs in **paper mode**. It is a fully static site: no backend, no API key.

| | |
|---|---|
| Read from the chain over JSON-RPC | Pool prices, depth, fee tiers, fee-growth counters, gas price, block number, the connected wallet's ETH balance |
| From DexPaprika (optional) | Past candles for the chart and the simulator. Without them the page says so and uses a synthetic path |
| Simulated in the browser | Deposits, positions, the keeper, the gas tank and all balances (saved in `localStorage`) |
| Not built yet | The vault and keeper contracts that would hold real deposits. The site sends no transaction |

## What is in it

- **Home** — live WETH/USDG band with a width slider.
- **Pools** — price, depth, 24 h volume and fee income per pool, measured from the pool's own fee counters. Any Uniswap V3 pool that trades against USDG or WETH can be added by address.
- **Pool page** — price chart with the band, three bands sized from the pool's daily volatility, a simulator that runs the band over recent prices (result against holding, fees, time in range, keeper moves, gas), and the deposit form: width, delay, automatic moves, compounding, optional stop price.
- **Dashboard** — gas tank, open positions (worth, fees, net result, keeper moves), move / edit / add funds / claim / close, closed positions, activity log with CSV export.
- **Docs** — how bands and the keeper work, what is live and what is paper, risks.

## How the paper keeper works

- A band of width `w` is centred on the price: `P / (1 + w/200)` to `P × (1 + w/200)`.
- Fees are the pool's `feeGrowthGlobal` deltas times the position's liquidity, counted only while the price is inside the band, with the position's own liquidity added to the pool's.
- When the price has been outside the band for the chosen delay, the keeper places what the position holds against the current price (all quote token: band just under the price; all base token: band just above). No swap. Each move charges the gas tank `moveGas × gas price`.
- An empty tank pauses the keeper. A stop price closes the position into the quote token.
- The keeper runs while the tab is open.

## Run

```bash
npx serve .        # or: python3 -m http.server 8080
```

To publish: GitHub Pages (Settings → Pages → branch, root folder).

## Config

Top of `app.js` (`CFG`): default RPC `https://rpc.mainnet.chain.robinhood.com` (public and rate-limited; another RPC can be set from the banner shown when the chain does not answer), WETH and USDG addresses, the starter pool list, and `moveGas`. A pool in the list that does not answer as a Uniswap V3 pool is left out.

## Known limits

- **Paper only.** Real deposits need a vault contract and a keeper service, deployed and reviewed. Neither exists yet.
- The live chain path was tested against a mocked RPC, not against the public endpoint. Check the first numbers you see against a block explorer.
- The starter pool addresses were collected from public listings and have not been verified one by one.
- The simulator applies the last day's fee rate to the whole period and assumes entering costs nothing.
- Fee income for periods when the tab was closed is counted only if the band held the price at both ends.

## Credits

Charts: [Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0, see `vendor/`). Fonts: Newsreader and Inter (SIL Open Font License). Independent project, not affiliated with Robinhood Markets, Inc.
