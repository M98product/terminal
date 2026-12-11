'use strict';
/* Loxley — automated liquidity for Robinhood Chain.
   Paper mode: prices, pool depth, fee growth and gas are read from the chain over JSON-RPC;
   positions, the keeper and the gas tank are simulated in this browser. No transaction is ever sent. */

const CFG = {
  chainId: 4663, chainHex: '0x1237', chainName: 'Robinhood Chain',
  rpcDefault: 'https://rpc.mainnet.chain.robinhood.com',
  rpcBackup: ['https://robinhood-rpc.publicnode.com'],
  router: '0xcaf681a66d020601342297493863e78c959e5cb2',        // Uniswap V3 swap router (its kind and factory are checked on-chain before a swap is offered)
  token: { ca: '', symbol: '', dex: '' },                     // the project's own token: contract address, ticker, Dexscreener link. Empty until it exists.
  npm: '0x73991a25c818bf1f1128deaab1492d45638de0d3',           // Uniswap V3 NonfungiblePositionManager (checked on-chain before live mode is offered)
  explorer: 'https://robinhoodchain.blockscout.com',
  weth: '0x0bd7d308f8e1639fab988df18a8011f41eacad73',
  usdg: '0x5fc5360d0400a0fd4f2af552add042d716f1d168',
  ethUsdPool: '0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca',     // Uniswap V3 WETH/USDG, used for the ETH price
  dexApi: 'https://api.dexpaprika.com/networks/robinhood',     // optional: price history for charts and the simulator
  moveGas: 420000,          // gas one keeper move is assumed to use
  poll: 15000,
  // Starter list: public Uniswap V3 pools on Robinhood Chain. A pool that does not answer is left out.
  pools: [
    ['0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca', 'WETH / USDG'],
    ['0x69bfaf19c9f377bb306a89aed9f6b07e2c1a8d9a', 'WETH / USDG'],
    ['0xd30e44aae604b42a63f6f9a8109fd0408f35b9fb', 'cbBTC / WETH'],
    ['0xd4eb21209c4d6093f80b5b84f5c45cc093ea14a3', 'NVDA / USDG'],
    ['0x783c9bbb765047cfdd2b84b92b2ca9f11d34b7ed', 'AAPL / USDG'],
    ['0xeb60bcd1d920ad6e102690ccfc6fb488899e1510', 'MSFT / USDG'],
    ['0xf4acdaeeb7022862a763c9b1b885e11191c889e3', 'TSLA / USDG'],
    ['0x34d0dc122cf9a8eb296fc5e0d3a233625d7d19b7', 'GOOGL / USDG'],
    ['0xa43b424bc609495aed4bcd88d654934b510b0ad9', 'SPY / USDG'],
    ['0xd60a5d14db690b7afad71f76b108071d7175597d', 'QQQ / USDG'],
    ['0x7a6a053eccf1446a2633e05aa6d40d09381997ec', 'GLD / USDG'],
    ['0xed50bdeea8adc232f159486192a4157281d722ff', 'PONS / WETH'],
    ['0x7a11bc7f32aea2f81e83da399c70315d9662869c', 'VIRTUAL / WETH'],
  ],
};
const SEL = {
  token0: '0x0dfe1681', token1: '0xd21220a7', fee: '0xddca3f43', liquidity: '0x1a686502', slot0: '0x3850c7bd',
  fg0: '0xf3058399', fg1: '0x46141319', tickSpacing: '0xd0c93a7c', symbol: '0x95d89b41', decimals: '0x313ce567', balanceOf: '0x70a08231',
};

/* ---------- small helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lc = s => String(s || '').toLowerCase();
const isAddr = s => /^0x[0-9a-fA-F]{40}$/.test(s || '');
const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const W = (r, i) => BigInt('0x' + (r.slice(2 + 64 * i, 66 + 64 * i) || '0'));
const sig = (n, d = 4) => { if (!isFinite(n)) return '—'; if (n === 0) return '0'; const a = Math.abs(n); const dp = a >= 1000 ? 0 : a >= 1 ? 2 : Math.min(14, Math.ceil(-Math.log10(a)) + d - 1); return n.toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: a >= 1 && a < 1000 ? 2 : 0 }); };
const usd = n => n == null || !isFinite(n) ? '—' : (n < 0 ? '−' : '') + '$' + (Math.abs(n) >= 1e12 ? (Math.abs(n) / 1e12).toFixed(2) + 'T' : Math.abs(n) >= 1e9 ? (Math.abs(n) / 1e9).toFixed(2) + 'B' : Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e4 ? Math.round(Math.abs(n)).toLocaleString('en-US') : Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (n, d = 2) => n == null || !isFinite(n) ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(d) + '%';
const sign = n => n > 0 ? 'pos' : n < 0 ? 'neg' : '';
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
const dur = m => m <= 0 ? 'no delay' : m < 60 ? m + ' min' : m < 1440 ? +(m / 60).toFixed(1) + ' h' : +(m / 1440).toFixed(1) + ' d';
function toast(msg, bad) { const d = document.createElement('div'); d.className = 'toast' + (bad ? ' bad' : ''); d.textContent = msg; $('toasts').append(d); setTimeout(() => d.remove(), 5200); }

/* real token logos: listed-company marks for stock tickers, Dexscreener token images otherwise; the letter stays when none loads */
const NOLOGO = new Set(), CRYPTO = new Set(['WETH', 'ETH', 'USDG', 'USDC', 'PONS', 'VIRTUAL', 'UP', 'AI', 'IF', 'MOO', 'BUN']);
const LOCAL = { WETH: 'weth', ETH: 'weth', USDG: 'usdg', CBBTC: 'cbbtc' };
function logoSrcs(sym, addr) {
  const loc = LOCAL[sym.toUpperCase()]; if (loc) return [`assets/tokens/${loc}.png`];
  const ds = isAddr(addr) ? `https://dd.dexscreener.com/ds-data/tokens/robinhood/${lc(addr)}.png?size=lg` : null, tk = /^[A-Z]{1,5}$/.test(sym) && !CRYPTO.has(sym);
  return [tk && `https://logoapi.sh/ticker/${sym}.svg?fallback=none`, ds, tk && `https://financialmodelingprep.com/image-stock/${sym}.png`, tk && `https://assets.parqet.com/logos/symbol/${sym}?format=png`].filter(u => u && !NOLOGO.has(u));
}
const lgClass = u => /logoapi|financialmodelingprep|parqet/.test(u) ? 'lg-s' : 'lg-d';
const coin = (sym, addr) => { const u = logoSrcs(sym, addr); return `<i style="--c:${hue(sym)}">${esc(sym[0])}${u.length ? `<img data-lg class="${lgClass(u[0])}" src="${u[0]}" data-alt="${u.slice(1).join('|')}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</i>`; };
document.addEventListener('error', e => { const im = e.target; if (im.tagName !== 'IMG' || im.dataset.lg == null) return; NOLOGO.add(im.getAttribute('src')); const rest = (im.dataset.alt || '').split('|').filter(Boolean); if (rest.length) { im.dataset.alt = rest.slice(1).join('|'); im.className = lgClass(rest[0]); im.src = rest[0]; } else im.remove(); }, true);
document.addEventListener('load', e => { const im = e.target; if (im.tagName === 'IMG' && im.dataset.lg != null && im.naturalWidth < 8 && !/\.svg/.test(im.src)) im.dispatchEvent(new Event('error')); }, true);
const COPY = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="5.500" y="5.500" width="8" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.400"/><path d="M10.500 3.500v-.5a1.500 1.500 0 0 0-1.500-1.500H3.500A1.500 1.500 0 0 0 2 3v5.500A1.500 1.500 0 0 0 3.500 10h.5" fill="none" stroke="currentColor" stroke-width="1.400" stroke-linecap="round"/></svg>';
const chip = (label, a) => `<button type="button" class="chip" data-copy="${esc(a)}" title="Copy ${esc(a)}">${esc(label)} <span>${short(a)}</span>${COPY}</button>`;
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { document.execCommand('copy'); } finally { a.remove(); } } }

/* ---------- saved state (this browser only) ---------- */
const KEY = 'loxley.paper.v1';
const fresh = () => ({ bal: { USDG: 10000, WETH: 3, ETH: 0.25 }, tank: 0, positions: [], closed: [], log: [], custom: [], rpc: '', seq: 1, mode: 'live', modeV: 2, liveMeta: {} });
let DB = fresh();
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.bal) { DB = Object.assign(fresh(), j); if (j.modeV !== 2) { DB.mode = 'live'; DB.modeV = 2; } } } catch { }   // live is the default; paper only when chosen
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch { } };
const logEv = (posId, pair, what, detail) => { DB.log.unshift({ t: Date.now(), posId, pair, what, detail }); DB.log.length = Math.min(DB.log.length, 300); };

const S = { live: null, ethUsd: null, gasWei: null, block: null, account: null, ethBal: null, pools: new Map(), ready: false, charts: [], heroW: 6 };

/* ---------- chain ---------- */
let rid = 0;
const rpcUrl = () => DB.rpc || CFG.rpcDefault;
const rpcList = () => [...new Set([DB.rpc || CFG.rpcDefault, CFG.rpcDefault, ...CFG.rpcBackup])];
let rpcAt = 0;
async function post(body) {                 // tries the next endpoint when one does not answer
  const list = rpcList(); let err;
  for (let k = 0; k < list.length; k++) {
    const i = (rpcAt + k) % list.length, ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(list[i], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!r.ok) throw new Error('RPC HTTP ' + r.status);
      const j = await r.json(); rpcAt = i; return j;
    } catch (e) { err = e; } finally { clearTimeout(tm); }
  }
  throw err;
}
async function batch(calls) {              // [[method, params], …] → results, null where a call failed
  const out = new Array(calls.length).fill(null);
  if (!calls.length) return out;
  if (S.noBatch) {
    let i = 0;
    await Promise.all(Array.from({ length: 5 }, async () => { while (i < calls.length) { const k = i++; try { const j = await post({ jsonrpc: '2.0', id: ++rid, method: calls[k][0], params: calls[k][1] }); if (!j.error) out[k] = j.result; } catch { } } }));
    return out;
  }
  for (let o = 0; o < calls.length; o += 60) {
    const chunk = calls.slice(o, o + 60), base = rid + 1;
    const j = await post(chunk.map(c => ({ jsonrpc: '2.0', id: ++rid, method: c[0], params: c[1] })));
    if (!Array.isArray(j)) { S.noBatch = true; return batch(calls); }
    for (const x of j) { const k = x.id - base; if (k >= 0 && k < chunk.length && !x.error) out[o + k] = x.result; }
  }
  return out;
}
const call = (to, data, block = 'latest') => ['eth_call', [{ to, data }, block]];
const pad = a => a.slice(2).toLowerCase().padStart(64, '0');
const okWord = r => typeof r === 'string' && r.length >= 66;
function decStr(r) {
  if (!okWord(r)) return '';
  try {
    const h = r.slice(2); let s = '';
    if (h.length >= 192) { const len = Number(BigInt('0x' + h.slice(64, 128))); const body = h.slice(128, 128 + Math.min(len, 64) * 2); for (let i = 0; i < body.length; i += 2) s += String.fromCharCode(parseInt(body.substr(i, 2), 16)); }
    else for (let i = 0; i < 64; i += 2) { const c = parseInt(h.substr(i, 2), 16); if (c) s += String.fromCharCode(c); }
    return s.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 14);
  } catch { return ''; }
}
const sqrtToPrice = (sq, d0, d1) => { const x = Number(sq) / 2 ** 96; return x * x * 10 ** (d0 - d1); };   // token1 per token0
const quoteUsd = p => p.quoteSym === 'USDG' ? 1 : S.ethUsd;

