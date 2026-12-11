# Loxley — automated liquidity for Robinhood Chain

Loxley places liquidity in a price band of a Uniswap V3 pool on **Robinhood Chain** (chain ID 4663), and a keeper moves the band when the price leaves it, without swapping what the position holds.

It is a fully static site: no backend, no API key, no contract of its own. The header switch chooses between two modes.

| | |
|---|---|
| Both modes | Pool prices, depth, fee tiers, fee-growth counters, gas price and block number are read from the chain over JSON-RPC (public endpoint, with a backup) |
| **Paper mode** (practice) | Deposits, positions, the keeper and the gas tank are simulated in the browser (`localStorage`). The keeper moves bands on its own while the tab is open |
| **Live mode** (default) | Real Uniswap V3 positions held by the user's wallet, opened through Uniswap's NonfungiblePositionManager. The user signs every transaction. Moves are prepared by the page and signed by the user: there is no keeper contract, so nothing is automatic |
| From DexPaprika (optional) | Past candles for the chart and the simulator. Without them the page says so and uses a synthetic path |

## What is in it

- **Home** — the archer statue, a live WETH/USDG band with a width slider, and a 3D view of how a band concentrates the same money.
- **Pools** — price, depth, 24 h volume and fee income per pool, measured from the pool's own fee counters. Any Uniswap V3 pool that trades against USDG or WETH can be added by address.
- **Pool page** — price chart with the band, three bands sized from the pool's daily volatility, a simulator over recent prices, and the deposit form (paper funds, or real funds in live mode).
- **Dashboard** — paper: gas tank, positions, move / edit / add funds / claim / close, activity log with CSV export. Live: the wallet's positions read from the position manager, with move / claim / close.
- **Docs** — bands, moves, the two modes, risks.
- **Header** — the project token's contract address with one-click copy (set `CFG.token` in `app.js`: `ca`, `symbol`, `dex`; it reads “CA soon” while empty), the paper/live switch and the wallet. Pool and token addresses on each pool page copy the same way.
- **Token logos** — WETH, USDG and cbBTC are bundled in `assets/tokens/` (from the Trust Wallet and SmolDapp open token-asset repositories); stock tickers and other tokens load from logoapi.sh, Dexscreener and two fallbacks; a lettered circle stays when none loads. `assets/logo.png` is the round logo (the statue's head on green) and `assets/pfp.png` the same as a square profile picture.

## How a move works

- A band of width `w` is centred on the price: `P / (1 + w/200)` to `P × (1 + w/200)`, snapped to the pool's tick grid in live mode.
- When the price leaves the band, what the position holds is placed against the current price (all quote token: band just under the price; all base token: band just above). No swap.
- Paper mode: the keeper does this after the chosen delay and charges the paper gas tank. Fees come from the pool's `feeGrowthGlobal` deltas.
- Live mode, opening: when one token is missing, an `exactInputSingle` swap in the same pool through Uniswap's router covers it (router kind detected from its bytecode, its factory checked), or ETH is wrapped. Adding funds uses `increaseLiquidity`.
- Live mode, moving: `multicall(decreaseLiquidity, collect)` on the old position, an exact-amount `approve`, then `mint` of the new band, each signed by the user, with 1% price tolerance and a 20-minute deadline.

## Live-mode safety checks

Before live mode is offered, the page checks on the chain that the position manager at `CFG.npm` reports the expected WETH, and that each pool's `factory()` equals the position manager's. A pool that fails stays paper only. Allowances are for the exact amount of each deposit.

## Run

```bash
npx serve .        # or: python3 -m http.server 8080
```

To publish: GitHub Pages (Settings → Pages → branch, root folder).

## Config

Top of `app.js` (`CFG`): the position manager (`npm`), default RPC `https://rpc.mainnet.chain.robinhood.com` (public and rate-limited; another RPC can be set from the banner shown when the chain does not answer), WETH and USDG addresses, the starter pool list, and `moveGas`. A pool in the list that does not answer as a Uniswap V3 pool is left out.

## Known limits — read before using real funds

- **Live mode has not been tested with real funds or against the real chain.** Its transactions were checked against a mocked chain with an independent ABI decoder. Start with a tiny amount and check the first position on the explorer.
- The position manager address and the starter pool addresses were collected from public listings. The on-chain checks above guard against a mismatch, not against a wrong listing.
- Live moves are not automatic. A real keeper needs a vault contract and a keeper service, deployed and reviewed. Neither exists.
- Stop price and automatic compounding are paper only.
- Token logos depend on two outside services and were not reachable from the build environment; check them in a browser.
- The simulator applies the last day's fee rate to the whole period and assumes entering costs nothing.

## Credits

Charts: [Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0, see `vendor/`). Fonts: Newsreader and Inter (SIL Open Font License). Independent project, not affiliated with Robinhood Markets, Inc.