function applySlot(p, slot, liq, fg0, fg1) {
  if (okWord(slot)) { const p01 = sqrtToPrice(W(slot, 0), p.t0.dec, p.t1.dec); if (p01 > 0 && isFinite(p01)) { p.P = p.quoteIs1 ? p01 : 1 / p01; p.sq = W(slot, 0).toString(); const t = slot.length >= 130 ? W(slot, 1) : 0n; p.tick = Number(t >> 255n ? t - (1n << 256n) : t); } }
  if (okWord(liq)) p.L = Number(W(liq, 0)) / 10 ** ((p.t0.dec + p.t1.dec) / 2);
  if (okWord(fg0) && okWord(fg1)) p.fg = [W(fg0, 0).toString(), W(fg1, 0).toString()];
}
/* fees earned by one unit of (decimal-normalised) liquidity between two fee-growth readings: { b: base, q: quote } */
function feeDelta(p, from, to) {
  if (!from || !to) return null;
  const M = (1n << 256n) - 1n, d = i => { const v = (BigInt(to[i]) - BigInt(from[i])) & M; return Number((v * 10n ** 36n) >> 128n) / 1e36; };
  const f0 = d(0) * 10 ** ((p.t1.dec - p.t0.dec) / 2), f1 = d(1) * 10 ** ((p.t0.dec - p.t1.dec) / 2);
  if (!isFinite(f0) || !isFinite(f1) || f0 > 1e12 || f1 > 1e12) return null;
  return p.quoteIs1 ? { b: f0, q: f1 } : { b: f1, q: f0 };
}
async function readPools(ids) {
  const a = await batch(ids.flatMap(id => [call(id, SEL.token0), call(id, SEL.token1), call(id, SEL.fee), call(id, SEL.tickSpacing)]));
  const found = [];
  ids.forEach((id, i) => { const [t0, t1, fee, ts] = a.slice(i * 4, i * 4 + 4); if (okWord(t0) && okWord(t1) && okWord(fee)) found.push({ id, t0: { a: '0x' + t0.slice(26) }, t1: { a: '0x' + t1.slice(26) }, fee: Number(W(fee, 0)) / 1e6, spacing: okWord(ts) ? Number(W(ts, 0)) || 1 : 1 }); });
  const b = await batch(found.flatMap(p => [call(p.t0.a, SEL.symbol), call(p.t1.a, SEL.symbol), call(p.t0.a, SEL.decimals), call(p.t1.a, SEL.decimals), call(p.t0.a, SEL.balanceOf + pad(p.id)), call(p.t1.a, SEL.balanceOf + pad(p.id))]));
  const out = [];
  found.forEach((p, i) => {
    const [s0, s1, d0, d1, b0, b1] = b.slice(i * 6, i * 6 + 6);
    if (!okWord(d0) || !okWord(d1)) return;
    p.t0.dec = Number(W(d0, 0)); p.t1.dec = Number(W(d1, 0)); if (p.t0.dec > 36 || p.t1.dec > 36) return;
    p.t0.sym = decStr(s0) || short(p.t0.a); p.t1.sym = decStr(s1) || short(p.t1.a);
    const is = (t, a) => lc(t.a) === a;
    if (is(p.t0, CFG.usdg)) p.t0.sym = 'USDG'; if (is(p.t1, CFG.usdg)) p.t1.sym = 'USDG';
    if (is(p.t0, CFG.weth)) p.t0.sym = 'WETH'; if (is(p.t1, CFG.weth)) p.t1.sym = 'WETH';
    const q1 = is(p.t1, CFG.usdg) || (is(p.t1, CFG.weth) && !is(p.t0, CFG.usdg)), q0 = is(p.t0, CFG.usdg) || is(p.t0, CFG.weth);
    if (!q1 && !q0) return;                                        // priced against USDG or WETH only
    p.quoteIs1 = q1; p.quoteSym = (q1 ? p.t1 : p.t0).sym; p.baseSym = (q1 ? p.t0 : p.t1).sym;
    p.bal0 = okWord(b0) ? Number(W(b0, 0)) / 10 ** p.t0.dec : 0; p.bal1 = okWord(b1) ? Number(W(b1, 0)) / 10 ** p.t1.dec : 0;
    p.venue = 'Uniswap V3'; out.push(p);
  });
  return out;
}
const tvlUsd = p => { const q = quoteUsd(p); if (!q || !p.P) return null; const bb = p.quoteIs1 ? p.bal0 : p.bal1, bq = p.quoteIs1 ? p.bal1 : p.bal0; return (bb * p.P + bq) * q; };
/* quote value earned per unit of liquidity per second, measured over the last day (or the longest window the node serves) */
const feeRate = p => p.rate ?? null;
const volUsd = p => p.rate != null && p.L && quoteUsd(p) ? p.rate * p.L * 86400 / p.fee * quoteUsd(p) : null;
const feeApr = p => { const t = tvlUsd(p); return p.rate != null && t ? p.rate * p.L * 86400 * 365 * quoteUsd(p) / t * 100 : null; };

async function refreshChain(first) {
  const ps = [...S.pools.values()].filter(p => !p.sample);
  const calls = [['eth_blockNumber', []], ['eth_gasPrice', []], call(CFG.ethUsdPool, SEL.slot0), ...ps.flatMap(p => [call(p.id, SEL.slot0), call(p.id, SEL.liquidity), call(p.id, SEL.fg0), call(p.id, SEL.fg1)])];
  const r = await batch(calls);
  if (!r[0]) throw new Error('no answer');
  S.block = parseInt(r[0], 16); if (r[1]) S.gasWei = Number(BigInt(r[1]));
  if (okWord(r[2])) { const v = sqrtToPrice(W(r[2], 0), 18, 6); if (v > 50 && v < 1e6) S.ethUsd = v; }
  ps.forEach((p, i) => applySlot(p, ...r.slice(3 + i * 4, 7 + i * 4)));
  if (first) return;
  S.live = true;
}
async function measureRates() {                 // fee growth a day ago → today's fee rate per pool
  const ps = [...S.pools.values()].filter(p => !p.sample && p.fg);
  if (!ps.length || !S.block) return;
  let spb = 0.25;
  try { const [n, o] = await batch([['eth_getBlockByNumber', ['latest', false]], ['eth_getBlockByNumber', ['0x' + Math.max(1, S.block - 20000).toString(16), false]]]); const dt = parseInt(n.timestamp, 16) - parseInt(o.timestamp, 16); if (dt > 0) spb = dt / (parseInt(n.number, 16) - parseInt(o.number, 16)); } catch { }
  S.spb = spb;
  for (const hours of [24, 6, 1]) {
    const back = Math.round(hours * 3600 / spb), tag = '0x' + Math.max(1, S.block - back).toString(16);
    let r; try { r = await batch(ps.flatMap(p => [call(p.id, SEL.fg0, tag), call(p.id, SEL.fg1, tag)])); } catch { continue; }
    let got = 0;
    ps.forEach((p, i) => { if (p.rate != null || !okWord(r[i * 2]) || !okWord(r[i * 2 + 1])) return; const d = feeDelta(p, [W(r[i * 2], 0).toString(), W(r[i * 2 + 1], 0).toString()], p.fg); if (d) { p.rate = (d.b * p.P + d.q) / (hours * 3600); p.rateHours = hours; got++; } });
    if (ps.every(p => p.rate != null)) break;
  }
}

/* sample numbers, used only when the chain does not answer */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function synthCandles(P, dailyVol, seed, n = 360) {
  const r = rng(seed), out = []; let p = P; const step = dailyVol / Math.sqrt(24), now = Math.floor(Date.now() / 3600000) * 3600;
  for (let i = 0; i < n; i++) { const g = (r() + r() + r() + r() - 2) * 1.73; const o = p; p = p / Math.exp(g * step); out.unshift({ time: now - i * 3600, open: p, high: Math.max(o, p) * (1 + r() * step * .4), low: Math.min(o, p) * (1 - r() * step * .4), close: o }); }
  return out;
}
function loadSample() {
  S.live = false; S.ethUsd = S.ethUsd || 2450; S.gasWei = S.gasWei || 5e7;
  const px = { WETH: 2450, cbBTC: 38.2, NVDA: 141, AAPL: 232, MSFT: 438, TSLA: 356, GOOGL: 188, SPY: 602, QQQ: 521, GLD: 247, PONS: 0.000021, VIRTUAL: 0.00052 };
  const fees = [.0001, .0005, .003, .0005, .003, .003, .003, .0005, .003, .0005, .003, .003, .003];
  CFG.pools.forEach(([id, label], i) => {
    const [b, q] = label.split(' / '), P = px[b] || 1, tvl = [4.2e6, 2.6e6, 9e5, 7e5, 5e5, 4.6e5, 6e5, 3e5, 3.4e5, 2.2e5, 1.8e5, 2.4e5, 1.5e5][i], qU = q === 'USDG' ? 1 : S.ethUsd;
    const p = { id, sample: true, venue: 'Uniswap V3', fee: fees[i], baseSym: b, quoteSym: q, quoteIs1: true, t0: { sym: b, dec: 18, a: id }, t1: { sym: q, dec: 18, a: id }, P };
    p.bal0 = tvl / 2 / qU / P; p.bal1 = tvl / 2 / qU; p.L = tvl / qU / (2 * Math.sqrt(P)) * 9;
    p.rate = tvl * [.7, .9, .5, .6, .4, .4, .8, .5, .5, .4, .3, 1.2, 1.4][i] / qU * p.fee / 86400 / p.L; p.rateHours = 24;
    p.candles = synthCandles(P, b === 'WETH' ? .028 : q === 'WETH' ? .06 : .018, 7 + i * 13); p.hist = 'sample';
    S.pools.set(id, p);
  });
}
async function boot() {
  try {
    await refreshChain(true);
    const ids = [...new Set([...CFG.pools.map(p => p[0]), ...DB.custom.map(lc)])];
    (await readPools(ids)).forEach(p => S.pools.set(p.id, p));
    if (!S.pools.size) throw new Error('no pools');
    await refreshChain();
    await measureRates().catch(() => { });
  } catch { S.pools.clear(); loadSample(); }
  if (S.live) await Live.verify().catch(() => { });
  await restoreWallet();
  S.ready = true; tickAll(); paintChrome(); route();
  setInterval(poll, CFG.poll);
}
async function poll() {
  if (S.live) { try { await refreshChain(); } catch { S.stale = true; paintChrome(); return; } S.stale = false; }
  else if (S.live === false) for (const p of S.pools.values()) { const r = rng(Date.now() & 0xffff ^ p.id.charCodeAt(5)); p.P *= 1 + (r() - .5) * .0016; }   // sample prices drift so the page stays alive
  if (Live.on() && S.account) await Live.refresh().catch(() => { });
  tickAll(); paintChrome(); paintLive();
}

/* ---------- price history (optional service) ---------- */
/* past prices read from the pool itself: its price at evenly spaced past blocks */
async function chainHistory(p) {
  if (!S.block) return null;
  if (!S.spb) { try { const [n, o] = await batch([['eth_getBlockByNumber', ['latest', false]], ['eth_getBlockByNumber', ['0x' + Math.max(1, S.block - 20000).toString(16), false]]]); S.spb = (parseInt(n.timestamp, 16) - parseInt(o.timestamp, 16)) / (parseInt(n.number, 16) - parseInt(o.number, 16)); } catch { } }
  const spb = S.spb > 0 ? S.spb : .25, now = Math.floor(Date.now() / 1000);
  for (const [hours, n] of [[168, 168], [48, 96], [12, 72], [2, 60]]) {
    const step = hours * 3600 / n, blk = k => Math.max(1, S.block - Math.round(k * step / spb)); let r;
    try { r = await batch(Array.from({ length: n }, (_, i) => call(p.id, SEL.slot0, '0x' + blk(n - i).toString(16)))); } catch { continue; }
    const pts = []; r.forEach((x, i) => { if (!okWord(x)) return; const p01 = sqrtToPrice(W(x, 0), p.t0.dec, p.t1.dec); if (p01 > 0 && isFinite(p01)) pts.push({ time: Math.floor((now - (n - i) * step) / 60) * 60, v: p.quoteIs1 ? p01 : 1 / p01 }); });
    if (pts.length < n * .7) continue;
    pts.push({ time: Math.floor(now / 60) * 60, v: p.P });
    const c = []; for (let i = 1; i < pts.length; i++) { const o = pts[i - 1].v, cl = pts[i].v; if (pts[i].time > pts[i - 1].time) c.push({ time: pts[i].time, open: o, high: Math.max(o, cl), low: Math.min(o, cl), close: cl }); }
    return c;
  }
  return null;
}
async function loadHistory(p) {
  if (p.candles || p.histTried) return; p.histTried = true;
  if (p.sample) { p.candles = synthCandles(p.P, .03, parseInt(p.id.slice(2, 8), 16)); p.hist = 'sample'; return; }
  const own = await chainHistory(p).catch(() => null);
  if (own && own.length >= 12) { p.candles = own; p.hist = 'chain'; return; }
  for (const q of ['start=' + new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10) + '&interval=1h&limit=366', 'start=-24h&interval=5m&limit=288']) {
    try {
      const r = await fetch(`${CFG.dexApi}/pools/${p.id}/ohlcv?${q}`); if (!r.ok) continue;
      const j = await r.json();
      let c = (Array.isArray(j) ? j : []).map(c => ({ time: Math.floor(Date.parse(c.time_open) / 1000), open: +c.open, high: +c.high, low: +c.low, close: +c.close })).filter(c => c.time && c.close > 0 && c.open > 0).sort((a, b) => a.time - b.time);
      if (c.length < 12) continue;
      const last = c[c.length - 1].close, near = (a, b) => Math.abs(a / b - 1) < .08;
      if (!near(last, p.P) && near(1 / last, p.P)) c = c.map(k => ({ time: k.time, open: 1 / k.open, high: 1 / k.low, low: 1 / k.high, close: 1 / k.close }));
      const f = p.P / c[c.length - 1].close;
      p.candles = c.map(k => ({ time: k.time, open: k.open * f, high: k.high * f, low: k.low * f, close: k.close * f })); p.hist = 'real'; return;
    } catch { }
  }
  p.candles = []; p.hist = 'none'; setTimeout(() => { p.histTried = false; p.candles = null; }, 60000);   // nothing invented: the page says so and tries again later
}
const dailyVol = c => { if (!c || c.length < 8) return .03; const dt = (c[c.length - 1].time - c[0].time) / (c.length - 1); let s = 0; for (let i = 1; i < c.length; i++) s += Math.log(c[i].close / c[i - 1].close) ** 2; return Math.sqrt(s / (c.length - 1) * 86400 / dt); };
function bandsFor(p) { if (!p.candles || p.candles.length < 12) return [{ k: 'Tight', w: 2, d: 15 }, { k: 'Balanced', w: 6, d: 60 }, { k: 'Wide', w: 15, d: 240 }]; const v = dailyVol(p.candles) * 100, r = x => clamp(+(x < 3 ? x.toFixed(1) : Math.round(x)), .4, 80); return [{ k: 'Tight', w: r(v * 1.5), d: 15 }, { k: 'Balanced', w: r(v * 3.5), d: 60 }, { k: 'Wide', w: r(v * 8), d: 240 }]; }

/* ---------- concentrated-liquidity maths (base x, quote y, price P = quote per base) ---------- */
const edges = (P, w) => ({ a: P / (1 + w / 200), b: P * (1 + w / 200) });
const amounts = (L, a, b, P) => { const sp = Math.sqrt(clamp(P, a, b)); return { x: L * (1 / sp - 1 / Math.sqrt(b)), y: L * (sp - Math.sqrt(a)) }; };
const worthOf = (L, a, b, P) => { const { x, y } = amounts(L, a, b, P); return x * P + y; };
const liqFor = (V, a, b, P) => V / worthOf(1, a, b, P);
const depth = w => 1 / (1 - (1 + w / 200) ** -0.5);            // how many times deeper than the same money spread over every price
/* place what the position holds against the price, without swapping */
function replace(L, a, b, P, w) {
  const { x, y } = amounts(L, a, b, P), k = (1 + w / 200) ** 2;
  if (P >= b) { const nb = P, na = P / k; return { a: na, b: nb, L: y / (Math.sqrt(nb) - Math.sqrt(na)) }; }
  const na = P, nb = P * k; return { a: na, b: nb, L: x / (1 / Math.sqrt(na) - 1 / Math.sqrt(nb)) };
}
const moveCostEth = () => CFG.moveGas * (S.gasWei || 5e7) / 1e18;

/* ---------- the paper keeper ---------- */
const poolOf = pos => S.pools.get(pos.pool);
const posWorth = (pos, P) => worthOf(pos.L, pos.a, pos.b, P);
const posFees = (pos, P) => pos.fb * P + pos.fq;
function tickPos(pos, p, now) {
  const P = p.P, inR = P >= pos.a && P <= pos.b;
  if (p.sample) { if (inR && pos.wasIn && pos.seen) pos.fq += pos.L * p.rate * Math.min(86400, (now - pos.seen) / 1000) * p.L / (p.L + pos.L); }
  else if (p.fg) { const d = pos.fg && inR && pos.wasIn ? feeDelta(p, pos.fg, p.fg) : null; if (d) { const k = pos.L * p.L / (p.L + pos.L); pos.fb += d.b * k; pos.fq += d.q * k; } pos.fg = p.fg; }
  pos.wasIn = inR; pos.seen = now;
  if (pos.stop && P <= pos.stop) return closePos(pos, 'Stop reached at ' + sig(P) + ' ' + p.quoteSym);
  if (inR) { pos.outSince = null; pos.paused = false; return; }
  if (!pos.outSince) { pos.outSince = now; logEv(pos.id, pos.pair, 'Out of range', 'Price ' + sig(P) + ' left the band ' + sig(pos.a) + ' – ' + sig(pos.b)); }
  if (pos.auto && now - pos.outSince >= pos.delay * 60000) movePos(pos, 'keeper');
}
function movePos(pos, by) {
  const p = poolOf(pos), cost = moveCostEth();
  if (DB.tank < cost) { if (!pos.paused) { pos.paused = true; logEv(pos.id, pos.pair, 'Keeper paused', 'The gas tank is empty'); } return false; }
  const n = replace(pos.L, pos.a, pos.b, p.P, pos.w);
  if (!isFinite(n.L) || n.L <= 0) return false;
  DB.tank -= cost; pos.gas += cost; pos.moves++; pos.paused = false;
  if (pos.compound && p.P >= pos.b && posFees(pos, p.P) > 0) { n.L += posFees(pos, p.P) / (Math.sqrt(n.b) - Math.sqrt(n.a)); pos.cmp = (pos.cmp || 0) + posFees(pos, p.P); pos.fb = 0; pos.fq = 0; }
  Object.assign(pos, n); pos.outSince = null; pos.wasIn = true;
  logEv(pos.id, pos.pair, by === 'keeper' ? 'Keeper moved the band' : 'Band moved by hand', 'New band ' + sig(n.a) + ' – ' + sig(n.b) + ', gas ' + sig(cost) + ' ETH');
  return true;
}
function closePos(pos, why) {
  const p = poolOf(pos), out = posWorth(pos, p.P) + posFees(pos, p.P);
  DB.bal[p.quoteSym] = (DB.bal[p.quoteSym] || 0) + out;
  DB.positions = DB.positions.filter(x => x.id !== pos.id);
  DB.closed.unshift({ id: pos.id, pair: pos.pair, quote: p.quoteSym, opened: pos.opened, closed: Date.now(), putIn: pos.putIn, got: out + pos.paid, gas: pos.gas, moves: pos.moves, why });
  logEv(pos.id, pos.pair, 'Position closed', why + ': ' + sig(out) + ' ' + p.quoteSym + ' returned');
}
function tickAll() {
  const now = Date.now();
  for (const pos of [...DB.positions]) { const p = poolOf(pos); if (p && p.P) tickPos(pos, p, now); }
  save();
}
function openPos(p, V, o) {
  const { a, b } = edges(p.P, o.w), L = liqFor(V, a, b, p.P), h = amounts(L, a, b, p.P);
  const pos = { id: DB.seq++, pool: p.id, pair: p.baseSym + ' / ' + p.quoteSym, a, b, w: o.w, L, putIn: V, hx: h.x, hy: h.y, opened: Date.now(), fb: 0, fq: 0, paid: 0, gas: 0, moves: 0, auto: o.auto, delay: o.delay, compound: o.compound, stop: o.stop || null, fg: p.fg || null, wasIn: true, seen: Date.now(), outSince: null };
  DB.bal[p.quoteSym] -= V; DB.positions.unshift(pos);
  logEv(pos.id, pos.pair, 'Position opened', sig(V) + ' ' + p.quoteSym + ' in the band ' + sig(a) + ' – ' + sig(b)); save(); return pos;
}

/* ---------- simulator: the same rules, run over past prices ---------- */
function simulate(p, c, o) {
  const P0 = c[0].close, dt = (c[c.length - 1].time - c[0].time) / (c.length - 1), V = o.V;
  let { a, b } = edges(P0, o.w), L = liqFor(V, a, b, P0), fees = 0, gas = 0, moves = 0, out = null, inT = 0;
  const h = amounts(L, a, b, P0), gasQ = moveCostEth() * (S.ethUsd || 2450) / (quoteUsd(p) || 1), rate = feeRate(p) || 0, series = [];
  for (let i = 0; i < c.length; i++) {
    const P = c[i].close, t = c[i].time, inR = P >= a && P <= b;
    if (i && inR) { fees += L * rate * dt * p.L / (p.L + L); inT++; out = null; }
    else if (i && !inR) { if (out == null) out = t; if (o.auto && t - out >= o.delay * 60) { const n = replace(L, a, b, P, o.w); if (isFinite(n.L) && n.L > 0) { a = n.a; b = n.b; L = n.L; gas += gasQ; moves++; out = null; } } }
    series.push({ time: t, pos: worthOf(L, a, b, P) + fees - gas, hold: h.x * P + h.y });
  }
  const end = series[series.length - 1], days = (c[c.length - 1].time - c[0].time) / 86400 || 1;
  return { series, days, fees, gas, moves, inRange: inT / (c.length - 1) * 100, pos: end.pos, hold: end.hold, vsHold: (end.pos - end.hold) / V * 100, perDay: (end.pos - end.hold) / V * 100 / days, total: (end.pos - V) / V * 100 };
}

/* ---------- wallet (read only: an address and its ETH balance) ---------- */
/* Wallets announce themselves (EIP-6963); window.ethereum is the fallback. The chosen one is used for everything. */
const WALLETS = new Map();
window.addEventListener('eip6963:announceProvider', e => { const d = e.detail; if (d?.info?.uuid && d.provider) WALLETS.set(d.info.uuid, d); });
window.dispatchEvent(new Event('eip6963:requestProvider'));
const eth = () => S.eth || window.ethereum || null;
const walletIcon = i => typeof i === 'string' && /^data:image\/(png|svg\+xml|jpeg|jpg|webp|gif)[;,]/i.test(i.trim()) ? i.trim() : '';
const ANON = '<svg class="av" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#d9d3de"/><circle cx="12" cy="9.300" r="4.100" fill="#fff"/><path d="M4.300 20.600a7.900 7.900 0 0 1 15.400 0A11.900 11.900 0 0 1 12 24a11.900 11.900 0 0 1-7.700-3.400Z" fill="#fff"/></svg>';
const WGLYPH = '<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#ece4ee"/><rect x="7" y="10" width="18" height="13" rx="3" fill="none" stroke="#6d5a7c" stroke-width="1.800"/><circle cx="20.500" cy="16.500" r="1.500" fill="#6d5a7c"/></svg>';
function useWallet(d) {
  S.eth = d.provider; S.wallet = d.info || null; DB.wallet = d.info?.rdns || ''; DB.off = false; save();
  if (S.eth.on && !S.eth.__lox) { S.eth.__lox = true;
    S.eth.on('accountsChanged', async a => { S.account = a?.[0] || null; S.ethBal = null; Live.st.pos = []; Live.st.loaded = false; if (S.account) await afterConnect(); paintChrome(); route(); });
    S.eth.on('chainChanged', async () => { await checkNet(); paintChrome(); route(); }); }
}
async function pickWallet() {
  window.dispatchEvent(new Event('eip6963:requestProvider')); await new Promise(r => setTimeout(r, 120));
  const list = [...WALLETS.values()];
  if (!list.length) return window.ethereum ? { provider: window.ethereum, info: null } : null;
  if (list.length === 1) return list[0];
  return new Promise(res => {
    const m = $('modal'); m.hidden = false;
    m.innerHTML = `<div class="glass dialog" role="dialog" aria-modal="true" aria-label="Choose a wallet"><h2>Choose a wallet</h2><div class="wallets">${list.map((d, i) => `<button type="button" class="walletopt" data-w="${i}">${walletIcon(d.info.icon) ? `<img src="${esc(walletIcon(d.info.icon))}" alt="" width="32" height="32">` : WGLYPH}<span>${esc(d.info.name || 'Wallet')}</span></button>`).join('')}</div><div class="acts end"><button type="button" class="btn light" data-x>Cancel</button></div></div>`;
    const done = v => { m.hidden = true; m.innerHTML = ''; res(v); };
    m.querySelectorAll('[data-w]').forEach(b => b.onclick = () => done(list[+b.dataset.w])); m.querySelector('[data-x]').onclick = () => done(undefined); m.querySelector('[data-w]').focus();
  });
}
function noWallet() {
  const m = $('modal'), mobile = /Android|iPhone|iPad/i.test(navigator.userAgent), here = location.host + location.pathname; m.hidden = false;
  m.innerHTML = `<div class="glass dialog" role="dialog" aria-modal="true" aria-label="No wallet found"><h2>No wallet found in this browser</h2><div class="dbody"><p>${mobile ? 'On a phone, open this site inside your wallet app\'s own browser. The buttons below do that.' : 'Install a wallet extension such as MetaMask or Rabby, unlock it, then reload this page.'}</p></div><div class="acts end">${mobile ? `<a class="btn light" href="https://metamask.app.link/dapp/${esc(here)}">Open in MetaMask</a><a class="btn light" href="https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(location.href)}">Open in Trust Wallet</a>` : '<a class="btn light" href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Get MetaMask</a><a class="btn light" href="https://rabby.io/" target="_blank" rel="noopener noreferrer">Get Rabby</a>'}<button type="button" class="btn dark" data-x>Close</button></div></div>`;
  m.querySelector('[data-x]').onclick = () => { m.hidden = true; m.innerHTML = ''; };
}
const chainParams = () => ({ chainId: CFG.chainHex, chainName: CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [CFG.rpcDefault], blockExplorerUrls: [CFG.explorer] });
async function onChain() { try { return parseInt(await eth().request({ method: 'eth_chainId' }), 16) === CFG.chainId; } catch { return false; } }
async function switchChain() {
  if (await onChain()) return;
  try { await eth().request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CFG.chainHex }] }); }
  catch (e) { if (e.code === 4001) throw e; await eth().request({ method: 'wallet_addEthereumChain', params: [chainParams()] }); }   // unknown chain: wallets disagree on the error code, so offer to add it
  if (!await onChain()) throw new Error('Your wallet is still on another network. Switch it to Robinhood Chain.');
}
async function checkNet() { S.netOk = S.account ? await onChain() : true; return S.netOk; }
async function afterConnect() {
  await checkNet();
  try { const [b] = await batch([['eth_getBalance', [S.account, 'latest']]]); if (b) S.ethBal = Number(BigInt(b)) / 1e18; } catch { }
  if (Live.on()) await Live.refresh().catch(() => { });
}
async function connect() {
  if (S.account) { S.account = null; S.ethBal = null; DB.wallet = ''; DB.off = true; save(); Live.st.pos = []; Live.st.loaded = false; paintChrome(); return route(); }
  const d = await pickWallet(); if (d === undefined) return; if (!d) return noWallet();
  useWallet(d);
  try {
    const acc = await eth().request({ method: 'eth_requestAccounts' }); if (!acc?.[0]) throw new Error('The wallet returned no account.');
    S.account = acc[0]; await afterConnect();
    try { await switchChain(); toast('Wallet connected on Robinhood Chain.'); } catch { }
    await checkNet();
  } catch (e) { toast(e.code === 4001 ? 'Connection request rejected.' : (e.message || 'Could not connect the wallet.'), true); }
  paintChrome(); route();
}
async function restoreWallet() {
  await new Promise(r => setTimeout(r, 150));
  if (DB.off) return;
  const d = [...WALLETS.values()].find(x => x.info?.rdns && x.info.rdns === DB.wallet) || (!WALLETS.size && window.ethereum ? { provider: window.ethereum, info: null } : null);
  if (!d) return; try { const acc = await d.provider.request({ method: 'eth_accounts' }); if (acc?.[0]) { useWallet(d); S.account = acc[0]; await afterConnect(); } } catch { }
}

/* ---------- chrome ---------- */
function paintChrome() {
  const c = $('chain'); c.className = 'chain ' + (S.live ? (S.stale ? 'warn' : 'ok') : S.live === false ? 'warn' : '');
  document.body.classList.toggle('paperon', !Live.on());
  $('chainTxt').textContent = S.live ? (S.stale ? 'Chain not answering' : 'ETH ' + usd(S.ethUsd).replace(/\.\d+$/, '') + ' · block ' + S.block.toLocaleString('en-US')) : S.live === false ? 'Sample data' : 'Connecting';
  $('walletBtn').innerHTML = S.account ? ANON + esc(short(S.account) + (S.ethBal != null ? ' · ' + S.ethBal.toFixed(3) + ' ETH' : '')) : 'Connect wallet';
  const ca = $('caBtn'), tk = CFG.token;
  if (isAddr(tk.ca)) { ca.innerHTML = `${tk.symbol ? '<b>$' + esc(tk.symbol) + '</b> ' : '<b>CA</b> '}<span>${short(tk.ca)}</span>${COPY}`; ca.dataset.copy = tk.ca; ca.title = 'Copy the contract address ' + tk.ca; ca.removeAttribute('aria-disabled'); }
  else { ca.innerHTML = '<b>CA</b> <span>soon</span>'; ca.setAttribute('aria-disabled', 'true'); ca.title = 'The contract address will be listed here once the token exists.'; delete ca.dataset.copy; }
  const dx = $('dexLink'); dx.hidden = !tk.dex; if (tk.dex) dx.href = tk.dex;
  $('walletBtn').title = S.account ? (S.wallet?.name ? S.wallet.name + ': ' : '') + S.account + '. Click to disconnect.' : '';
  const mb = $('modeBtn'); mb.textContent = Live.on() ? 'Practice with paper funds' : DB.mode === 'paper' ? 'Back to real funds' : 'Paper mode is on'; mb.className = 'modelink'; mb.title = Live.on() ? 'Real funds from your wallet. Click to go back to paper mode.' : 'Positions are simulated in this browser. Click to use real funds.';
  const n = $('notice');
  if (S.live === false) { n.hidden = false; n.innerHTML = 'Robinhood Chain did not answer, so these are sample numbers and only paper mode works. <button class="link" data-act="retry">Try again</button> <button class="link" data-act="rpc">Use another RPC</button>'; }
  else if (S.account && S.netOk === false) { n.hidden = false; n.innerHTML = `${esc(S.wallet?.name || 'Your wallet')} is not on Robinhood Chain, so it cannot sign here. <button class="link" data-act="net">Switch network</button> If it refuses, this wallet does not support Robinhood Chain (Phantom does not): connect MetaMask, Rabby or Brave Wallet instead.`; }
  else if (DB.mode === 'live' && Live.st.ok === false) { n.hidden = false; n.textContent = 'Live mode is off for now: ' + Live.st.why + ' Paper mode is shown instead.'; }
  else n.hidden = true;
  const cf = $('caFoot'); if (cf) { cf.innerHTML = ca.innerHTML; cf.title = ca.title; if (ca.dataset.copy) { cf.dataset.copy = ca.dataset.copy; cf.removeAttribute('aria-disabled'); } else cf.setAttribute('aria-disabled', 'true'); }
  const df = $('dexFoot'); if (df) { df.hidden = !tk.dex; if (tk.dex) df.href = tk.dex; }
}
const pairHtml = p => `<span class="pair"><span class="coins">${coin(p.baseSym, p.sample ? null : (p.quoteIs1 ? p.t0 : p.t1).a)}${coin(p.quoteSym, p.sample ? null : (p.quoteIs1 ? p.t1 : p.t0).a)}</span><span><b>${esc(p.baseSym)} / ${esc(p.quoteSym)}</b><small>${esc(p.venue)} · ${(p.fee * 100).toFixed(2).replace(/0$/, '')}% fee</small></span></span>`;
const hue = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 32% 62%)`; };
function bandViz(a, b, P, cls = '') {
  const lo = Math.min(a, P) / 1.0, hi = Math.max(b, P), span = (b - a) * 2.4, mid = (a + b) / 2, x0 = Math.min(mid - span / 2, lo - (b - a) * .15), x1 = Math.max(mid + span / 2, hi + (b - a) * .15), x = v => clamp((v - x0) / (x1 - x0) * 100, 1, 99);
  return `<div class="bandviz ${cls}"><span class="rng" style="left:${x(a)}%;width:${x(b) - x(a)}%"></span><span class="px ${P >= a && P <= b ? '' : 'out'}" style="left:${x(P)}%"></span><em style="left:${x(a)}%">${sig(a)}</em><em class="r" style="left:${x(b)}%">${sig(b)}</em></div>`;
}

/* ---------- views ---------- */
const V = {};
V.home = () => {
  const p = S.pools.get(CFG.pools[0][0]) || [...S.pools.values()][0];
  return `
<section class="hero">
  <div class="glow" aria-hidden="true"></div><img class="statue" src="assets/archer.webp" alt="Marble statue of Robin Hood drawing his longbow" width="1152" height="1366">
  <div class="wrap herogrid">
    <div class="herocopy">
      <h1>Liquidity that keeps its aim.</h1>
      <p class="lede">Loxley places your liquidity in a price band on Robinhood Chain. When the price leaves the band, the band is placed back against the price, without selling what you hold.</p>
      <div class="cta"><a class="btn dark" href="#/pools">Open the pools</a><a class="btn light" href="#/docs">How it works</a></div>
      <p class="papernote">Real Uniswap V3 positions, held by your own wallet. You sign every transaction.</p>
    </div>
    <div class="glass herocard" id="heroCard">${p ? heroCard(p) : ''}</div>
  </div>
</section>
<section class="steps wrap">
  <h2 data-rv>From a pool to a kept position</h2>
  <ol>
    <li data-rv="flip" style="--i:0"><span>1</span><h3>Pick a pool</h3><p>Each pool shows its price, its depth and what its liquidity earned in fees over the last day, read from the chain.</p></li>
    <li data-rv="flip" style="--i:1"><span>2</span><h3>Set a band</h3><p>A band is a price floor and ceiling. Run it over the pool's recent prices first, then deposit.</p></li>
    <li data-rv="flip" style="--i:2"><span>3</span><h3>Keep it at the price</h3><p>When the price leaves the band, it is placed against the new price with what it already holds. Nothing is swapped.</p></li>
  </ol>
</section>
<section class="wrap depth">
  <div class="depthcopy" data-rv>
    <h2>The same money, deeper where the price is</h2>
    <p>Spread over every price, most liquidity sits where nothing trades. A band stacks it around the price, so each trade passing through pays you more. The narrower the band, the taller the stack, and the sooner the price can walk off it.</p>
    <div class="seg" role="group" aria-label="Band width"><button type="button" data-depth="0">Every price</button><button type="button" data-depth="30">30% band</button><button type="button" data-depth="10">10% band</button><button type="button" data-depth="3">3% band</button></div>
    <p class="depthnum"><b id="depthX">1×</b> <span id="depthT"></span></p>
  </div>
  <div class="scene" data-rv aria-hidden="true"><div class="floor" id="floor"></div></div>
</section>
<section class="wrap facts">
  <div data-rv style="--i:0"><div class="glass fact" data-tilt><h3>A move costs gas, and only gas</h3><p>Most managers sell half of your position at every rebalance, which turns a paper loss into a real one. Loxley places what you already hold beside the price and waits for it to come back.</p></div></div>
  <div data-rv style="--i:1"><div class="glass fact" data-tilt><h3>Fees counted from the chain</h3><p>Earnings are measured from the pool's own fee counters, block by block, for the share of liquidity your band holds. They are not a projected APR.</p></div></div>
  <div data-rv style="--i:2"><div class="glass fact" data-tilt><h3>Your wallet keeps the position</h3><p>In live mode a position is a standard Uniswap V3 position held by your own wallet. Loxley has no contract that could hold your funds, and you sign every move.</p></div></div>
</section>
<section class="wrap risk" data-rv>
  <h2>What a band does not protect you from</h2>
  <p>Providing liquidity is market making. It can lose to simply holding the two tokens when the price trends one way, and automation does not change that. Try a band on past prices before you trust it with money. <a href="#/docs">Read the risks</a></p>
</section>`;
};
function heroCard(p) {
  const w = S.heroW, { a, b } = edges(p.P, w);
  return `<div class="cardtop">${pairHtml(p)}<span class="pill ${p.sample ? 'paper' : 'live'}">${p.sample ? 'Sample' : 'Live'}</span></div>
  <div class="bigpx"><span data-live="heroPx">${sig(p.P)}</span><small>${esc(p.quoteSym)} per ${esc(p.baseSym)}</small></div>
  ${bandViz(a, b, p.P)}
  <label class="slider">Band width <output>${w}%</output><input type="range" id="heroW" min="0.5" max="40" step="0.5" value="${w}" aria-label="Band width in percent"></label>
  <dl class="mini"><div><dt>Depth against full range</dt><dd>${depth(w).toFixed(0)}×</dd></div><div><dt>One keeper move today</dt><dd>${usd(moveCostEth() * (S.ethUsd || 0))}</dd></div></dl>
  <a class="btn dark wide" href="#/pool/${p.id}?w=${w}">Try this band</a>`;
}
V.pools = () => {
  const q = lc(S.q || ''), rows = [...S.pools.values()].filter(p => !q || lc(p.baseSym + p.quoteSym + p.id).includes(q)).sort((x, y) => (tvlUsd(y) || 0) - (tvlUsd(x) || 0));
  return `<section class="wrap page">
  <div class="pagehead"><div><h1>Pools</h1><p>Uniswap V3 pools on Robinhood Chain, priced against USDG or WETH. Fee figures are what the pool's liquidity earned over the last ${rows[0]?.rateHours || 24} hours.</p></div>
  <input class="search" id="q" type="search" placeholder="Search a ticker or address" value="${esc(S.q || '')}" aria-label="Search pools"></div>
  <div class="glass tablewrap"><table class="tbl"><thead><tr><th>Pool</th><th class="n">Price</th><th class="n">Depth</th><th class="n">Volume, 24 h</th><th class="n">Fee income, yearly rate</th><th></th></tr></thead><tbody>
  ${rows.map(p => `<tr data-go="#/pool/${p.id}"><td>${pairHtml(p)}</td><td class="n">${sig(p.P)} <small>${esc(p.quoteSym)}</small></td><td class="n">${usd(tvlUsd(p))}</td><td class="n">${volUsd(p) == null ? '—' : '≈ ' + usd(volUsd(p))}</td><td class="n">${feeApr(p) == null ? '—' : feeApr(p).toFixed(1) + '%'}</td><td class="n"><a class="btn light sm" href="#/pool/${p.id}">Open</a></td></tr>`).join('') || `<tr><td colspan="6" class="empty">No pool matches “${esc(S.q)}”. Paste its address below to add it.</td></tr>`}
  </tbody></table></div>
  <p class="hint">Fee income is before impermanent loss and gas, spread over all of the pool's liquidity. A band earns more per dollar while the price is inside it and nothing outside.</p>
  <form class="glass addpool" id="addPool"><div><h3>Add a pool</h3><p>Paste the address of any Uniswap V3 pool on Robinhood Chain that trades against USDG or WETH. Loxley reads it from the chain; nobody has reviewed it.</p></div><input name="addr" placeholder="0x… pool address" autocomplete="off" spellcheck="false" aria-label="Pool address"><button class="btn dark">Add pool</button></form>
</section>`;
};
V.pool = (id, qs) => {
  const p = S.pools.get(lc(id)); if (!p) return `<section class="wrap page"><h1>Pool not found</h1><p>This address is not in your list. <a href="#/pools">Back to the pools</a></p></section>`;
  if (!p.candles) { loadHistory(p).then(() => S.route === 'pool/' + p.id && route()); return `<section class="wrap page"><a class="back" href="#/pools">All pools</a><p class="loading">Reading this pool's recent prices…</p></section>`; }
  const F = S.form && S.form.pool === p.id ? S.form : (S.form = { pool: p.id, w: +new URLSearchParams(qs).get('w') || bandsFor(p)[1].w, delay: bandsFor(p)[1].d, auto: true, compound: true, amount: p.quoteSym === 'USDG' ? 1000 : 0.5, stop: '' });
  const bands = bandsFor(p), { a, b } = edges(p.P, F.w), V0 = +F.amount > 0 ? +F.amount : (p.quoteSym === 'USDG' ? 1000 : 0.5), hasH = p.candles.length >= 12, sim = hasH ? simulate(p, p.candles, { w: F.w, delay: F.delay, auto: F.auto, V: V0 }) : null;
  S.sim = sim; const bal = DB.bal[p.quoteSym] || 0, cost = moveCostEth(), qU = quoteUsd(p);
  const amtErr = !(+F.amount > 0) ? 'Enter an amount, like 250.' : +F.amount > bal ? `You have ${sig(bal)} paper ${p.quoteSym}.` : '';
  const stopErr = F.stop !== '' && !(+F.stop > 0 && +F.stop < a) ? `A stop sits under the band: below ${sig(a)}.` : '';
  return `<section class="wrap page">
  <a class="back" href="#/pools">All pools</a>
  <div class="pagehead"><div>${pairHtml(p)}${p.sample ? '' : `<div class="chips">${chip('Pool', p.id)}${chip(p.baseSym, (p.quoteIs1 ? p.t0 : p.t1).a)}${chip(p.quoteSym, (p.quoteIs1 ? p.t1 : p.t0).a)}</div>`}<div class="bigpx"><span data-live="px">${sig(p.P)}</span><small>${esc(p.quoteSym)} per ${esc(p.baseSym)}</small></div></div>
    <dl class="stats"><div><dt>Depth</dt><dd>${usd(tvlUsd(p))}</dd></div><div><dt>Volume, 24 h</dt><dd>${volUsd(p) == null ? '—' : '≈ ' + usd(volUsd(p))}</dd></div><div><dt>Fee income, yearly rate</dt><dd>${feeApr(p) == null ? '—' : feeApr(p).toFixed(1) + '%'}</dd></div></dl></div>
  <div class="poolgrid">
    <div class="col">
      ${hasH ? `      <div class="glass panel"><div class="panelhead"><h2>Price and your band</h2><span class="tag">${p.hist === 'chain' ? 'Last ' + (sim.days >= 2 ? Math.round(sim.days) + ' days' : Math.round(sim.days * 24) + ' hours') + ', read from the pool' : p.hist === 'real' ? 'Last ' + Math.round(sim.days) + ' days' : 'Sample prices'}</span></div><div class="chart" id="pxChart"></div></div>
      <div class="glass panel"><div class="panelhead"><h2>This band on past prices</h2><span class="tag">${sig(V0)} ${esc(p.quoteSym)} over ${sim.days.toFixed(1)} days</span></div>
        <dl class="simgrid">
          <div class="lead"><dt>Against holding</dt><dd class="${sign(sim.vsHold)}">${pct(sim.vsHold)}</dd><small>${pct(sim.perDay, 3)} a day</small></div>
          <div><dt>Fees earned</dt><dd>${sig(sim.fees)} <small>${esc(p.quoteSym)}</small></dd></div>
          <div><dt>Time in range</dt><dd>${sim.inRange.toFixed(0)}%</dd></div>
          <div><dt>Keeper moves</dt><dd>${sim.moves}</dd></div>
          <div><dt>Gas paid</dt><dd>${usd(sim.gas * (qU || 0))}</dd></div>
        </dl>
        <div class="chart short" id="simChart"></div>
        <p class="hint">Dark line: the band with its fees, after gas. Pale line: holding the same tokens. Fees use the pool's fee rate of the last ${p.rateHours || 24} hours for the whole period${feeRate(p) == null ? ' (not readable just now, so fees show as zero)' : ''}. The past does not predict the next week.</p>
      </div>
    ` : `<div class="glass panel"><h2>Price history</h2><p class="hint">This pool's past prices could not be read just now, so there is no chart and no simulation. Nothing is estimated in their place. The page tries again in a minute; the current price, depth and fees above are live.</p></div>`}
    </div>
    <form class="glass panel deposit" id="dep" novalidate>
      <h2>Open a position</h2>
      <fieldset class="bands"><legend>Band</legend>${bands.map(x => `<button type="button" class="band ${F.w === x.w ? 'on' : ''}" data-band="${x.w}" data-delay="${x.d}"><b>${x.k}</b><span>${x.w}% wide</span><small>${depth(x.w).toFixed(0)}× depth</small></button>`).join('')}</fieldset>
      <label class="field">Your own width, %<input name="w" inputmode="decimal" value="${F.w}" aria-describedby="wHelp"></label>
      <p class="help" id="wHelp">${sig(a)} to ${sig(b)} ${esc(p.quoteSym)}. Narrow earns more per dollar and leaves the range sooner.</p>
      ${bandViz(a, b, p.P)}
      ${Live.on() ? Live.form(p, F) : `      <label class="field">Wait before moving<select name="delay">${[0, 5, 15, 60, 240, 1440].map(m => `<option value="${m}" ${F.delay === m ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="auto" ${F.auto ? 'checked' : ''}> Let the keeper move the band</label>
      <label class="check"><input type="checkbox" name="compound" ${F.compound ? 'checked' : ''}> Add earned fees back at each move</label>
      <label class="field">Stop price, optional<input name="stop" inputmode="decimal" value="${esc(F.stop)}" placeholder="no stop"></label>
      <p class="help ${stopErr ? 'err' : ''}">${stopErr || `If the price falls to it, the position closes into ${esc(p.quoteSym)}.`}</p>
      <label class="field">Amount, ${esc(p.quoteSym)}<input name="amount" inputmode="decimal" value="${esc(F.amount)}"></label>
      <p class="help ${amtErr && F.touched ? 'err' : ''}">${amtErr && F.touched ? amtErr : `Paper balance: ${sig(bal)} ${esc(p.quoteSym)}${qU && +F.amount > 0 ? ' · about ' + usd(F.amount * qU) : ''}. Half is counted as ${esc(p.baseSym)} at the pool price.`}</p>
      ${DB.tank < cost * 3 ? `<p class="warn">The gas tank holds ${sig(DB.tank)} ETH, less than three keeper moves (${sig(cost * 3)} ETH). <a href="#/dashboard">Top up the tank</a> or the keeper cannot look after this position.</p>` : ''}
      <button class="btn dark wide" ${amtErr || stopErr ? 'aria-disabled="true"' : ''}>Open paper position</button>
      <p class="fine">Nothing is signed and no funds move. One keeper move costs about ${usd(cost * (S.ethUsd || 0))} at today's gas price.</p>
`}
    </form>
  </div></section>`;
};
function posCard(pos) {
  const p = poolOf(pos); if (!p) return `<article class="glass pos"><h3>${esc(pos.pair)}</h3><p class="hint">This pool is not readable right now, so the position is not updated. It is kept as it was.</p></article>`;
  const P = p.P, inR = P >= pos.a && P <= pos.b, w = posWorth(pos, P), f = posFees(pos, P), hold = pos.hx * P + pos.hy, gasQ = pos.gas * (S.ethUsd || 0) / (quoteUsd(p) || 1), net = w + f + pos.paid - pos.putIn - gasQ, am = amounts(pos.L, pos.a, pos.b, P), share = w > 0 ? am.x * P / w * 100 : 0;
  const left = pos.outSince ? pos.delay * 60000 - (Date.now() - pos.outSince) : 0;
  const st = inR ? ['in', 'In range'] : pos.paused ? ['bad', 'Keeper paused: tank empty'] : !pos.auto ? ['out', 'Out of range, manual'] : ['out', left > 0 ? 'Out of range, moving in ' + dur(Math.ceil(left / 60000)) : 'Out of range, moving'];
  return `<article class="glass pos" data-pos="${pos.id}">
    <div class="cardtop">${pairHtml(p)}<span class="pill st-${st[0]}">${st[1]}</span></div>
    ${bandViz(pos.a, pos.b, P)}
    <dl class="posgrid">
      <div><dt>Worth now</dt><dd>${sig(w)} <small>${esc(p.quoteSym)}</small></dd><small>${share.toFixed(0)}% ${esc(p.baseSym)} / ${(100 - share).toFixed(0)}% ${esc(p.quoteSym)}</small></div>
      <div><dt>Put in</dt><dd>${sig(pos.putIn)} <small>${esc(p.quoteSym)}</small></dd><small>${ago(pos.opened)}</small></div>
      <div><dt>Fees earned</dt><dd>${sig(f + pos.paid + (pos.cmp || 0), 3)} <small>${esc(p.quoteSym)}</small></dd><small>${sig(f, 3)} unclaimed</small></div>
      <div><dt>Net result</dt><dd class="${sign(net)}">${net >= 0 ? '+' : '−'}${sig(Math.abs(net), 3)} <small>${esc(p.quoteSym)}</small></dd><small>${pct((w + f + pos.paid - gasQ - hold) / pos.putIn * 100)} against holding</small></div>
      <div><dt>Keeper</dt><dd>${pos.moves} <small>${pos.moves === 1 ? 'move' : 'moves'}</small></dd><small>${sig(pos.gas)} ETH gas</small></div>
      <div><dt>Rules</dt><dd>${pos.w}% <small>wide</small></dd><small>${pos.auto ? 'moves after ' + dur(pos.delay) : 'manual'}${pos.stop ? ', stop ' + sig(pos.stop) : ''}</small></div>
    </dl>
    <div class="acts"><button class="btn light sm" data-act="move" ${inR ? 'aria-disabled="true" title="The band still holds the price"' : ''}>Move band now</button><button class="btn light sm" data-act="edit">Edit rules</button><button class="btn light sm" data-act="add">Add funds</button><button class="btn light sm" data-act="claim" ${f > 0 ? '' : 'aria-disabled="true"'}>Claim fees</button><button class="btn ghost sm" data-act="close">Close position</button></div>
  </article>`;
}
V.dashboard = () => {
  if (Live.on()) return Live.dashboard();
  const cost = moveCostEth(), tot = DB.positions.reduce((s, pos) => { const p = poolOf(pos); return p && quoteUsd(p) ? s + (posWorth(pos, p.P) + posFees(pos, p.P)) * quoteUsd(p) : s; }, 0);
  return `<section class="wrap page">
  <div class="pagehead"><div><h1>Dashboard</h1><p>Paper positions kept in this browser. The keeper runs while this tab is open; fees for the time it was closed are counted when the band held the price at both ends.</p></div>
    <dl class="stats"><div><dt>In positions</dt><dd data-live="tot">${usd(tot)}</dd></div><div><dt>Paper balance</dt><dd>${sig(DB.bal.USDG)} <small>USDG</small></dd><small>${sig(DB.bal.WETH)} WETH · ${sig(DB.bal.ETH)} ETH</small></div></dl></div>
  <div class="glass tank ${DB.tank < cost ? 'low' : ''}">
    <div><h2>Gas tank</h2><p>Every keeper move is paid from this tank. It holds <b>${sig(DB.tank)} ETH</b>, enough for about <b>${cost ? Math.floor(DB.tank / cost) : 0}</b> moves at today's gas price (${sig(cost)} ETH each).${DB.tank < cost ? ' The keeper is paused until you top it up; nothing is sold.' : ''}</p></div>
    <div class="acts"><button class="btn dark sm" data-act="tankIn">Top up</button><button class="btn light sm" data-act="tankOut" ${DB.tank > 0 ? '' : 'aria-disabled="true"'}>Withdraw</button></div>
  </div>
  <h2 class="sub">Open positions</h2>
  <div class="posgridwrap">${DB.positions.map(posCard).join('') || `<div class="glass emptycard"><p>No position yet. Pick a pool, try a band on its past prices, then open one with paper funds.</p><a class="btn dark" href="#/pools">Open the pools</a></div>`}</div>
  ${DB.closed.length ? `<h2 class="sub">Closed positions</h2><div class="glass tablewrap"><table class="tbl"><thead><tr><th>Pool</th><th>Opened</th><th>Closed</th><th class="n">Put in</th><th class="n">Got back</th><th class="n">Result</th><th>Reason</th></tr></thead><tbody>${DB.closed.map(c => `<tr><td><b>${esc(c.pair)}</b></td><td>${new Date(c.opened).toLocaleDateString()}</td><td>${new Date(c.closed).toLocaleDateString()}</td><td class="n">${sig(c.putIn)} ${esc(c.quote)}</td><td class="n">${sig(c.got)} ${esc(c.quote)}</td><td class="n ${sign(c.got - c.putIn)}">${pct((c.got - c.putIn) / c.putIn * 100)}</td><td>${esc(c.why)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="subrow"><h2 class="sub">Activity</h2><div class="acts"><button class="btn light sm" data-act="csv" ${DB.log.length ? '' : 'aria-disabled="true"'}>Download CSV</button><button class="btn ghost sm" data-act="reset">Reset paper account</button></div></div>
  <div class="glass tablewrap"><table class="tbl log"><tbody>${DB.log.slice(0, 40).map(l => `<tr><td class="when">${ago(l.t)}</td><td><b>${esc(l.pair || '')}</b></td><td>${esc(l.what)}</td><td class="dim">${esc(l.detail || '')}</td></tr>`).join('') || '<tr><td class="empty">Nothing has happened yet. Keeper moves, claims and closes are listed here.</td></tr>'}</tbody></table></div>
</section>`;
};
V.docs = () => `<section class="wrap page docs">
  <aside><nav aria-label="Docs"><a href="#/docs" data-jump="d-start">Start here</a><a data-jump="d-band" href="#/docs">Bands</a><a data-jump="d-keeper" href="#/docs">The keeper</a><a data-jump="d-fees" href="#/docs">Fees and gas</a><a data-jump="d-paper" href="#/docs">Live and paper</a><a data-jump="d-risk" href="#/docs">Risks</a></nav></aside>
  <article>
    <h1>How Loxley works</h1>
    <p class="lede">Everything below describes what this version does today. Where something is planned and not built, it says so.</p>
    <h2 id="d-start">Start here</h2>
    <p>Loxley puts liquidity in a price band of a Uniswap V3 pool on Robinhood Chain, and a keeper moves the band when the price leaves it. You pick the pool, the width of the band and how long the keeper waits. The position stays yours and you can close it at any time.</p>
    <ol><li><b>Look first.</b> The pools page lists each pool's price, depth and the fees its liquidity earned over the last day.</li><li><b>Try it on the past.</b> Every pool page runs your band over the pool's recent prices and shows the result against holding.</li><li><b>Fill the gas tank.</b> Keeper moves are paid from it.</li><li><b>Open a position.</b> Deposit one token; half is counted as the other token at the pool price.</li><li><b>Watch it.</b> The dashboard shows worth, fees, keeper moves and gas for each position.</li></ol>
    <h2 id="d-band">Bands, and why width is the decision</h2>
    <p>A band is a price floor and ceiling. Inside it you hold both tokens and every trade passing through pays you a fee. Outside it you hold one token, whichever the market moved away from, and earn nothing until the price returns or the band is moved.</p>
    <p>The same money in a narrower band is deeper: a 2% band is about ${depth(2).toFixed(0)} times deeper than the same money spread over every price, a 10% band about ${depth(10).toFixed(0)} times. Deeper earns more per dollar and leaves the range sooner. The three suggested bands on a pool page are sized from how much that pool's price has moved per day.</p>
    <h2 id="d-keeper">The keeper does not swap</h2>
    <p>Most liquidity managers rebalance: they withdraw, sell about half of what came out and open a new band around the new price. That sale turns an unrealised loss into a real one, every time.</p>
    <p>Loxley's keeper places what the position already holds beside the current price. If the price rose above the band you hold only the quote token, so the new band sits just under the price. If it fell, you hold only the base token and the new band sits just above. The band starts earning again as soon as the price moves back into it. The cost of that choice: if the price keeps running the same way, the band waits, and the keeper moves it again after the delay.</p>
    <p>A delay keeps the keeper from chasing a wick. A stop price, if you set one, is the one case where the position is sold: it closes into the quote token.</p>
    <h2 id="d-fees">Fees and gas</h2>
    <p>Fee earnings are computed from the pool's fee-growth counters on the chain, for the liquidity your band holds, only while the price is inside the band. Your own liquidity is counted as added to the pool's, so a large deposit in a thin pool earns a smaller share per dollar.</p>
    <p>Each keeper move is charged to your gas tank at the chain's current gas price for ${CFG.moveGas.toLocaleString('en-US')} gas. When the tank is empty the keeper pauses. Nothing is lost or sold; the band stops moving until you top up.</p>
    <p>This version charges no protocol fee.</p>
    <h2 id="d-paper">Paper mode and live mode</h2>
    <p>Loxley opens in live mode. The switch in the header changes to paper mode for practice. Both read the same pools, prices, depth and fee counters from Robinhood Chain.</p>
    <table class="tbl plain"><tbody><tr><th>Paper mode</th><td>Deposits, positions, the keeper and the gas tank are simulated in this browser with paper funds. The keeper moves bands on its own while the tab is open. Nothing is signed.</td></tr><tr><th>Live mode</th><td>Positions are real Uniswap V3 positions held by your wallet, opened through Uniswap's position manager. Loxley has no contract of its own and never holds your funds. You sign every transaction and pay its gas.</td></tr><tr><th>Moves in live mode</th><td>There is no keeper contract yet, so a move is not automatic. This page watches each band while it is open, tells you when the price has left it, and prepares the move: withdraw the old band, then deposit what it held into a new band against the price. You sign each step.</td></tr><tr><th>What live mode needs</th><td>Both tokens of the pool in the amounts the band asks for, and ETH for gas. When one is missing, Loxley offers to swap for it in the same pool through Uniswap's router, and to wrap ETH into WETH. A stop price and automatic compounding are paper only for now.</td></tr><tr><th>Checked before any transaction</th><td>The position manager must report the expected WETH, and each pool must come from the same factory as the position manager. A pool that fails the check stays paper only.</td></tr><tr><th>Price history</th><td>Past candles for the chart and the simulator come from a price-history service. When it has none for a pool the page says so and uses a synthetic path.</td></tr></tbody></table>
    <p>Live mode has not been tested with real funds. Start with a small amount and check the first position on the explorer.</p>
    <h2 id="d-risk">Risks</h2>
    <p>Concentrated liquidity is a trade and it can lose to holding the two tokens. In a one-way move a band ends up entirely in the token that fell. Thin pools can be pushed to a price by one trader. Tokenized stocks trade around the clock here while their home market is closed. Smart contracts can have bugs.</p>
    <p>Loxley is software, not an adviser. Paper and simulator results come from a model that assumes your trades do not move the price and that entering costs nothing; a real position would do slightly worse.</p>
    <p class="fine">Independent project. Not affiliated with Robinhood Markets, Inc.</p>
  </article></section>`;

/* ---------- charts ---------- */
function chartBase(el, h) {
  const c = LightweightCharts.createChart(el, { height: h, autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#6d6478', fontFamily: 'Inter, system-ui, sans-serif', fontSize: 11 }, grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(109,90,124,.10)' } }, rightPriceScale: { borderVisible: false, scaleMargins: { top: .14, bottom: .14 } }, timeScale: { borderVisible: false, timeVisible: true }, crosshair: { mode: 0 }, handleScroll: false, handleScale: false });
  S.charts.push(c); return c;
}
function drawCharts(p) {
  const prec = clamp(Math.ceil(-Math.log10(p.P)) + 4, 2, 12), fmt = { type: 'price', precision: prec, minMove: +(10 ** -prec).toFixed(prec) };
  const a = $('pxChart'), b = $('simChart'); if (!a || !window.LightweightCharts || !S.sim) return;
  const c1 = chartBase(a, 280), s1 = c1.addCandlestickSeries({ upColor: '#4f8a66', downColor: '#b9647a', wickUpColor: '#4f8a66', wickDownColor: '#b9647a', borderVisible: false, priceFormat: fmt });
  s1.setData(p.candles); const e = edges(p.P, S.form.w);
  for (const [v, t] of [[e.b, 'Ceiling'], [e.a, 'Floor']]) s1.createPriceLine({ price: v, color: '#3f7355', lineWidth: 1, lineStyle: 2, title: t });
  if (+S.form.stop > 0) s1.createPriceLine({ price: +S.form.stop, color: '#b4526a', lineWidth: 1, lineStyle: 0, title: 'Stop' });
  c1.timeScale().fitContent();
  const c2 = chartBase(b, 170), hold = c2.addLineSeries({ color: '#bfaec8', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: fmt }), pos = c2.addLineSeries({ color: '#28252d', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: fmt });
  hold.setData(S.sim.series.map(x => ({ time: x.time, value: x.hold }))); pos.setData(S.sim.series.map(x => ({ time: x.time, value: x.pos }))); c2.timeScale().fitContent();
}

/* ---------- router ---------- */
function route() {
  if (!S.ready) return;
  const [path, qs] = (location.hash.replace(/^#\/?/, '') || 'home').split('?'), [name, arg] = path.split('/');
  const view = V[name] ? name : 'home'; S.route = arg ? view + '/' + lc(arg) : view;
  S.charts.forEach(c => c.remove()); S.charts = [];
  const keep = document.activeElement?.name && document.activeElement.form?.id === 'dep' ? [document.activeElement.name, document.activeElement.selectionStart] : null;
  $('view').innerHTML = V[view](arg, qs);
  document.body.dataset.view = view;
  if (typeof FX !== 'undefined') FX.mount(view);
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (view === 'pool' ? 'pools' : view)));
  if (view === 'pool' && S.pools.get(lc(arg))?.candles?.length >= 12) { drawCharts(S.pools.get(lc(arg))); if (keep) { const el = $('dep')?.elements[keep[0]]; if (el) { el.focus(); try { el.setSelectionRange(keep[1], keep[1]); } catch { } } } }
}
function paintLive() {
  const v = document.body.dataset.view, set = (k, t) => document.querySelectorAll(`[data-live="${k}"]`).forEach(e => e.textContent = t);
  if ($('modal') && !$('modal').hidden) return;
  if (v === 'home') { const p = S.pools.get(CFG.pools[0][0]) || [...S.pools.values()][0]; if (p && document.activeElement?.id !== 'heroW') $('heroCard').innerHTML = heroCard(p); }
  else if (v === 'pool') { const p = S.pools.get(S.route.split('/')[1]); if (p) set('px', sig(p.P)); }
  else if (v === 'dashboard') route();
  else if (v === 'pools' && document.activeElement?.id !== 'q') route();
}

/* ---------- dialogs ---------- */
function ask({ title, body, field, ok, danger }) {
  return new Promise(res => {
    const m = $('modal'); m.hidden = false;
    m.innerHTML = `<form class="glass dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2><div class="dbody">${body || ''}</div>${field ? `<label class="field">${esc(field.label)}<input name="v" inputmode="decimal" value="${esc(field.value ?? '')}" autocomplete="off"></label><p class="help" id="dErr">${esc(field.help || '')}</p>` : ''}<div class="acts end"><button type="button" class="btn light" data-x>Cancel</button><button class="btn ${danger ? 'danger' : 'dark'}">${esc(ok)}</button></div></form>`;
    const f = m.firstChild, done = v => { m.hidden = true; m.innerHTML = ''; res(v); };
    f.querySelector('input,select')?.focus(); if (!field) f.querySelector('.acts .btn:last-child').focus();
    f.onsubmit = e => { e.preventDefault(); if (!field) return done(Object.fromEntries(new FormData(f)) || true); const v = +f.v.value, err = field.check(v); if (err) { $('dErr').textContent = err; $('dErr').classList.add('err'); return; } done(v); };
    f.querySelector('[data-x]').onclick = () => done(null); m.onclick = e => { if (e.target === m) done(null); };
    f.onkeydown = e => { if (e.key === 'Escape') done(null); };
  });
}
const num = v => isFinite(v) && v > 0;
const ACT = {
  async tankIn() { const v = await ask({ title: 'Top up the gas tank', field: { label: 'Amount, ETH', value: Math.min(DB.bal.ETH, 0.05) || '', help: `Paper balance: ${sig(DB.bal.ETH)} ETH. Only you can take it back.`, check: v => !num(v) ? 'Enter an amount, like 0.05.' : v > DB.bal.ETH ? `You have ${sig(DB.bal.ETH)} paper ETH.` : '' }, ok: 'Top up' }); if (v) { DB.bal.ETH -= v; DB.tank += v; logEv(0, 'Gas tank', 'Topped up', sig(v) + ' ETH'); toast('Topped up ' + sig(v) + ' ETH'); } },
  async tankOut() { const v = await ask({ title: 'Withdraw from the gas tank', field: { label: 'Amount, ETH', value: +DB.tank.toFixed(6), help: `The tank holds ${sig(DB.tank)} ETH.`, check: v => !num(v) ? 'Enter an amount, like 0.05.' : v > DB.tank + 1e-12 ? `The tank holds ${sig(DB.tank)} ETH.` : '' }, ok: 'Withdraw' }); if (v) { const x = Math.min(v, DB.tank); DB.tank -= x; DB.bal.ETH += x; logEv(0, 'Gas tank', 'Withdrawn', sig(x) + ' ETH'); toast('Withdrew ' + sig(x) + ' ETH'); } },
  move(pos) { const p = poolOf(pos); if (p.P >= pos.a && p.P <= pos.b) return toast('The band still holds the price. A move is only possible once the price leaves it.', true); if (!movePos(pos, 'you')) toast('The gas tank cannot pay for this move. Top it up first.', true); else toast('Band moved'); },
  claim(pos) { const p = poolOf(pos), f = posFees(pos, p.P); if (!(f > 0)) return; DB.bal[p.quoteSym] += f; pos.paid += f; pos.fb = 0; pos.fq = 0; logEv(pos.id, pos.pair, 'Fees claimed', sig(f, 3) + ' ' + p.quoteSym); toast('Claimed ' + sig(f, 3) + ' ' + p.quoteSym); },
  async add(pos) { const p = poolOf(pos), bal = DB.bal[p.quoteSym] || 0; const v = await ask({ title: 'Add funds to ' + pos.pair, field: { label: 'Amount, ' + p.quoteSym, help: `Paper balance: ${sig(bal)} ${p.quoteSym}. Added in the band's current mix.`, check: v => !num(v) ? 'Enter an amount, like 250.' : v > bal ? `You have ${sig(bal)} paper ${p.quoteSym}.` : '' }, ok: 'Add funds' }); if (!v) return; const w = posWorth(pos, p.P), k = v / w, am = amounts(pos.L, pos.a, pos.b, p.P); pos.L *= 1 + k; pos.hx += am.x * k; pos.hy += am.y * k; pos.putIn += v; DB.bal[p.quoteSym] -= v; logEv(pos.id, pos.pair, 'Funds added', sig(v) + ' ' + p.quoteSym); toast('Added ' + sig(v) + ' ' + p.quoteSym); },
  async edit(pos) {
    const r = await ask({ title: 'Rules for ' + pos.pair, body: `<label class="field">Width, %<input name="w" inputmode="decimal" value="${pos.w}"></label><label class="field">Wait before moving<select name="delay">${[0, 5, 15, 60, 240, 1440].map(m => `<option value="${m}" ${pos.delay === m ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="auto" ${pos.auto ? 'checked' : ''}> Let the keeper move the band</label><label class="check"><input type="checkbox" name="compound" ${pos.compound ? 'checked' : ''}> Add earned fees back at each move</label><label class="field">Stop price, optional<input name="stop" inputmode="decimal" value="${pos.stop || ''}" placeholder="no stop"></label><p class="help">A new width applies at the next move. It does not move the band now.</p>`, ok: 'Save rules' });
    if (!r) return; const w = +r.w; if (!(w >= .2 && w <= 100)) return toast('Width must be between 0.2% and 100%. Nothing was saved.', true);
    const stop = r.stop === '' ? null : +r.stop; if (stop != null && !(stop > 0 && stop < pos.a)) return toast('A stop sits under the band. Nothing was saved.', true);
    Object.assign(pos, { w, delay: +r.delay, auto: !!r.auto, compound: !!r.compound, stop }); logEv(pos.id, pos.pair, 'Rules changed', `${w}% wide, ${pos.auto ? 'moves after ' + dur(pos.delay) : 'manual'}`); toast('Rules saved');
  },
  async close(pos) { const p = poolOf(pos), out = posWorth(pos, p.P) + posFees(pos, p.P); if (await ask({ title: 'Close ' + pos.pair + '?', body: `<p>The position and its unclaimed fees return to your paper balance as about <b>${sig(out)} ${esc(p.quoteSym)}</b>, counted at the pool price.</p>`, ok: 'Close position', danger: true })) { closePos(pos, 'Closed by you'); toast('Position closed'); } },
  csv() { const rows = [['time', 'pool', 'event', 'detail'], ...DB.log.map(l => [new Date(l.t).toISOString(), l.pair || '', l.what, l.detail || ''])]; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n')], { type: 'text/csv' })); a.download = 'loxley-activity.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); },
  async reset() { if (await ask({ title: 'Reset the paper account?', body: '<p>All paper positions, balances and activity in this browser are erased and the starting balances return. This cannot be undone.</p>', ok: 'Reset account', danger: true })) { const keep = { custom: DB.custom, rpc: DB.rpc }; DB = Object.assign(fresh(), keep); toast('Paper account reset'); } },
  retry() { location.reload(); },
  async net() { try { await switchChain(); toast('Wallet switched to Robinhood Chain.'); } catch (e) { toast(e.code === 4001 ? 'Network switch rejected.' : 'This wallet could not switch to Robinhood Chain. Use MetaMask, Rabby or Brave Wallet.', true); } await checkNet(); paintChrome(); },
  connect() { return connect(); },
  wrap() { return Live.wrap(); },
  lswap() { return Live.getMissing(S.pools.get(S.form.pool), S.form); }, ladd(_, x) { return Live.add(x); },
  lmove(_, x) { return Live.move(x); }, lclaim(_, x) { return Live.claim(x); }, lclose(_, x) { return Live.close(x); },
  async mode() { await Live.setMode(Live.on() ? 'paper' : 'live'); paintChrome(); },
  async rpc() { const m = $('modal'); m.hidden = false; m.innerHTML = `<form class="glass dialog"><h2>RPC endpoint</h2><label class="field">Robinhood Chain RPC URL<input name="u" value="${esc(rpcUrl())}" spellcheck="false"></label><p class="help">Saved in this browser. Leave empty for the public endpoint.</p><div class="acts end"><button type="button" class="btn light" data-x>Cancel</button><button class="btn dark">Save and reload</button></div></form>`; const f = m.firstChild; f.u.focus(); f.querySelector('[data-x]').onclick = () => { m.hidden = true; }; f.onsubmit = e => { e.preventDefault(); const u = f.u.value.trim(); if (u && !/^https:\/\//.test(u)) return toast('The URL must start with https://', true); DB.rpc = u === CFG.rpcDefault ? '' : u; save(); location.reload(); }; },
};

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const cp = e.target.closest('[data-copy]'); if (cp) { e.preventDefault(); await copyText(cp.dataset.copy); cp.classList.add('copied'); toast('Copied ' + cp.dataset.copy); setTimeout(() => cp.classList.remove('copied'), 1400); return; }
  if (e.target.closest('.ca[aria-disabled=true]')) return toast('The contract address is not listed yet.');
  const b = e.target.closest('[data-act]');
  if (b) { e.preventDefault(); if (b.getAttribute('aria-disabled') === 'true' && b.dataset.act !== 'move') return; const card = b.closest('[data-pos]'), pos = card && DB.positions.find(x => x.id === +card.dataset.pos); if (card && !pos) return; const lc0 = b.closest('[data-lpos]'), lpos = lc0 && Live.st.pos.find(x => x.id === lc0.dataset.lpos); if (lc0 && !lpos) return; if (S.busy) return; S.busy = true; try { await ACT[b.dataset.act](pos, lpos); } finally { S.busy = false; } save(); if (['dashboard', 'pool'].includes(document.body.dataset.view) || b.dataset.act === 'mode') route(); return; }
  const band = e.target.closest('[data-band]'); if (band) { S.form.w = +band.dataset.band; S.form.delay = +band.dataset.delay; return route(); }
  const j = e.target.closest('[data-jump]'); if (j) { e.preventDefault(); return $(j.dataset.jump)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
  const row = e.target.closest('tr[data-go]'); if (row && !e.target.closest('a,button')) location.hash = row.dataset.go;
  if (e.target.closest('#walletBtn')) connect();
  if (e.target.closest('#menuBtn')) { const o = $('links').classList.toggle('open'); $('menuBtn').setAttribute('aria-expanded', o); } else $('links').classList.remove('open');
});
let deb;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'heroW') { S.heroW = +t.value; const p = S.pools.get(CFG.pools[0][0]) || [...S.pools.values()][0]; $('heroCard').innerHTML = heroCard(p); $('heroW').focus(); return; }
  if (t.id === 'q') { S.q = t.value; clearTimeout(deb); deb = setTimeout(() => { route(); const q = $('q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 180); return; }
  if (t.form?.id === 'dep') {
    const F = S.form; F.touched = true;
    if (t.name === 'w') { const v = +t.value; if (!(v >= .2 && v <= 100)) return; F.w = v; }
    else if (t.name === 'delay') F.delay = +t.value; else if (t.type === 'checkbox') F[t.name] = t.checked; else F[t.name] = t.value.trim();
    clearTimeout(deb); deb = setTimeout(route, t.type === 'checkbox' || t.tagName === 'SELECT' ? 0 : 450);
  }
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'dep') {
    e.preventDefault(); const p = S.pools.get(S.form.pool), F = S.form; F.touched = true; clearTimeout(deb);
    if (Live.on()) { if (f.querySelector('button.dark.wide')?.getAttribute('aria-disabled') === 'true') return route(); if (S.busy) return; S.busy = true; try { await Live.open(p, F); } finally { S.busy = false; } return; }
    const V0 = +F.amount, { a } = edges(p.P, F.w);
    if (!(V0 > 0) || V0 > (DB.bal[p.quoteSym] || 0) || (F.stop !== '' && !(+F.stop > 0 && +F.stop < a))) { route(); return toast('Check the amount and the stop price, then try again.', true); }
    openPos(p, V0, { w: F.w, delay: F.delay, auto: F.auto, compound: F.compound, stop: F.stop === '' ? null : +F.stop });
    S.form = null; toast('Paper position opened'); location.hash = '#/dashboard';
  }
  if (f.id === 'addPool') {
    e.preventDefault(); const a = lc(f.addr.value.trim());
    if (!isAddr(a)) return toast('That is not a pool address. It starts with 0x and has 40 more characters.', true);
    if (S.pools.has(a)) { location.hash = '#/pool/' + a; return; }
    if (!S.live) return toast('Pools can be added once the chain answers.', true);
    const btn = f.querySelector('button'); btn.textContent = 'Reading the pool…';
    try { const [p] = await readPools([a]); if (!p) throw 0; S.pools.set(a, p); await refreshChain(); await measureRates().catch(() => { }); DB.custom.push(a); save(); toast('Pool added'); location.hash = '#/pool/' + a; }
    catch { btn.textContent = 'Add pool'; toast('No Uniswap V3 pool trading against USDG or WETH answers at that address.', true); }
  }
});
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); $('view').focus({ preventScroll: true }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.ready) poll(); });
$('view').innerHTML = '<section class="wrap page"><p class="loading">Reading Robinhood Chain…</p></section>';
boot();
