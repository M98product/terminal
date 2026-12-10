'use strict';
/* M98 Terminal — Robinhood Chain (Pons v2). Everything is read on-chain over JSON-RPC: no API key, no backend. */

const CFG = {
  chainId: 4663, chainHex: '0x1237', chainName: 'Robinhood Chain',
  rpcDefault: 'https://rpc.mainnet.chain.robinhood.com',
  explorer: 'https://robinhoodchain.blockscout.com',
  factory: '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e',      // Pons v2 launch factory
  weth: '0x0bd7d308f8e1639fab988df18a8011f41eacad73',
  usdg: '0x5fc5360d0400a0fd4f2af552add042d716f1d168',
  wethUsdgPool: '0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca',  // Uniswap v3, token0 = WETH, token1 = USDG
  dexApi: 'https://api.dexpaprika.com/networks/robinhood',
  issues: 'https://github.com/M98product/terminal/issues/new',
  supply: 1e9,
};
const ZERO = '0x0000000000000000000000000000000000000000';
const SEL = {
  buy: '0x59a87bc1', sell: '0xd04c6983', getReserves: '0x0902f1ac', realQuoteReserve: '0x4f1f58fd',
  sellableTokens: '0x808bcddc', feeBps: '0x24a9d853', creatorTaxBps: '0xc1bb8901', snipe: '0xd7e1ef39',
  getTokenInfo: '0xabb1dc44', getLaunchedToken: '0x3cf28b5a', token: '0xfc0c546a', name: '0x06fdde03', symbol: '0x95d89b41',
  decimals: '0x313ce567', balanceOf: '0x70a08231', allowance: '0xdd62ed3e', approve: '0x095ea7b3', slot0: '0x3850c7bd',
};
const TOPIC = {
  launch: '0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607',
  grad: '0x0a44ef75df69c534f43cd6c1aa3ef8983065fe5fe79ef9e79f6494e6f258c259',
  buy: '0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455',
  sell: '0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df',
};

function mkPre(s) { return { buy: { slip: s, gasMode: 'auto', gas: '', maxGas: '', maxTax: '', maxSnipe: '' }, sell: { slip: s, gasMode: 'auto', gas: '', maxGas: '' } }; }
const S = {
  rpc: CFG.rpcDefault, presets: [mkPre(5), mkPre(10), mkPre(20)], preset: 0, logos: true, notif: true, strip: 'watch',
  cols: { new: { q: '', amt: 0.01, pre: 0 }, hot: { q: '', amt: 0.01, pre: 0 }, grad: { q: '' } },
  head: 0, headTs: 0, rate: 10, cursor: 0, lat: 0, gas: null, ethUsd: null, noBatch: false, busy: false, ready: false, tradeCount: 0,
  launches: new Map(), byToken: new Map(), grads: [], pairs: new Map(),
  filters: { new: {}, hot: {}, grad: {} }, favs: new Set(), wallets: [], wfeed: [], recent: [], notes: [], unread: 0,
  account: null, ethBal: null, tk: null, pf: null, view: 'pulse', markets: null, marketsAt: 0, mkSym: new Map(),
};

/* ---------- icons ---------- */
const P = (d, fill) => `<svg viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${fill ? 0 : 1.8}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  search: P('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  star: P('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9L12 17l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>'),
  chart: P('<path d="M3 20h18M4 15l5-6 4 3 6-8"/>'),
  history: P('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5M12 7.5V12l3 2"/>'),
  wallet: P('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18v4M3 7.5V17a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5.5A2.5 2.5 0 0 1 3 7.5zM16.5 14h.01"/>'),
  chev: P('<path d="m6 9 6 6 6-6"/>'),
  bolt: P('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', 1),
  filter: P('<path d="M4 5h16l-6 8v5l-4 2v-7z"/>'),
  user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  users: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>'),
  gear: P('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.2 6l2.6 1.5M17.2 16.5l2.6 1.5M4.2 18l2.6-1.5M17.2 7.5 19.8 6"/>'),
  bell: P('<path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2.5H4zM10 21h4"/>'),
  bug: P('<path d="M8.5 8a3.5 3.5 0 0 1 7 0M7 9.5h10v5.5a5 5 0 0 1-10 0zM3 13.5h4M17 13.5h4M4.5 7.5 7 10M19.5 7.5 17 10M5 20l2.5-2.5M19 20l-2.5-2.5M12 10v10"/>'),
  logout: P('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'),
  copy: P('<path d="M9 9h11v11H9zM5 15V4h11"/>'),
  globe: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>'),
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>',
  eth: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#627EEA"/><g fill="#FFF"><path fill-opacity=".602" d="M16.498 4v8.87l7.497 3.35z"/><path d="M16.498 4 9 16.22l7.498-3.35z"/><path fill-opacity=".602" d="M16.498 21.968v6.027L24 17.616z"/><path d="M16.498 27.995v-6.028L9 17.616z"/><path fill-opacity=".2" d="m16.498 20.573 7.497-4.353-7.497-3.348z"/><path fill-opacity=".602" d="m9 16.22 7.498 4.353v-7.701z"/></g></svg>',
  sliders: P('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  pct: P('<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>'),
  send: P('<path d="M21 3 3 10.5l6.5 2.5L12 20z"/>'),
  swap: P('<path d="M7 4v16l-3-3M17 20V4l3 3"/>'),
  gas: P('<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M14 9h3a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3M7 7h4v3H7z"/>'),
  ext: P('<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>'),
};
const ic = n => `<span class="i">${ICON[n]}</span>`;

/* ---------- utils ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lc = a => String(a || '').toLowerCase();
const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
const tiny = a => a ? a.slice(0, 3) + '…' + a.slice(-4) : '';
const W = (d, i) => { const h = d.slice(2 + 64 * i, 66 + 64 * i); return h.length === 64 ? BigInt('0x' + h) : 0n; };
const addrW = (d, i) => '0x' + d.slice(2 + 64 * i + 24, 66 + 64 * i);
const topicAddr = t => '0x' + t.slice(26);
const pad = v => BigInt(v).toString(16).padStart(64, '0');
const padA = a => lc(a).replace('0x', '').padStart(64, '0');
const hx = n => '0x' + Math.max(0, Math.floor(n)).toString(16);
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a);
const clean = (s, n = 40) => String(s || '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, n);
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const num = v => parseFloat(String(v).replace(',', '.'));
// .html only writes to the DOM when the content changed (keeps clicks alive across refreshes)
Object.defineProperty(HTMLElement.prototype, 'html', { set(h) { if (this._h !== h) { this.innerHTML = h; this._h = h; } } });

function strAt(h, off) {                       // h: hex without 0x, off: byte offset
  const len = parseInt(h.substr(off * 2, 64), 16);
  if (!Number.isFinite(len) || len > 4000) return '';
  const hex = h.substr(off * 2 + 64, len * 2);
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16);
  return new TextDecoder().decode(b);
}
function decStr(r) {                           // ABI string or bytes32
  if (!r || r.length < 66) return '';
  try {
    if (r.length === 66) { const b = []; for (let i = 2; i < 66; i += 2) { const c = parseInt(r.substr(i, 2), 16); if (c) b.push(c); } return new TextDecoder().decode(new Uint8Array(b)); }
    return strAt(r.slice(2), Number(W(r, 0)));
  } catch { return ''; }
}
function safeUrl(u) {
  u = String(u || '').trim(); if (!u) return null;
  if (u.startsWith('ipfs://')) u = 'https://ipfs.io/ipfs/' + u.slice(7);
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; }
}
function parseUnits(s, dec) {
  s = String(s || '').trim().replace(',', '.');
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return 0n;
  const [a, b = ''] = s.split('.');
  return BigInt((a || '0') + b.slice(0, dec).padEnd(dec, '0'));
}
const toNum = (v, dec) => Number(v) / 10 ** dec;
function compact(v, d = 2) {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(d) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(d) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(d >= 2 ? 1 : d) + 'K';
  if (a >= 1) return v.toFixed(d);
  if (a === 0) return '0';
  return v.toPrecision(3).replace(/\.?0+$/, '');
}
const fmtUsd = v => v == null || !Number.isFinite(v) ? '—' : (v < 0 ? '-$' : '$') + compact(Math.abs(v));
const fmtPct = v => v == null || !Number.isFinite(v) ? '—' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}%</span>`;
function fmtAge(ts) {
  if (!ts) return '—';
  const d = Math.max(0, Date.now() / 1000 - ts);
  if (d < 60) return Math.floor(d) + 's'; if (d < 3600) return Math.floor(d / 60) + 'm';
  if (d < 86400) return Math.floor(d / 3600) + 'h'; return Math.floor(d / 86400) + 'd';
}
function toast(html, err) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.innerHTML = html;
  $('toasts').appendChild(t); setTimeout(() => t.remove(), err ? 9000 : 6000);
}
function note(html, quiet) {                   // notification center entry (+ pop-up)
  S.notes.unshift({ h: html, ts: Date.now() / 1000 }); S.notes.length = Math.min(S.notes.length, 50); S.unread++;
  if (!quiet) toast(html); renderAcct();
}
const txLink = h => `<a href="${CFG.explorer}/tx/${esc(h)}" target="_blank" rel="noopener">View transaction</a>`;
function copy(text) { navigator.clipboard.writeText(text).then(() => toast('Address copied'), () => toast(esc(text))); }

/* ---------- RPC ---------- */
let rid = 0;
async function post(body) {
  const t0 = performance.now();
  const r = await fetch(S.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('RPC HTTP ' + r.status);
  const j = await r.json(); S.lat = Math.round(performance.now() - t0); return j;
}
async function rpc(method, params = []) {
  const j = await post({ jsonrpc: '2.0', id: ++rid, method, params });
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}
async function batch(calls) {                  // calls: [[method, params], …] → results (null on failure)
  const out = new Array(calls.length).fill(null);
  if (!calls.length) return out;
  if (S.noBatch) {
    let i = 0;
    await Promise.all(Array.from({ length: 5 }, async () => { while (i < calls.length) { const k = i++; try { out[k] = await rpc(calls[k][0], calls[k][1]); } catch { } } }));
    return out;
  }
  for (let o = 0; o < calls.length; o += 50) {
    const chunk = calls.slice(o, o + 50), base = rid + 1;
    let j = null;
    try { j = await post(chunk.map(c => ({ jsonrpc: '2.0', id: ++rid, method: c[0], params: c[1] }))); } catch { continue; }
    if (!Array.isArray(j)) { S.noBatch = true; return batch(calls); }
    for (const x of j) { const k = x.id - base; if (k >= 0 && k < chunk.length && !x.error) out[o + k] = x.result; }
  }
  return out;
}
const call = (to, data) => ['eth_call', [{ to, data }, 'latest']];

/* ---------- model ---------- */
function pairMeta(addr) {
  const a = lc(addr);
  if (a === ZERO || a === CFG.weth) return { sym: 'ETH', dec: 18, native: true };
  if (a === CFG.usdg) return { sym: 'USDG', dec: 6, usd: 1 };
  if (!S.pairs.has(a)) { S.pairs.set(a, { sym: '…', dec: 18, usd: null, pending: true }); loadPair(a); }
  return S.pairs.get(a);
}
async function loadPair(a) {
  const [s, d] = await batch([call(a, SEL.symbol), call(a, SEL.decimals)]);
  const p = S.pairs.get(a);
  if (s == null && (p.tries = (p.tries || 0) + 1) < 5) { setTimeout(() => loadPair(a), 3000 * p.tries); return; }   // rate-limited: try again
  p.sym = clean(decStr(s), 10) || short(a); p.dec = d ? Number(W(d, 0)) : 18; p.pending = false;
}
const pairUsd = p => p.native ? S.ethUsd : p.usd;
const tsOf = (bn, log) => log && log.blockTimestamp ? Number(log.blockTimestamp) : S.headTs - (S.head - bn) / S.rate;

function addLaunch(log, old) {
  const curve = lc(topicAddr(log.topics[2]));
  if (S.launches.has(curve)) return S.launches.get(curve);
  const bn = Number(log.blockNumber);
  const L = {
    token: lc(topicAddr(log.topics[1])), curve, deployer: lc(topicAddr(log.topics[3])),
    pair: lc(addrW(log.data, 0)), threshold: W(log.data, 2), block: bn, ts: old ? null : tsOf(bn, log), old: !!old,
    name: '', symbol: '', meta: false, trades: [], n: 0, nb: 0, ns: 0, traders: new Set(), volRaw: 0n, lastTrade: 0, dirty: true,
  };
  S.launches.set(curve, L); S.byToken.set(L.token, L); return L;
}
function addGrad(log) {
  const token = lc(topicAddr(log.topics[1]));
  if (S.grads.some(g => g.token === token)) return;
  const bn = Number(log.blockNumber), L = S.byToken.get(token);
  if (L) L.graduated = true;
  S.grads.push({ token, block: bn, ts: tsOf(bn, log), name: '', symbol: '', meta: false });
  S.grads.sort((a, b) => b.block - a.block); S.grads.length = Math.min(S.grads.length, 80);
}
function parseTrade(log) {
  const buy = log.topics[0] === TOPIC.buy, bn = Number(log.blockNumber);
  return { buy, q: buy ? W(log.data, 0) : W(log.data, 1), t: buy ? W(log.data, 1) : W(log.data, 0), trader: lc(topicAddr(log.topics[1])), bn, ts: tsOf(bn, log), tx: log.transactionHash, k: log.transactionHash + ':' + log.logIndex };
}
function count(L, tr) { L.n++; tr.buy ? L.nb++ : L.ns++; L.traders.add(tr.trader); L.volRaw += tr.q; }
function addTrade(log, quiet) {
  const curve = lc(log.address), L = S.launches.get(curve), tr = parseTrade(log);
  const w = S.wallets.find(x => x.a === tr.trader);
  if (w && !quiet) {
    S.wfeed.unshift({ w, curve, tr }); S.wfeed.length = Math.min(S.wfeed.length, 100);
    if (!L) resolveCurve(curve);
    note(`<b>${esc(w.name || short(w.a))}</b> ${tr.buy ? '<span class="up">bought</span>' : '<span class="down">sold</span>'} ${L ? `<a href="#t/${L.token}">${esc(L.symbol || short(L.token))}</a>` : short(curve)}`, !S.notif);
  }
  if (!L || L.trades.some(x => x.k === tr.k)) return;
  L.trades.push(tr); if (L.trades.length > 4000) L.trades.shift();
  count(L, tr); L.lastTrade = tr.ts; L.dirty = true; S.tradeCount++;
  if (S.tk && S.tk.L === L) S.tk.redraw = true;
}
function tradeMc(L, tr) {                      // market cap implied by a trade, in USD when the quote asset has a USD price
  const p = pairMeta(L.pair), t = toNum(tr.t, 18); if (!t) return null;
  const mc = toNum(tr.q, p.dec) / t * CFG.supply, u = pairUsd(p);
  return u != null ? mc * u : mc;
}
function mcOf(L) { if (L.mcapQ == null) return null; const u = pairUsd(pairMeta(L.pair)); return u != null ? L.mcapQ * u : null; }
function volOf(L) { const p = pairMeta(L.pair), u = pairUsd(p); return u != null ? toNum(L.volRaw, p.dec) * u : null; }
function mcText(L) {
  if (L.mcapQ == null) return '—';
  const p = pairMeta(L.pair), u = pairUsd(p);
  return u != null ? fmtUsd(L.mcapQ * u) : compact(L.mcapQ) + ' ' + esc(p.sym);
}
function volText(L) { const p = pairMeta(L.pair), v = volOf(L); return v != null ? fmtUsd(v) : compact(toNum(L.volRaw, p.dec)) + ' ' + esc(p.sym); }
async function resolveToken(token, expectCurve) {   // finds a launch outside the scan window through the factory
  token = lc(token);
  if (S.byToken.has(token)) return S.byToken.get(token);
  try {
    const r = await rpc('eth_call', [{ to: CFG.factory, data: SEL.getLaunchedToken + padA(token) }, 'latest']);
    if (!(r && r.length >= 2 + 64 * 6 && lc(addrW(r, 0)) === token && lc(addrW(r, 1)) !== ZERO)) return null;
    if (expectCurve && lc(addrW(r, 1)) !== lc(expectCurve)) return null;
    return addLaunch({ topics: [TOPIC.launch, '0x' + padA(token), '0x' + padA(addrW(r, 1)), '0x' + padA(addrW(r, 2))], data: '0x' + padA(addrW(r, 4)) + pad(0) + pad(W(r, 5)), blockNumber: hx(Math.max(1, S.head - 9_000_000)) }, true);
  } catch { return null; }
}
async function resolveCurve(curve) {
  curve = lc(curve);
  if (S.launches.has(curve)) return S.launches.get(curve);
  try { const r = await rpc('eth_call', [{ to: curve, data: SEL.token }, 'latest']); return await resolveToken(addrW(r, 0), curve); } catch { return null; }
}

/* ---------- chain reads ---------- */
async function syncHead() {
  const b = await rpc('eth_getBlockByNumber', ['latest', false]);
  S.head = Number(b.number); S.headTs = Number(b.timestamp);
}
async function scanWindow(topics, seconds) {   // shrinks the window when the RPC returns too many logs
  let span = Math.min(Math.floor(S.rate * seconds), 5_000_000, S.head);
  for (let k = 0; k < 5; k++) {
    try {
      const logs = await rpc('eth_getLogs', [{ address: CFG.factory, topics, fromBlock: hx(S.head - span), toBlock: hx(S.head) }]);
      if (logs.length < 9500 || k === 4) return logs;
    } catch (e) { if (k === 4) throw e; }
    span = Math.floor(span / 3);
  }
  return [];
}
async function loadEthUsd() {
  try {
    const r = await rpc('eth_call', [{ to: CFG.wethUsdgPool, data: SEL.slot0 }, 'latest']);
    const s = W(r, 0); const v = Number((s * s * 10n ** 18n) >> 192n) / 1e6;   // USDG(6) per WETH(18)
    if (v > 50 && v < 1e6) S.ethUsd = v;
  } catch { }
  $('ethUsd').textContent = S.ethUsd ? '$' + S.ethUsd.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—';
}
function decodeInfo(L, r) {
  try {
    const h = r.slice(2);
    L.logo = safeUrl(strAt(h, Number(W(r, 1))));
    L.desc = clean(strAt(h, Number(W(r, 2))), 280);
    const so = Number(W(r, 3)), soc = i => strAt(h, so + parseInt(h.substr((so + 32 * i) * 2, 64), 16));
    const tw = clean(soc(0), 200);
    L.links = {
      X: safeUrl(tw) || (/^@?\w{1,15}$/.test(tw) ? 'https://x.com/' + tw.replace('@', '') : null),
      Telegram: safeUrl(soc(1)), Website: safeUrl(soc(3)),
    };
  } catch { }
}
async function refreshStates(extra = []) {
  const all = [...S.launches.values()];
  const newest = all.filter(L => !L.old).sort((a, b) => b.block - a.block).slice(0, 30);
  const dirty = all.filter(L => L.dirty && !newest.includes(L)).sort((a, b) => b.lastTrade - a.lastTrade).slice(0, 40);
  const set = new Set([...newest.filter(L => L.dirty || L.qR == null), ...dirty, ...extra]);
  if (S.tk?.L) set.add(S.tk.L);
  for (const t of S.favs) { const L = S.byToken.get(t); if (L && (L.dirty || L.qR == null)) set.add(L); }
  const calls = [], map = [];
  for (const L of set) {
    if (!L.meta) {
      calls.push(call(L.token, SEL.name), call(L.token, SEL.symbol), call(L.token, SEL.getTokenInfo), call(L.token, SEL.balanceOf + padA(L.deployer)), call(L.curve, SEL.creatorTaxBps));
      map.push([L, 'name'], [L, 'symbol'], [L, 'info'], [L, 'dev'], [L, 'tax']);
    }
    calls.push(call(L.curve, SEL.getReserves), call(L.curve, SEL.realQuoteReserve)); map.push([L, 'res'], [L, 'real']);
  }
  for (const g of S.grads) if (!g.meta && !S.byToken.get(g.token)?.meta) { calls.push(call(g.token, SEL.name), call(g.token, SEL.symbol)); map.push([g, 'name'], [g, 'symbol']); }
  const res = await batch(calls);
  res.forEach((r, i) => {
    const [L, k] = map[i]; if (r == null) return;
    if (k === 'name') { L.name = clean(decStr(r)); }
    else if (k === 'symbol') { L.symbol = clean(decStr(r), 16); L.meta = true; }
    else if (k === 'info') decodeInfo(L, r);
    else if (k === 'dev') L.devPct = toNum(W(r, 0), 18) / CFG.supply * 100;
    else if (k === 'tax') L.tax = Number(W(r, 0)) / 100;
    else if (k === 'res') {
      L.qR = W(r, 0); L.tR = W(r, 1); L.dirty = false;
      const p = pairMeta(L.pair), t = toNum(L.tR, 18);
      L.mcapQ = t ? toNum(L.qR, p.dec) / t * CFG.supply : null;
    } else if (k === 'real') {
      L.real = W(r, 0);
      L.progress = L.threshold > 0n ? Math.min(1, Number(L.real * 10000n / L.threshold) / 10000) : 0;
    }
  });
  if (S.launches.size > 900) {                 // forget the oldest inactive launches
    const keep = new Set([S.tk?.L, ...(S.pf?.rows || []).map(r => r.L)]);
    const old = all.sort((a, b) => Math.max(b.ts || 0, b.lastTrade) - Math.max(a.ts || 0, a.lastTrade)).slice(700);
    for (const L of old) if (!keep.has(L) && !S.favs.has(L.token)) { S.launches.delete(L.curve); S.byToken.delete(L.token); }
  }
}
async function boot() {
  try {
    await syncHead();
    const span = Math.min(20000, S.head - 1);
    const b = await rpc('eth_getBlockByNumber', [hx(S.head - span), false]);
    const dt = S.headTs - Number(b.timestamp); if (dt > 0) S.rate = span / dt;
    loadEthUsd();
    const [ll, gl] = await Promise.all([scanWindow([TOPIC.launch], 3 * 3600), scanWindow([TOPIC.grad], 12 * 3600)]);
    ll.forEach(l => addLaunch(l)); gl.forEach(addGrad);
    try {                                      // last 5 minutes of trades, to seed volumes and counters
      const tl = await rpc('eth_getLogs', [{ topics: [[TOPIC.buy, TOPIC.sell]], fromBlock: hx(S.head - Math.floor(S.rate * 300)), toBlock: hx(S.head) }]);
      tl.forEach(l => addTrade(l, true));
    } catch { }
    S.cursor = S.head; S.ready = true;
    await Promise.all([...new Set([...S.favs, ...S.recent.map(r => r.t)])].slice(0, 30).map(t => resolveToken(t)));
    await refreshStates(); setRpc(true);
  } catch (e) { setRpc(false, e.message); }
  render();
  if (S.tk) openToken(S.tk.token);
  if (S.account && S.ready) loadPortfolio();
}
async function poll() {
  if (S.busy || document.hidden) return; S.busy = true;
  try {
    if (!S.ready) { await boot(); return; }
    await syncHead();
    let from = S.cursor + 1; const maxGap = Math.floor(S.rate * 120);
    if (S.head - from > maxGap) from = S.head - maxGap;
    if (from <= S.head) {
      const [fl, tl, gas] = await batch([
        ['eth_getLogs', [{ address: CFG.factory, topics: [[TOPIC.launch, TOPIC.grad]], fromBlock: hx(from), toBlock: hx(S.head) }]],
        ['eth_getLogs', [{ topics: [[TOPIC.buy, TOPIC.sell]], fromBlock: hx(from), toBlock: hx(S.head) }]],
        ['eth_gasPrice', []],
      ]);
      if (gas) S.gas = Number(BigInt(gas)) / 1e9;
      if (fl && tl) {
        for (const l of fl) l.topics[0] === TOPIC.launch ? addLaunch(l) : addGrad(l);
        tl.forEach(l => addTrade(l)); S.cursor = S.head;
      }
    }
    await refreshStates(S.pf?.rows ? S.pf.rows.map(r => r.L).filter(Boolean) : []);
    setRpc(true);
  } catch (e) { setRpc(false, e.message); }
  finally { S.busy = false; }
  render();
}
function setRpc(ok, msg) {
  const p = $('rpcPill'); p.className = 'status ' + (ok ? 'ok' : 'bad');
  $('rpcTxt').textContent = ok ? 'Connection is stable' : 'RPC unreachable';
  p.title = ok ? `${S.rpc} · ${S.lat} ms` : (msg || '') + ' — ' + S.rpc;
  $('gasTxt').textContent = S.gas != null ? compact(S.gas, 3) + ' gwei' : '—';
}

/* ---------- filters & column controls ---------- */
const COLS = { new: 'New', hot: 'Final Stretch', grad: 'Migrated' };
const FFIELDS = [
  ['mcMin', 'Min market cap ($)', 'num'], ['mcMax', 'Max market cap ($)', 'num'],
  ['progMin', 'Min bonding curve (%)', 'num'], ['progMax', 'Max bonding curve (%)', 'num'],
  ['ageMin', 'Min age (minutes)', 'num'], ['ageMax', 'Max age (minutes)', 'num'],
  ['txMin', 'Min transactions', 'num'], ['volMin', 'Min volume ($)', 'num'],
  ['devMax', 'Max dev holding (%)', 'num'], ['taxMax', 'Max creator tax (%)', 'num'],
  ['pair', 'Quote asset', 'sel', [['', 'Any'], ['ETH', 'ETH'], ['USDG', 'USDG']]],
  ['sort', 'Sort by', 'sel', [['', 'Default'], ['progress', 'Bonding curve'], ['mc', 'Market cap'], ['vol', 'Volume'], ['tx', 'Transactions'], ['recent', 'Last trade'], ['age', 'Newest']]],
  ['logo', 'Has a logo', 'chk'], ['social', 'Has an X or website link', 'chk'], ['fav', 'Watchlist only', 'chk'],
];
function pass(L, f, ts, q) {
  if (q && !`${L.symbol} ${L.name} ${L.token}`.toLowerCase().includes(q)) return false;
  if (f.fav && !S.favs.has(L.token)) return false;
  const age = ts ? (Date.now() / 1000 - ts) / 60 : null;
  if (f.ageMin && !(age >= f.ageMin)) return false;
  if (f.ageMax && !(age <= f.ageMax)) return false;
  if (f.logo && !L.logo) return false;
  if (f.social && !(L.links && (L.links.X || L.links.Website))) return false;
  if (L.curve) {
    const mc = mcOf(L), pr = (L.progress ?? 0) * 100;
    if (f.mcMin && !(mc >= f.mcMin)) return false;
    if (f.mcMax && !(mc <= f.mcMax)) return false;
    if (f.progMin && pr < f.progMin) return false;
    if (f.progMax && pr > f.progMax) return false;
    if (f.txMin && L.n < f.txMin) return false;
    if (f.volMin && !(volOf(L) >= f.volMin)) return false;
    if (f.devMax && !(L.devPct <= f.devMax)) return false;
    if (f.taxMax != null && f.taxMax !== '' && !(L.tax <= f.taxMax)) return false;
    if (f.pair && pairMeta(L.pair).sym !== f.pair) return false;
  } else if (f.mcMin || f.txMin || f.volMin) return false;
  return true;
}
const SORTS = { progress: L => L.progress ?? 0, mc: L => mcOf(L) ?? 0, vol: L => volOf(L) ?? 0, tx: L => L.n, recent: L => L.lastTrade, age: L => L.block };
function sorted(list, f, def) { const k = SORTS[f.sort || def]; return list.sort((a, b) => k(b) - k(a)); }
const fCount = f => Object.entries(f).filter(([, v]) => v !== '' && v != null && v !== false).length;
function openFilters(col) {
  S.fcol = col;
  $('fTabs').innerHTML = Object.entries(COLS).map(([k, l]) => `<button data-fcol="${k}" class="${k === col ? 'on' : ''}">${l}</button>`).join('');
  const f = S.filters[col];
  $('fBody').innerHTML = FFIELDS.map(([k, label, type, opt]) => {
    if (type === 'chk') return `<label class="chk full"><input type="checkbox" data-f="${k}" ${f[k] ? 'checked' : ''}> ${label}</label>`;
    if (type === 'sel') return `<label>${label}<select data-f="${k}">${opt.map(([v, l]) => `<option value="${v}" ${f[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    return `<label>${label}<input data-f="${k}" inputmode="decimal" value="${esc(f[k] ?? '')}"></label>`;
  }).join('');
  $('filters').hidden = false;
}
function readFilters() {
  const f = {};
  document.querySelectorAll('#fBody [data-f]').forEach(el => {
    const k = el.dataset.f, type = FFIELDS.find(x => x[0] === k)[2];
    if (type === 'chk') { if (el.checked) f[k] = true; }
    else if (type === 'num') { const v = num(el.value); if (v > 0) f[k] = v; }
    else if (el.value.trim()) f[k] = el.value.trim();
  });
  S.filters[S.fcol] = f; store('m98filters', S.filters); ctlState();
}
function buildCtl() {
  document.querySelectorAll('[data-ctl]').forEach(box => {
    const c = box.dataset.ctl, st = S.cols[c];
    box.innerHTML = `<input class="cq" data-cq="${c}" placeholder="Search" spellcheck="false">` +
      (c !== 'grad' ? `<div class="grp" title="Quick-buy amount and slippage preset">${ic('bolt')}<input data-camt="${c}" inputmode="decimal" value="${st.amt}">${ic('eth')}<span class="dv"></span>${[0, 1, 2].map(i => `<button class="pp" data-cpre="${c}:${i}">P${i + 1}</button>`).join('')}<button class="pp" data-act="tset" data-col="${c}" title="Trading settings">${ic('sliders')}</button></div>` : '') +
      `<button class="icb" data-filter="${c}" title="Filters">${ic('filter')}</button>`;
  });
  ctlState();
}
function ctlState() {
  document.querySelectorAll('[data-cpre]').forEach(b => { const [c, i] = b.dataset.cpre.split(':'); b.classList.toggle('on', S.cols[c].pre === +i); b.title = `Preset ${+i + 1} · slippage ${S.presets[+i].buy.slip}%`; });
  document.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('dot', fCount(S.filters[b.dataset.filter]) > 0));
}
const saveCols = () => store('m98cols', { new: { amt: S.cols.new.amt, pre: S.cols.new.pre }, hot: { amt: S.cols.hot.amt, pre: S.cols.hot.pre } });

/* ---------- Pulse ---------- */
function avatarHtml(o) {
  const ini = esc((o.symbol || '?').slice(0, 3).toUpperCase());
  return S.logos && o.logo ? `<img src="${esc(o.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${ini}'))">` : ini;
}
const starHtml = t => `<button class="star ${S.favs.has(t) ? 'on' : ''}" data-fav="${t}" title="Watchlist">${ic('star')}</button>`;
function reconcile(box, items, emptyMsg) {
  if (!items.length) { if (!box._hover || !box.querySelector('.card')) box.innerHTML = `<div class="empty">${emptyMsg}</div>`; return; }
  const old = new Map([...box.children].filter(c => c.dataset.k).map(c => [c.dataset.k, c]));
  const els = items.map(it => {
    let el = old.get(it.k);
    if (!el) { el = document.createElement('div'); el.className = 'card'; el.dataset.k = it.k; el.dataset.token = it.token; el.innerHTML = '<div class="left"></div><div class="mid"></div><div class="rt"></div>'; }
    const [left, mid, rt] = el.children;
    left.html = it.left; mid.html = it.mid; rt.html = it.rt;
    return el;
  });
  if (box._hover && box.querySelector('.card')) return;   // pointer over the column: keep the order frozen
  const cur = [...box.children];
  if (cur.length !== els.length || cur.some((c, i) => c !== els[i])) box.replaceChildren(...els);
}
function linksHtml(L) {
  const l = L.links || {}, a = (u, i, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${t}">${ic(i)}</a>` : '';
  return a(l.X, 'x', 'X') + a(l.Website, 'globe', 'Website') + a(l.Telegram, 'send', 'Telegram');
}
const leftHtml = (o, t) => `<div class="av">${avatarHtml(o)}</div><button class="ad" data-cp="${t}" title="Copy address">${tiny(t)}</button>`;
function cardOf(L, col) {
  const p = pairMeta(L.pair), pr = L.progress ?? 0, done = L.graduated || pr >= 1, st = S.cols[col];
  const dh = L.devPct != null ? `<span class="bd ${L.devPct > 20 ? 'r' : L.devPct < 5 ? 'g' : ''}" title="Dev holding">${ic('user')}${L.devPct.toFixed(L.devPct < 10 ? 1 : 0)}%</span>` : '';
  const tax = L.tax != null ? `<span class="bd ${L.tax > 5 ? 'r' : ''}" title="Creator tax on every trade">Tax ${L.tax}%</span>` : '';
  return {
    k: L.token, token: L.token, left: leftHtml(L, L.token),
    mid: `<div class="t"><span class="sym">${esc(L.symbol || short(L.token))}</span><span class="nm">${esc(L.name)}</span>${starHtml(L.token)}</div>
      <div class="m"><span class="age">${fmtAge(L.ts)}</span>${linksHtml(L)}<span class="st" title="Unique traders seen">${ic('users')}${L.traders.size}</span><span class="st" title="${L.nb} buys / ${L.ns} sells">${ic('swap')}${L.n}</span></div>
      <div class="dev"><a href="${CFG.explorer}/address/${L.deployer}" target="_blank" rel="noopener" title="Creator">${short(L.deployer)}</a></div>
      <div class="badges">${dh}${tax}<span class="bd a" title="Bonding curve progress">${(pr * 100).toFixed(0)}%</span><span class="bd">${esc(p.sym)}</span></div>`,
    rt: `<div class="vm"><span><i>V</i>${volText(L)}</span><span><i>MC</i><span class="mc">${mcText(L)}</span></span></div>${!done && p.native && st.amt > 0 ? `<button class="qb" data-qb="${L.token}" data-col="${col}" title="Quick buy · slippage ${S.presets[st.pre].buy.slip}%">${ic('bolt')}${st.amt} ETH</button>` : '<span></span>'}<i class="pg" style="width:${(pr * 100).toFixed(1)}%"></i>`,
  };
}
function gradCard(g) {
  const L = S.byToken.get(g.token), o = L || g;
  return {
    k: g.token, token: g.token, left: leftHtml(o, g.token),
    mid: `<div class="t"><span class="sym">${esc(o.symbol || short(g.token))}</span><span class="nm">${esc(o.name)}</span>${starHtml(g.token)}</div>
      <div class="m"><span class="age">${fmtAge(g.ts)}</span>${L ? linksHtml(L) : ''}${L ? `<span class="st">${ic('swap')}${L.n}</span>` : ''}</div>
      <div class="badges"><span class="bd g">Migrated</span><span class="bd">Uniswap v4</span></div>`,
    rt: L ? `<div class="vm"><span><i>V</i>${volText(L)}</span><span><i>MC</i><span class="mc">${mcText(L)}</span></span></div>` : '',
  };
}
function render() {
  if (S.view === 'pulse') {
    const all = [...S.launches.values()], F = S.filters, C = S.cols, lq = c => C[c].q.trim().toLowerCase();
    const live = all.filter(L => !L.graduated && (L.progress ?? 0) < 1);
    const fresh = sorted(live.filter(L => !L.old && pass(L, F.new, L.ts, lq('new'))), F.new, 'age').slice(0, 50);
    const hot = sorted(live.filter(L => L.qR != null && L.progress > 0.02 && pass(L, F.hot, L.ts, lq('hot'))), F.hot, 'progress').slice(0, 50);
    const grads = S.grads.filter(g => pass(S.byToken.get(g.token) || g, F.grad, g.ts, lq('grad'))).slice(0, 50);
    const wait = S.ready ? 'No tokens match right now.' : 'Reading the chain…';
    reconcile($('colNew'), fresh.map(L => cardOf(L, 'new')), wait);
    reconcile($('colHot'), hot.map(L => cardOf(L, 'hot')), wait);
    reconcile($('colGrad'), grads.map(gradCard), wait);
  }
  renderStrip(); renderAcct();
  if (S.view === 'token' && S.tk) renderToken();
  if (S.view === 'track') renderTrack();
  if (S.view === 'portfolio') renderPortfolio();
}

/* ---------- strip: watchlist / positions / recent ---------- */
function renderStrip() {
  document.querySelectorAll('[data-strip]').forEach(b => b.classList.toggle('on', b.dataset.strip === S.strip));
  const chip = (t, L, sym, extra) => `<a href="#t/${t}"><span class="av xs">${avatarHtml(L || { symbol: sym })}</span>${esc((L && L.symbol) || sym || short(t))}${extra ? `<span>${extra}</span>` : ''}</a>`;
  let h = '';
  if (S.strip === 'watch') h = [...S.favs].map(t => { const L = S.byToken.get(t); return chip(t, L, '', L ? mcText(L) : ''); }).join('') || 'Star a token to pin it to your watchlist';
  else if (S.strip === 'recent') h = S.recent.map(r => chip(r.t, S.byToken.get(r.t), r.s, '')).join('') || 'Tokens you open will show up here';
  else if (!S.account) h = 'Connect a wallet to see your open positions';
  else h = (S.pf?.rows || []).filter(r => r.L && r.bal > 0n).map(r => chip(r.L.token, r.L, '', fmtUsd(pfCalc(r).valUsd))).join('') || (S.pf?.rows ? 'No open positions' : 'Loading positions…');
  $('stripItems').html = h;
}

/* ---------- account ---------- */
function avatarBg(a) { const h = parseInt(a.slice(2, 8), 16) % 360; return `linear-gradient(135deg,hsl(${h} 70% 60%),hsl(${(h + 70) % 360} 65% 42%))`; }
function renderAcct() {
  const box = $('acct');
  if (!S.account) { box._key = null; box.html = '<button class="btn primary" id="connectBtn">Connect wallet</button>'; return; }
  const key = S.account + '|' + (S.ethBal ?? '') + '|' + S.unread;
  if (box._key === key) return; box._key = key;
  const open = [...box.querySelectorAll('.menu')].find(m => !m.hidden)?.id;
  box.html = `<button class="bal" id="balBtn" title="Wallet balance">${ic('wallet')}${ic('eth')}${S.ethBal != null ? compact(toNum(S.ethBal, 18), 3) : '—'}<span class="i chev">${ICON.chev}</span></button>
    <button class="avatar" id="avBtn" title="Profile" style="background:${avatarBg(S.account)}"><b>${S.unread || ''}</b></button>
    <div class="menu" id="balMenu" hidden></div><div class="menu" id="avMenu" hidden></div>`;
  if (open) openMenu(open);
}
function openMenu(id) {
  const m = $(id); if (!m) return;
  const other = $(id === 'balMenu' ? 'avMenu' : 'balMenu'); if (other) other.hidden = true;
  const eth = S.ethBal != null ? toNum(S.ethBal, 18) : null, ethUsd = eth != null && S.ethUsd ? eth * S.ethUsd : null;
  if (id === 'balMenu') {
    const pos = (S.pf?.rows || []).reduce((s, r) => s + (pfCalc(r).valUsd || 0), 0);
    m.innerHTML = `<div class="who"><span>Total balance</span><b>${ethUsd != null ? fmtUsd(ethUsd + pos) : '—'}</b></div>
      <div class="kv"><span>ETH</span><b>${eth != null ? compact(eth, 4) : '—'} <span class="muted">${ethUsd != null ? fmtUsd(ethUsd) : ''}</span></b></div>
      <div class="kv"><span>Open positions</span><b>${S.pf?.rows ? fmtUsd(pos) : '—'}</b></div><hr>
      <button class="mi" data-cp="${S.account}">${ic('copy')}${short(S.account)}</button>
      <a href="#portfolio">${ic('chart')}Portfolio</a>
      <a href="${CFG.explorer}/address/${S.account}" target="_blank" rel="noopener">${ic('ext')}View on explorer</a>`;
  } else {
    m.innerHTML = `<a href="#portfolio">${ic('user')}Account</a>
      <button class="mi" data-act="settings">${ic('gear')}Settings</button>
      <button class="mi" data-act="notes">${ic('bell')}Notifications<span class="cnt">${S.unread || ''}</span></button>
      <a href="#track">${ic('users')}Tracked wallets</a>
      <a href="${CFG.issues}" target="_blank" rel="noopener">${ic('bug')}Report a bug</a><hr>
      <button class="mi danger" data-act="logout">${ic('logout')}Log out</button>`;
  }
  m.hidden = false;
}
function closeMenus() { document.querySelectorAll('.menu').forEach(m => { m.hidden = true; }); }
function openNotes() {
  S.unread = 0; renderAcct();
  $('notesBody').innerHTML = S.notes.map(n => `<div class="note"><div>${n.h}</div><span>${fmtAge(n.ts)}</span></div>`).join('') || '<div class="empty">Nothing yet. Alerts from tracked wallets and your confirmed trades land here.</div>';
  $('notes').hidden = false;
}

/* ---------- Discover (DexPaprika, optional) ---------- */
async function loadMarkets() {
  if (S.markets && Date.now() - S.marketsAt < 30000) return renderMarkets();
  try {
    const r = await fetch(`${CFG.dexApi}/pools/search?order_by=volume_usd_24h&sort=desc&limit=60`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = (await r.json()).results || [];
    const ids = [...new Set(rows.flatMap(p => (p.tokens || []).map(t => lc(t.id))))].filter(a => isAddr(a) && !S.mkSym.has(a));
    const syms = await batch(ids.map(a => call(a, SEL.symbol)));
    ids.forEach((a, i) => S.mkSym.set(a, clean(decStr(syms[i]), 14) || short(a)));
    S.markets = rows; S.marketsAt = Date.now(); S.mkErr = null;
    const dex = $('mkDex'), cur = dex.value;
    dex.innerHTML = '<option value="">All DEXes</option>' + [...new Set(rows.map(p => p.dex_name).filter(Boolean))].map(d => `<option ${d === cur ? 'selected' : ''}>${esc(d)}</option>`).join('');
  } catch (e) { S.mkErr = e.message; }
  renderMarkets();
}
function renderMarkets() {
  const tb = $('marketsTbl').tBodies[0];
  if (!S.markets) { tb.html = `<tr><td colspan="9" class="empty">${S.mkErr ? `Market data is unavailable (${esc(S.mkErr)}). Pulse works without it.` : 'Loading…'}</td></tr>`; return; }
  const q = $('mkQ').value.trim().toLowerCase(), liq = num($('mkLiq').value) || 0, dex = $('mkDex').value;
  const rows = S.markets.filter(p => {
    const names = (p.tokens || []).map(t => S.mkSym.get(lc(t.id)) || '').join(' ').toLowerCase();
    return (!q || names.includes(q)) && (!liq || p.liquidity_usd >= liq) && (!dex || p.dex_name === dex);
  });
  tb.html = rows.map(p => {
    const ts = (p.tokens || []).map(t => lc(t.id));
    const main = ts.find(a => a !== CFG.weth && a !== CFG.usdg) || ts[0] || '';
    return `<tr class="click" data-token="${esc(main)}" data-pool="${esc(p.id)}"><td><b>${ts.map(a => esc(S.mkSym.get(a) || short(a))).join(' / ')}</b></td><td class="muted">${esc(p.dex_name || '')}</td>
      <td class="r">${fmtUsd(p.price_usd)}</td><td class="r">${fmtPct(p.price_change_percentage_5m)}</td><td class="r">${fmtPct(p.price_change_percentage_1h)}</td><td class="r">${fmtPct(p.price_change_percentage_24h)}</td>
      <td class="r">${fmtUsd(p.volume_usd_24h)}</td><td class="r">${fmtUsd(p.liquidity_usd)}</td><td class="r">${(p.transactions_24h || 0).toLocaleString('en-US')}</td></tr>`;
  }).join('') || '<tr><td colspan="9" class="empty">No pools match.</td></tr>';
}

/* ---------- Trackers ---------- */
function tokCell(L, token) {
  return L ? `<span class="av xs">${avatarHtml(L)}</span><b>${esc(L.symbol || short(L.token))}</b> <span class="muted">${esc(L.name)}</span>` : `<span class="muted">${short(token)}</span>`;
}
function renderTrack() {
  $('favTbl').html = [...S.favs].map(t => {
    const L = S.byToken.get(t);
    return `<tr class="click" data-token="${t}"><td>${tokCell(L, t)}</td><td class="r">${L ? mcText(L) : '—'}</td><td class="r">${L ? (L.graduated ? 'Migrated' : ((L.progress ?? 0) * 100).toFixed(0) + '%') : '—'}</td><td class="r">${L ? L.n : '—'}</td><td class="r">${starHtml(t)}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">Your watchlist is empty. Star a token in Pulse to add it.</td></tr>';
  $('trackList').html = S.wallets.map(w => `<span class="chip">${esc(w.name || short(w.a))} <span class="muted">${w.name ? short(w.a) : ''}</span><button data-unwatch="${w.a}" title="Remove">✕</button></span>`).join('');
  $('trackTbl').html = S.wfeed.map(({ w, curve, tr }) => {
    const L = S.launches.get(curve), p = L ? pairMeta(L.pair) : { sym: '', dec: 18 };
    return `<tr class="${L ? 'click' : ''}" ${L ? `data-token="${L.token}"` : ''}><td class="muted">${fmtAge(tr.ts)}</td><td>${esc(w.name || short(w.a))}</td><td class="${tr.buy ? 'up' : 'down'}">${tr.buy ? 'Buy' : 'Sell'}</td><td>${tokCell(L, curve)}</td><td class="r">${compact(toNum(tr.q, p.dec), 4)} ${esc(p.sym)}</td></tr>`;
  }).join('') || `<tr><td colspan="5" class="empty">${S.wallets.length ? 'Waiting for these wallets to trade…' : 'Add a wallet address to follow its buys and sells live.'}</td></tr>`;
}

/* ---------- Portfolio ---------- */
async function loadPortfolio() {
  if (!S.account || !S.ready) return render();
  S.pf = { loading: true, rows: S.pf?.rows || null }; render();
  try {
    const a = '0x' + padA(S.account), f = { fromBlock: hx(Math.max(1, S.head - 9_000_000)), toBlock: hx(S.head) };
    const [bl, sl] = await batch([['eth_getLogs', [{ ...f, topics: [TOPIC.buy, null, a] }]], ['eth_getLogs', [{ ...f, topics: [TOPIC.sell, a] }]]]);
    if (!bl || !sl) throw new Error('the RPC refused the history lookup');
    const m = new Map(), get = c => { c = lc(c); if (!m.has(c)) m.set(c, { curve: c, inQ: 0n, outQ: 0n, last: 0 }); return m.get(c); };
    for (const l of bl) { if (l.topics[0] !== TOPIC.buy) continue; const e = get(l.address); e.inQ += W(l.data, 0); e.last = Math.max(e.last, Number(l.blockNumber)); }
    for (const l of sl) { if (l.topics[0] !== TOPIC.sell) continue; const e = get(l.address); e.outQ += W(l.data, 1); e.last = Math.max(e.last, Number(l.blockNumber)); }
    const rows = [...m.values()].sort((x, y) => y.last - x.last).slice(0, 40);
    for (const r of rows) r.L = await resolveCurve(r.curve);
    const known = rows.filter(r => r.L);
    await refreshStates(known.map(r => r.L));
    const bals = await batch(known.map(r => call(r.L.token, SEL.balanceOf + padA(S.account))));
    known.forEach((r, i) => { r.bal = bals[i] ? W(bals[i], 0) : null; });
    S.pf = { rows };
  } catch (e) { S.pf = { error: e.message }; }
  refreshEth(); render();
}
function pfCalc(r) {
  const L = r.L; if (!L) return {};
  const p = pairMeta(L.pair), u = pairUsd(p), inQ = toNum(r.inQ, p.dec), outQ = toNum(r.outQ, p.dec);
  const valQ = r.bal != null && L.mcapQ != null ? toNum(r.bal, 18) * L.mcapQ / CFG.supply : null;
  const pnlQ = valQ != null ? outQ + valQ - inQ : null, k = u ?? null;
  return { p, inUsd: k != null ? inQ * k : null, outUsd: k != null ? outQ * k : null, valUsd: k != null && valQ != null ? valQ * k : null, pnlUsd: k != null && pnlQ != null ? pnlQ * k : null, pnlPct: inQ > 0 && pnlQ != null ? pnlQ / inQ * 100 : null };
}
function renderPortfolio() {
  const tb = $('pfTbl'), pf = S.pf, eth = S.ethBal != null ? toNum(S.ethBal, 18) : null;
  let val = 0, inv = 0, pnl = 0;
  const rows = (pf?.rows || []).map(r => ({ r, c: pfCalc(r) }));
  for (const { c } of rows) { val += c.valUsd || 0; inv += c.inUsd || 0; pnl += c.pnlUsd || 0; }
  $('pfKpis').html = `<div class="kpi"><small>ETH balance</small><b>${eth != null ? compact(eth, 4) : '—'}</b><span>${eth != null && S.ethUsd ? fmtUsd(eth * S.ethUsd) : ''}</span></div>
    <div class="kpi"><small>Positions value</small><b>${S.account ? fmtUsd(val) : '—'}</b></div>
    <div class="kpi"><small>Total bought</small><b>${S.account ? fmtUsd(inv) : '—'}</b></div>
    <div class="kpi"><small>Total PnL</small><b class="${pnl >= 0 ? 'up' : 'down'}">${S.account ? (pnl >= 0 ? '+' : '') + fmtUsd(pnl) : '—'}</b></div>`;
  if (!S.account) { tb.html = '<tr><td colspan="7" class="empty">Connect a wallet to see your positions.</td></tr>'; return; }
  if (pf?.error) { tb.html = `<tr><td colspan="7" class="empty">Could not load positions: ${esc(pf.error)}</td></tr>`; return; }
  if (!pf?.rows) { tb.html = '<tr><td colspan="7" class="empty">Reading your trades from the chain…</td></tr>'; return; }
  tb.html = rows.sort((a, b) => (b.c.valUsd || 0) - (a.c.valUsd || 0)).map(({ r, c }) => {
    const L = r.L;
    if (!L) return `<tr><td class="muted">Curve ${short(r.curve)} (older Pons version)</td><td colspan="6"></td></tr>`;
    return `<tr class="click" data-token="${L.token}"><td>${tokCell(L)} ${L.graduated || (L.progress ?? 0) >= 1 ? '<span class="tag" title="Valued at the last bonding-curve price">Migrated</span>' : ''}</td>
      <td class="r">${r.bal != null ? compact(toNum(r.bal, 18)) : '—'}</td><td class="r">${fmtUsd(c.valUsd)}</td><td class="r">${fmtUsd(c.inUsd)}</td><td class="r">${fmtUsd(c.outUsd)}</td>
      <td class="r ${c.pnlUsd >= 0 ? 'up' : 'down'}">${c.pnlUsd != null ? (c.pnlUsd >= 0 ? '+' : '') + fmtUsd(c.pnlUsd) : '—'} ${c.pnlPct != null ? `<span class="muted">${c.pnlPct >= 0 ? '+' : ''}${c.pnlPct.toFixed(0)}%</span>` : ''}</td>
      <td class="r"><span class="tag">Trade</span></td></tr>`;
  }).join('') || '<tr><td colspan="7" class="empty">No Pons curve trades found for this wallet in roughly the last 10 days.</td></tr>';
}

/* ---------- token view ---------- */
const IVS = [[1, '1s'], [15, '15s'], [60, '1m'], [300, '5m'], [900, '15m'], [3600, '1h']];
let chart = null, series = null, volSeries = null, athLine = null, lastBars = [];
function ensureChart() {
  if (chart || !window.LightweightCharts) return;
  chart = LightweightCharts.createChart($('chart'), {
    autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#70748a', fontFamily: 'Inter, sans-serif', fontSize: 11 },
    grid: { vertLines: { color: '#111218' }, horzLines: { color: '#111218' } },
    crosshair: { mode: 0, vertLine: { color: '#3a3d4d', labelBackgroundColor: '#22242d' }, horzLine: { color: '#3a3d4d', labelBackgroundColor: '#22242d' } },
    timeScale: { timeVisible: true, secondsVisible: true, borderColor: '#1c1e26', rightOffset: 6 }, rightPriceScale: { borderColor: '#1c1e26', scaleMargins: { top: 0.1, bottom: 0.22 } },
  });
  series = chart.addCandlestickSeries({ upColor: '#2ebd85', downColor: '#f6465d', borderVisible: false, wickUpColor: '#2ebd85', wickDownColor: '#f6465d', priceFormat: { type: 'custom', minMove: 1e-12, formatter: v => compact(v) } });
  volSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
  chart.subscribeCrosshairMove(p => { const b = p && p.time != null && p.seriesData ? p.seriesData.get(series) : null; legend(b || lastBars[lastBars.length - 1]); });
}
function candles(pts, iv) {                    // pts: sorted [{ts, v, vol}]
  const out = []; let c = null;
  for (const p of pts) {
    if (p.v == null || !Number.isFinite(p.v) || p.v <= 0) continue;
    const t = Math.floor(p.ts / iv) * iv;
    if (!c || t > c.time) { c = { time: t, open: c ? c.close : p.v, high: p.v, low: p.v, close: p.v, vol: 0 }; c.high = Math.max(c.open, p.v); c.low = Math.min(c.open, p.v); out.push(c); }
    else { c.high = Math.max(c.high, p.v); c.low = Math.min(c.low, p.v); c.close = p.v; }
    c.vol += p.vol || 0;
  }
  return out;
}
function unitOf(tk) {                          // what the chart plots: market cap or price, in USD or in the quote asset
  const p = pairMeta(tk.L.pair), u = pairUsd(p), usd = tk.unit === 'usd' && u != null;
  return { p, usd, k: (tk.mode === 'mc' ? CFG.supply : 1) * (usd ? u : 1), kv: usd ? u : 1, label: usd ? 'USD' : p.sym };
}
function legend(b) {
  const tk = S.tk, el = $('legend'); if (!tk || !el) return;
  const o = tk.L || tk.ext || {}, iv = IVS.find(x => x[0] === tk.iv)?.[1] || '';
  if (!b) { el.html = `<b>${esc(o.symbol || '')}</b>`; return; }
  const up = b.close >= b.open, pc = b.open ? (b.close - b.open) / b.open * 100 : 0, c = up ? 'up' : 'down';
  el.html = `<b>${esc(o.symbol || '')}</b> · ${iv} · ${tk.L ? (tk.mode === 'mc' ? 'Market cap' : 'Price') + ' ' + unitOf(tk).label : 'Price USD'} &nbsp; O <span class="${c}">${compact(b.open)}</span> H <span class="${c}">${compact(b.high)}</span> L <span class="${c}">${compact(b.low)}</span> C <span class="${c}">${compact(b.close)}</span> <span class="${c}">${pc >= 0 ? '+' : ''}${pc.toFixed(2)}%</span>`;
}
function renderCbar() {
  const tk = S.tk; if (!tk) return;
  const b = (attr, val, label, on) => `<button ${attr}="${val}" class="${on ? 'on' : ''}">${label}</button>`;
  const p = tk.L ? pairMeta(tk.L.pair) : null;
  $('cbar').html = IVS.map(([s, l]) => b('data-iv', s, l, s === tk.iv)).join('') + '<span class="dv"></span>' +
    (p ? b('data-unit', 'usd', 'USD', tk.unit === 'usd') + b('data-unit', 'quote', esc(p.sym), tk.unit === 'quote') + '<span class="dv"></span>' +
      b('data-mode', 'mc', 'MarketCap', tk.mode === 'mc') + b('data-mode', 'price', 'Price', tk.mode === 'price') + '<span class="dv"></span>' : '') +
    b('data-log', '1', 'Log', tk.log) + '<span class="spacer"></span><span class="muted">Lightweight Charts™ by TradingView</span>';
}
function drawChart() {
  const tk = S.tk; if (!tk) return; ensureChart(); if (!series) { $('chartNote').textContent = 'Chart unavailable.'; return; }
  let bars = [], marks = [];
  if (tk.L) {
    const L = tk.L, u = unitOf(tk), tr = L.trades.slice().sort((a, b) => a.bn - b.bn);
    bars = candles(tr.map(x => { const t = toNum(x.t, 18), q = toNum(x.q, u.p.dec); return { ts: x.ts, v: t ? q / t * u.k : null, vol: q * u.kv }; }), tk.iv);
    for (const x of tr) {
      const tag = x.trader === L.deployer ? 'D' : x.trader === S.account ? '' : S.wallets.some(w => w.a === x.trader) ? 'T' : null;
      if (tag == null) continue;
      marks.push({ time: Math.floor(x.ts / tk.iv) * tk.iv, position: x.buy ? 'belowBar' : 'aboveBar', color: x.buy ? '#2ebd85' : '#f6465d', shape: x.buy ? 'arrowUp' : 'arrowDown', text: tag + (x.buy ? 'B' : 'S') });
    }
  } else if (tk.ohlc) bars = tk.ohlc;
  lastBars = bars;
  series.setData(bars.map(b => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
  volSeries.setData(bars.map(b => ({ time: b.time, value: b.vol || 0, color: b.close >= b.open ? 'rgba(46,189,133,.4)' : 'rgba(246,70,93,.4)' })));
  series.setMarkers(marks.slice(-150));
  if (athLine) { series.removePriceLine(athLine); athLine = null; }
  if (bars.length) { tk.ath = Math.max(...bars.map(b => b.high)); athLine = series.createPriceLine({ price: tk.ath, color: '#7c8cff', lineWidth: 1, lineStyle: 1, axisLabelVisible: true, title: 'ATH' }); }
  chart.priceScale('right').applyOptions({ mode: tk.log ? 1 : 0 });
  if (tk.fit !== bars.length > 0) { chart.timeScale().fitContent(); tk.fit = bars.length > 0; }
  legend(bars[bars.length - 1]);
  $('chartNote').textContent = bars.length ? '' : (tk.loading ? 'Loading history…' : 'No trades to plot yet.');
}
async function openToken(addr) {
  addr = lc(addr);
  const tk = S.tk = { token: addr, L: S.byToken.get(addr) || null, iv: 15, unit: 'usd', mode: 'mc', log: false, btab: 'trades', tf: {}, tab: 'buy', loading: true, params: null, pool: S.pendingPool || null };
  S.pendingPool = null;
  S.recent = [{ t: addr, s: tk.L?.symbol || '' }, ...S.recent.filter(r => r.t !== addr)].slice(0, 12); store('m98recent', S.recent);
  $('tkHead')._k = null; $('tkHead').innerHTML = `<div class="av sm"></div><div class="ttl">${short(addr)}</div>`;
  $('tkTrades').html = '<tr><td colspan="6" class="empty">Loading…</td></tr>';
  renderCbar(); renderPanels(); drawChart();
  if (!S.ready) return;
  try {
    if (!tk.L) tk.L = await resolveToken(addr);
    if (S.tk !== tk) return;
    if (tk.L) {
      const L = tk.L, f = { address: L.curve, topics: [[TOPIC.buy, TOPIC.sell]], toBlock: hx(S.head) };
      let logs;
      try { logs = await rpc('eth_getLogs', [{ ...f, fromBlock: hx(L.block) }]); }
      catch { logs = await rpc('eth_getLogs', [{ ...f, fromBlock: hx(S.head - Math.floor(S.rate * 1800)) }]); }
      const seen = new Set(L.trades.map(t => t.k));
      for (const l of logs) { const tr = parseTrade(l); if (!seen.has(tr.k)) L.trades.push(tr); }
      L.trades.sort((a, b) => a.bn - b.bn);
      L.n = L.nb = L.ns = 0; L.volRaw = 0n; L.traders = new Set(); L.trades.forEach(t => count(L, t));
      if (L.old && L.trades.length) L.ts = L.trades[0].ts;
      await refreshStates(); await loadParams();
    } else await loadPoolMode(tk);
  } catch (e) { toast('Could not load this token: ' + esc(e.message), true); }
  if (S.tk !== tk) return;
  tk.loading = false; renderCbar(); renderPanels(); drawChart(); renderToken();
}
async function loadPoolMode(tk) {               // non-Pons token: on-chain name + DexPaprika candles when available
  const [n, s] = await batch([call(tk.token, SEL.name), call(tk.token, SEL.symbol)]);
  tk.ext = { name: clean(decStr(n)), symbol: clean(decStr(s), 16) };
  try {
    let pool = tk.pool;
    if (!pool) { const j = await (await fetch(`${CFG.dexApi}/tokens/${tk.token}/pools?limit=1&order_by=volume_usd&sort=desc`)).json(); pool = j.pools?.[0]?.id; }
    if (pool) {
      const j = await (await fetch(`${CFG.dexApi}/pools/${pool}/ohlcv?start=-24h&interval=5m&limit=288`)).json();
      tk.ohlc = (Array.isArray(j) ? j : []).map(c => ({ time: Math.floor(Date.parse(c.time_open) / 1000), open: +c.open, high: +c.high, low: +c.low, close: +c.close, vol: +c.volume || 0 })).filter(c => c.time && c.close > 0).sort((a, b) => a.time - b.time);
    }
  } catch { }
}
async function loadParams() {
  const tk = S.tk, L = tk?.L; if (!L) return;
  const p = pairMeta(L.pair), who = S.account || ZERO;
  const calls = [call(L.curve, SEL.feeBps), call(L.curve, SEL.creatorTaxBps), call(L.curve, SEL.sellableTokens), call(L.curve, SEL.snipe + padA(who))];
  if (S.account) {
    calls.push(['eth_getBalance', [S.account, 'latest']], call(L.token, SEL.balanceOf + padA(S.account)));
    if (!p.native) calls.push(call(L.pair, SEL.balanceOf + padA(S.account)));
  }
  const r = await batch(calls);
  if (S.tk !== tk) return;
  tk.params = { fee: r[0] ? W(r[0], 0) : 100n, tax: r[1] ? W(r[1], 0) : 0n, sellable: r[2] ? W(r[2], 0) : null, snipe: r[3] ? W(r[3], 0) : 0n, known: !!r[0] };
  if (S.account) { S.ethBal = r[4] ? BigInt(r[4]) : S.ethBal; tk.tokBal = r[5] ? W(r[5], 0) : null; tk.pairBal = p.native ? S.ethBal : (r[6] ? W(r[6], 0) : null); renderAcct(); }
  else { tk.tokBal = tk.pairBal = null; }
  updateQuote(); renderSide();
}
function agg(L) {                              // per-wallet totals from curve trades (transfers between wallets are not seen)
  const key = L.trades.length + ':' + L.mcapQ;
  if (L._agg && L._aggKey === key) return L._agg;
  const p = pairMeta(L.pair), m = new Map(), px = L.mcapQ != null ? L.mcapQ / CFG.supply : 0;
  for (const tr of L.trades) {
    let e = m.get(tr.trader); if (!e) m.set(tr.trader, e = { a: tr.trader, b: 0, s: 0, tok: 0, n: 0 });
    const q = toNum(tr.q, p.dec), t = toNum(tr.t, 18); e.n++;
    if (tr.buy) { e.b += q; e.tok += t; } else { e.s += q; e.tok -= t; }
  }
  const rows = [...m.values()]; for (const e of rows) { e.tok = Math.max(0, e.tok); e.val = e.tok * px; e.pnl = e.s + e.val - e.b; }
  L._aggKey = key; return (L._agg = rows);
}
function whoHtml(L, a) {
  const w = S.wallets.find(x => x.a === a);
  const tag = a === S.account ? '<span class="tg acc">YOU</span>' : a === L.deployer ? '<span class="tg down">DEV</span>' : w ? `<span class="tg">${esc(w.name || 'TRACKED')}</span>` : '';
  return `${tag}<a href="${CFG.explorer}/address/${a}" target="_blank" rel="noopener">${short(a)}</a>`;
}
function renderSide() {                        // 5m activity + your stats + token info tiles
  const tk = S.tk, L = tk?.L; if (!L) { $('volBox').html = ''; $('posPanel').hidden = true; return; }
  const p = pairMeta(L.pair), u = pairUsd(p), money = q => u != null ? fmtUsd(q * u) : compact(q, 3) + ' ' + esc(p.sym);
  const now = Date.now() / 1000, rec = L.trades.filter(t => t.ts > now - 300);
  let bq = 0, sq = 0, bn = 0, sn = 0; for (const t of rec) { const q = toNum(t.q, p.dec); t.buy ? (bq += q, bn++) : (sq += q, sn++); }
  $('volBox').html = `<div><small>5m Vol</small><b>${money(bq + sq)}</b></div><div><small>Buys</small><b class="up">${bn} / ${money(bq)}</b></div><div><small>Sells</small><b class="down">${sn} / ${money(sq)}</b></div><div><small>Net Vol.</small><b class="${bq - sq >= 0 ? 'up' : 'down'}">${bq - sq < 0 ? '-' : ''}${money(Math.abs(bq - sq))}</b></div>`;
  const el = $('posPanel');
  if (!S.account) { el.hidden = true; return; }
  const me = agg(L).find(e => e.a === S.account) || { b: 0, s: 0 }, hold = tk.tokBal != null && L.mcapQ != null ? toNum(tk.tokBal, 18) * L.mcapQ / CFG.supply : 0, pnl = me.s + hold - me.b;
  el.hidden = false;
  el.html = `<div class="four"><div><small>Bought</small><b class="up">${money(me.b)}</b></div><div><small>Sold</small><b class="down">${money(me.s)}</b></div><div><small>Holding</small><b>${money(hold)}</b></div><div><small>PnL</small><b class="${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : '-'}${money(Math.abs(pnl))}${me.b > 0 ? ` (${(pnl / me.b * 100).toFixed(0)}%)` : ''}</b></div></div>`;
}
function renderToken() {
  const tk = S.tk, L = tk.L, o = L || tk.ext || {};
  const head = $('tkHead'), key = tk.token + (o.symbol || '') + '|' + (o.logo || '') + S.favs.has(tk.token) + JSON.stringify(L?.links || 0);
  if (head._k !== key) {
    head._k = key;
    if (o.symbol) { const r = S.recent.find(x => x.t === tk.token); if (r && r.s !== o.symbol) { r.s = o.symbol; store('m98recent', S.recent); } }
    head.innerHTML = `<div class="av sm">${avatarHtml(o)}</div><div><div class="ttl">${esc(o.symbol || short(tk.token))} <span class="muted">${esc(o.name || '')}</span><button class="cp" data-cp="${tk.token}" title="Copy address">${ic('copy')}</button>${starHtml(tk.token)}</div>
      <div class="m2"><span class="age" id="tkAge"></span>${L ? linksHtml(L) : ''}<a href="${CFG.explorer}/token/${tk.token}" target="_blank" rel="noopener" title="Explorer">${ic('ext')}</a><span class="muted">${short(tk.token)}</span></div></div>
      <div class="big" id="tkBig"></div><div class="stats" id="tkStats"></div>`;
  }
  const st = $('tkStats'); if (!st) return;
  if (!L) { st.html = ''; $('tkBig').html = ''; $('btabs').html = ''; if (!tk.loading) $('tkTrades').html = '<tr><td class="empty">Live trades are available for tokens on a Pons bonding curve.</td></tr>'; return; }
  const p = pairMeta(L.pair), u = pairUsd(p), mc = mcOf(L), pr = L.progress ?? 0, money = q => u != null ? fmtUsd(q * u) : compact(q, 3) + ' ' + esc(p.sym);
  $('tkAge').textContent = fmtAge(L.ts); $('tkBig').html = mcText(L);
  const S1 = (l, v, c = '') => `<div class="stat"><small>${l}</small><b class="${c}">${v}</b></div>`;
  st.html = S1('Price', mc != null ? '$' + compact(mc / CFG.supply) : L.mcapQ != null ? compact(L.mcapQ / CFG.supply) + ' ' + esc(p.sym) : '—') +
    S1('Raised', L.real != null ? compact(toNum(L.real, p.dec), 3) + ' ' + esc(p.sym) : '—') + S1('Supply', '1B') +
    S1('B.Curve', L.graduated ? 'Migrated' : (pr * 100).toFixed(2) + '%', 'up') + S1('Tax', L.tax != null ? L.tax + '%' : '—') +
    S1('Volume', volText(L)) + S1('Dev H.', L.devPct != null ? L.devPct.toFixed(2) + '%' : '—', L.devPct > 20 ? 'down' : '') + S1('Traders', L.traders.size);
  const rows = agg(L), holders = rows.filter(e => e.tok > 0);
  const tab = (k, l) => `<button data-btab="${k}" class="${tk.btab === k ? 'on' : ''}">${l}</button>`, flt = (k, l) => `<button data-tf="${k}" class="${tk.tf[k] ? 'on' : ''}">${l}</button>`;
  $('btabs').html = tab('trades', 'Trades') + tab('holders', `Holders (${holders.length})`) + tab('top', 'Top Traders') + '<span class="spacer"></span>' + (tk.btab === 'trades' ? flt('mine', 'Mine') + flt('tracked', 'Tracked') + flt('dev', 'Dev') : '<span class="muted">Estimated from curve trades</span>');
  let th, body;
  if (tk.btab === 'trades') {
    const f = tk.tf, any = f.mine || f.tracked || f.dev;
    const list = L.trades.filter(t => !any || (f.mine && t.trader === S.account) || (f.dev && t.trader === L.deployer) || (f.tracked && S.wallets.some(w => w.a === t.trader))).slice(-100).reverse();
    th = '<tr><th>Age</th><th>Type</th><th class="r">MC</th><th class="r">Amount</th><th class="r">Total</th><th class="r">Trader</th><th></th></tr>';
    body = list.map(tr => `<tr><td class="muted">${fmtAge(tr.ts)}</td><td class="${tr.buy ? 'up' : 'down'}">${tr.buy ? 'Buy' : 'Sell'}</td><td class="r">${u != null ? fmtUsd(tradeMc(L, tr)) : compact(tradeMc(L, tr))}</td>
      <td class="r">${compact(toNum(tr.t, 18))}</td><td class="r ${tr.buy ? 'up' : 'down'}">${money(toNum(tr.q, p.dec))}</td><td class="r">${whoHtml(L, tr.trader)}</td>
      <td class="r"><a href="${CFG.explorer}/tx/${esc(tr.tx)}" target="_blank" rel="noopener" class="muted" title="Transaction">${ic('ext')}</a></td></tr>`).join('') || `<tr><td colspan="7" class="empty">${tk.loading ? 'Loading…' : 'No trades.'}</td></tr>`;
  } else if (tk.btab === 'holders') {
    th = '<tr><th>#</th><th>Wallet</th><th class="r">Tokens</th><th class="r">% Supply</th><th class="r">Value</th><th class="r">Bought</th><th class="r">Sold</th></tr>';
    body = holders.sort((a, b) => b.tok - a.tok).slice(0, 100).map((e, i) => `<tr><td class="muted">${i + 1}</td><td>${whoHtml(L, e.a)}</td><td class="r">${compact(e.tok)}</td><td class="r">${(e.tok / CFG.supply * 100).toFixed(2)}%</td><td class="r">${money(e.val)}</td><td class="r up">${money(e.b)}</td><td class="r down">${money(e.s)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No holders yet.</td></tr>';
  } else {
    th = '<tr><th>#</th><th>Wallet</th><th class="r">Bought</th><th class="r">Sold</th><th class="r">Holding</th><th class="r">PnL</th><th class="r">Txns</th></tr>';
    body = rows.slice().sort((a, b) => b.pnl - a.pnl).slice(0, 100).map((e, i) => `<tr><td class="muted">${i + 1}</td><td>${whoHtml(L, e.a)}</td><td class="r up">${money(e.b)}</td><td class="r down">${money(e.s)}</td><td class="r">${money(e.val)}</td><td class="r ${e.pnl >= 0 ? 'up' : 'down'}">${e.pnl >= 0 ? '+' : '-'}${money(Math.abs(e.pnl))}</td><td class="r">${e.n}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No traders yet.</td></tr>';
  }
  $('tkTh').html = th; $('tkTrades').html = body;
  renderSide();
  if (tk.redraw) { tk.redraw = false; drawChart(); updateQuote(); }
}
function renderPanels() {
  const tk = S.tk, L = tk.L, tp = $('tradePanel'), ip = $('infoPanel');
  if (!L) {
    tp.innerHTML = `<h4>Trade</h4><p class="desc">${tk.loading ? 'Loading…' : 'This token is not a known Pons v2 launch, so direct trading is not wired up for it yet (Uniswap pools).'}</p>`;
    ip.innerHTML = `<h4>Token Info</h4><div class="kv"><span>Token</span><b><a href="${CFG.explorer}/token/${tk.token}" target="_blank" rel="noopener">${short(tk.token)}</a></b></div>`;
    renderSide(); return;
  }
  const p = pairMeta(L.pair), done = L.graduated || (L.progress ?? 0) >= 1, buy = tk.tab === 'buy', cfg = S.presets[S.preset][buy ? 'buy' : 'sell'];
  const prow = `<div class="prow">${[0, 1, 2].map(i => `<button data-preset="${i}" class="${i === S.preset ? 'on' : ''}">PRESET ${i + 1}</button>`).join('')}<button class="icb" data-act="tset" title="Trading settings">${ic('sliders')}</button></div>`;
  if (done) tp.innerHTML = `<h4>Trade</h4><p class="desc">The bonding curve is complete: this token now trades in a Uniswap v4 pool. Execution on migrated pools is not wired into this terminal yet.</p><a class="btn block" href="https://ponsfamily.com/" target="_blank" rel="noopener">Open Pons</a>`;
  else {
    const unit = buy ? p.sym : (L.symbol || 'TOKEN'), keep = $('amtIn')?.value || '';
    const presets = buy ? (p.native ? ['0.01', '0.05', '0.1', '0.5'] : ['10', '50', '100', '500']).map(v => `<button data-amt="${v}">${v}</button>`).join('') : [25, 50, 75, 100].map(v => `<button data-pct="${v}">${v}%</button>`).join('');
    tp.innerHTML = `<div class="tabs"><button data-tab="buy" class="buy ${buy ? 'on' : ''}">Buy</button><button data-tab="sell" class="sell ${buy ? '' : 'on'}">Sell</button></div>
      <div class="amtbox"><div class="amt"><small>AMOUNT</small><input id="amtIn" inputmode="decimal" placeholder="0.0" autocomplete="off" value="${tk.keepAmt ? esc(keep) : ''}"><span>${p.native && buy ? ic('eth') : esc(unit)}</span></div><div class="presets">${presets}</div></div>
      <div class="sum"><span title="Slippage">${ic('pct')}${esc(cfg.slip)}%</span><span title="Gas price">${ic('gas')}${cfg.gasMode === 'custom' && cfg.gas ? esc(cfg.gas) + ' gwei' : 'Auto'}</span>${buy ? `<span title="Max creator tax">Max tax ${cfg.maxTax !== '' ? esc(cfg.maxTax) + '%' : 'Off'}</span>` : ''}<button class="icb" data-act="tset" title="Trading settings">${ic('sliders')}</button></div>
      <div id="quoteBox"></div>
      <button class="btn block ${buy ? 'buy' : 'sell'}" id="execBtn">${buy ? 'Buy' : 'Sell'}</button>
      <p class="warn" id="tradeWarn"></p>${prow}`;
    tk.keepAmt = false; updateQuote();
  }
  const links = Object.entries(L.links || {}).filter(([, u]) => u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${k}</a>`).join(' · ');
  const tile = (v, l, c = '') => `<div class="tile"><b class="${c}">${v}</b><small>${l}</small></div>`, prm = tk.params;
  ip.innerHTML = `<h4>Token Info</h4><div class="tiles">${tile(L.tax != null ? L.tax + '%' : '—', 'Creator tax', L.tax > 5 ? 'down' : 'up')}${tile(L.devPct != null ? L.devPct.toFixed(2) + '%' : '—', 'Dev H.', L.devPct > 20 ? 'down' : 'up')}${tile(prm ? (Number(prm.snipe) / 100).toFixed(1) + '%' : '—', 'Snipe tax now', prm && prm.snipe > 0n ? 'down' : 'up')}
      ${tile(prm ? (Number(prm.fee) / 100).toFixed(2) + '%' : '—', 'Protocol fee')}${tile(L.traders.size, 'Traders')}${tile(`<span class="up">${L.nb}</span> / <span class="down">${L.ns}</span>`, 'Buys / Sells')}</div>
    ${L.desc ? `<p class="desc">${esc(L.desc)}</p>` : ''}
    <div class="kv"><span>Token</span><b><a href="${CFG.explorer}/token/${L.token}" target="_blank" rel="noopener">${short(L.token)}</a></b></div>
    <div class="kv"><span>Curve</span><b><a href="${CFG.explorer}/address/${L.curve}" target="_blank" rel="noopener">${short(L.curve)}</a></b></div>
    <div class="kv"><span>Creator</span><b><a href="${CFG.explorer}/address/${L.deployer}" target="_blank" rel="noopener">${short(L.deployer)}</a></b></div>
    <div class="kv"><span>Quote asset</span><b>${esc(p.sym)}</b></div>${links ? `<div class="kv"><span>Links</span><b>${links}</b></div>` : ''}`;
  renderSide();
}

/* ---------- trading settings ---------- */
const TS = { pre: 0, side: 'buy' };
function openTset(pre) {
  if (pre != null) TS.pre = pre;
  const c = S.presets[TS.pre][TS.side], buy = TS.side === 'buy', seg = (attr, val, label, on, cls = '') => `<button ${attr}="${val}" class="${on ? 'on ' + cls : ''}">${label}</button>`;
  $('tsPre').innerHTML = [0, 1, 2].map(i => seg('data-tsp', i, 'PRESET ' + (i + 1), i === TS.pre)).join('');
  $('tsSide').innerHTML = seg('data-tss', 'buy', 'Buy settings', buy, 'buy') + seg('data-tss', 'sell', 'Sell settings', !buy, 'sell');
  const box = (k, unit, label, ph, tip) => `<div class="tbox" title="${tip}"><div><input data-ts="${k}" inputmode="decimal" placeholder="${ph}" value="${esc(c[k])}"><span>${unit}</span></div><small>${label}</small></div>`;
  $('tsBody').innerHTML = `<div class="trow"><label>Gas</label><div class="seg2">${seg('data-gm', 'auto', 'Auto', c.gasMode !== 'custom')}${seg('data-gm', 'custom', 'Custom', c.gasMode === 'custom')}</div></div>
    <div class="trow"><label>Gas Amount</label><div class="tin"><span>GWEI</span><input data-ts="gas" inputmode="decimal" ${c.gasMode !== 'custom' ? 'disabled' : ''} placeholder="${S.gas != null ? compact(S.gas, 3) : '0.0'}" value="${c.gasMode === 'custom' ? esc(c.gas) : ''}"><em>${S.gas != null ? 'now ' + compact(S.gas, 3) : ''}</em></div></div>
    <div class="trow"><label title="The order is refused when the network gas price is above this">Max Auto Gas</label><div class="tin"><span>MAX GWEI</span><input data-ts="maxGas" inputmode="decimal" placeholder="Off" value="${esc(c.maxGas)}"></div></div>
    <div class="tgrid">${box('slip', '%', 'SLIPPAGE', '5', 'Maximum price movement you accept')}${buy ? box('maxTax', '%', 'MAX TAX', 'Off', 'Refuse the buy when the creator tax is above this') + box('maxSnipe', '%', 'MAX SNIPE TAX', 'Off', 'Refuse the buy while the anti-snipe tax is above this') : ''}</div>`;
  $('tset').hidden = false;
}
function tsApply() { savePrefs(); ctlState(); if (S.tk?.L && !$('view-token').hidden) { S.tk.keepAmt = true; renderPanels(); } render(); }

/* ---------- quoting & execution ---------- */
function quote(L, prm, buy, amt, slipPct) {    // reproduces the curve's constant-product pricing, fees included
  if (L.qR == null || !prm || amt <= 0n) return null;
  const slip = BigInt(Math.round(slipPct * 100));
  if (buy) {
    const fees = prm.fee + prm.tax + prm.snipe > 9900n ? 9900n : prm.fee + prm.tax + prm.snipe;
    const net = amt * (10000n - fees) / 10000n;
    let out = L.tR * net / (L.qR + net), partial = false;
    if (prm.sellable != null && out > prm.sellable) { out = prm.sellable; partial = true; }
    return { out, min: out * (10000n - slip) / 10000n, fees, partial, impact: Number(net * 10000n / (L.qR + net)) / 100 };
  }
  const gross = L.qR * amt / (L.tR + amt), fees = prm.fee + prm.tax;
  const out = gross * (10000n - fees) / 10000n;
  return { out, min: out * (10000n - slip) / 10000n, fees, impact: Number(amt * 10000n / (L.tR + amt)) / 100 };
}
function updateQuote() {
  const tk = S.tk, L = tk?.L, box = $('quoteBox'); if (!L || !box) return;
  const p = pairMeta(L.pair), buy = tk.tab === 'buy', amt = parseUnits($('amtIn').value, buy ? p.dec : 18), slip = num(S.presets[S.preset][buy ? 'buy' : 'sell'].slip) || 5;
  const q = quote(L, tk.params, buy, amt, slip), sym = esc(L.symbol || 'TOKEN'), bal = buy ? tk.pairBal : tk.tokBal;
  let h = S.account ? `<div class="kv"><span>Balance</span><b>${bal != null ? compact(toNum(bal, buy ? p.dec : 18), 4) : '—'} ${buy ? esc(p.sym) : sym}</b></div>` : '';
  if (q) {
    h += `<div class="kv"><span>You receive ≈</span><b>${compact(toNum(q.out, buy ? 18 : p.dec), 4)} ${buy ? sym : esc(p.sym)}</b></div>
      <div class="kv"><span>Minimum received</span><b>${compact(toNum(q.min, buy ? 18 : p.dec), 4)}</b></div>
      <div class="kv"><span>Fees and taxes</span><b>${(Number(q.fees) / 100).toFixed(2)}%</b></div>
      <div class="kv"><span>Price impact</span><b class="${q.impact > 5 ? 'down' : ''}">${q.impact.toFixed(2)}%</b></div>`;
  }
  box.html = h;
  let w = '';
  if (q?.partial) w = 'This buy is larger than what is left on the curve: it will fill partially and the rest is refunded.';
  else if (tk.params && tk.params.snipe > 0n && buy) w = `Anti-snipe tax is active: ${(Number(tk.params.snipe) / 100).toFixed(1)}% on this buy.`;
  else if (bal != null && amt > bal) w = 'Insufficient balance.';
  $('tradeWarn').textContent = w;
  $('execBtn').textContent = !S.account ? 'Connect wallet' : buy ? `Buy ${L.symbol || ''}` : `Sell ${L.symbol || ''}`;
}
function setAccount(a) {
  S.account = a ? lc(a) : null; S.ethBal = null; S.pf = null;
  if (a) store('m98conn', 1); else { try { localStorage.removeItem('m98conn'); } catch { } }
  refreshEth(); if (S.tk) loadParams(); if (S.account && S.ready) loadPortfolio(); render();
}
async function connect() {
  if (!window.ethereum) throw new Error('No wallet detected (MetaMask, Rabby…). The site must be served over http(s), not opened as a file.');
  const acc = await ethereum.request({ method: 'eth_requestAccounts' });
  setAccount(acc[0]);
}
const tryConnect = () => connect().catch(e => toast(esc(e.code === 4001 ? 'Connection request rejected.' : e.message), true));
async function ensureChain() {
  if (!S.account) await connect();
  if (parseInt(await ethereum.request({ method: 'eth_chainId' }), 16) === CFG.chainId) return;
  try { await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CFG.chainHex }] }); }
  catch (e) {
    if (e.code !== 4902) throw e;
    await ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CFG.chainHex, chainName: CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [CFG.rpcDefault], blockExplorerUrls: [CFG.explorer] }] });
  }
}
async function refreshEth() { if (!S.account) return; try { S.ethBal = BigInt(await rpc('eth_getBalance', [S.account, 'latest'])); } catch { } renderAcct(); }
async function sendTx(tx, label) {
  const hash = await ethereum.request({ method: 'eth_sendTransaction', params: [{ from: S.account, ...tx }] });
  toast(`${esc(label)} submitted · ${txLink(hash)}`);
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 1000));
    let rc = null; try { rc = await rpc('eth_getTransactionReceipt', [hash]); } catch { }
    if (rc) { if (rc.status !== '0x1') throw new Error(label + ' reverted'); return hash; }
  }
  throw new Error(label + ': no confirmation after 2 minutes, check the explorer');
}
async function approveIfNeeded(token, spender, amt) {
  const r = await rpc('eth_call', [{ to: token, data: SEL.allowance + padA(S.account) + padA(spender) }, 'latest']);
  if (W(r, 0) >= amt) return;
  await sendTx({ to: token, data: SEL.approve + padA(spender) + pad(amt) }, 'Approval');
}
async function trade(L, buy, amt, prm, pre) {
  await ensureChain();
  const p = pairMeta(L.pair), cfg = pre[buy ? 'buy' : 'sell'];
  if (num(cfg.maxGas) > 0 && S.gas != null && S.gas > num(cfg.maxGas)) throw new Error(`Gas is ${compact(S.gas, 3)} gwei, above your ${cfg.maxGas} gwei limit`);
  const gas = cfg.gasMode === 'custom' && num(cfg.gas) > 0 ? { gasPrice: '0x' + BigInt(Math.round(num(cfg.gas) * 1e9)).toString(16) } : {};
  if (p.pending) throw new Error('Quote asset still loading, try again');
  if (!prm || !prm.known) {                    // always re-read fees and reserves before signing
    const r = await batch([call(L.curve, SEL.feeBps), call(L.curve, SEL.creatorTaxBps), call(L.curve, SEL.sellableTokens), call(L.curve, SEL.snipe + padA(S.account)), call(L.curve, SEL.getReserves)]);
    if (!r[0] || !r[4]) throw new Error('Could not read the curve, order cancelled');
    prm = { fee: W(r[0], 0), tax: r[1] ? W(r[1], 0) : 0n, sellable: r[2] ? W(r[2], 0) : null, snipe: r[3] ? W(r[3], 0) : 0n, known: true };
    L.qR = W(r[4], 0); L.tR = W(r[4], 1);
  }
  if (buy && cfg.maxTax !== '' && num(cfg.maxTax) >= 0 && Number(prm.tax) / 100 > num(cfg.maxTax)) throw new Error(`Creator tax is ${Number(prm.tax) / 100}%, above your ${cfg.maxTax}% limit`);
  if (buy && cfg.maxSnipe !== '' && num(cfg.maxSnipe) >= 0 && Number(prm.snipe) / 100 > num(cfg.maxSnipe)) throw new Error(`Anti-snipe tax is ${Number(prm.snipe) / 100}% right now, above your ${cfg.maxSnipe}% limit`);
  const q = quote(L, prm, buy, amt, num(cfg.slip) || 5);
  if (!q || q.out <= 0n) throw new Error('Could not price this order');
  if (buy) {
    if (!p.native) await approveIfNeeded(L.pair, L.curve, amt);
    const tx = { to: L.curve, data: SEL.buy + pad(amt) + pad(q.min) + padA(S.account), ...gas };
    if (p.native) tx.value = '0x' + amt.toString(16);
    return sendTx(tx, `Buy ${L.symbol}`);
  }
  await approveIfNeeded(L.token, L.curve, amt);
  return sendTx({ to: L.curve, data: SEL.sell + pad(amt) + pad(q.min) + padA(S.account), ...gas }, `Sell ${L.symbol}`);
}
async function runTrade(L, buy, amt, prm, pre, btn) {
  if (btn) btn.disabled = true;
  try {
    if (amt <= 0n) throw new Error('Enter an amount');
    const h = await trade(L, buy, amt, prm, pre);
    note(`${buy ? 'Bought' : 'Sold'} <a href="#t/${L.token}">${esc(L.symbol)}</a> · ${txLink(h)}`); L.dirty = true; loadParams(); refreshEth(); loadPortfolio();
  } catch (e) { toast(esc(e.code === 4001 ? 'Transaction rejected in wallet.' : (e.shortMessage || e.message || 'Error')), true); }
  finally { if (btn) btn.disabled = false; }
}

/* ---------- navigation & events ---------- */
function route() {
  const h = location.hash.slice(1) || 'pulse', m = h.match(/^t\/(0x[0-9a-fA-F]{40})$/);
  const view = m ? 'token' : ['markets', 'track', 'portfolio'].includes(h) ? h : 'pulse';
  S.view = view;
  for (const v of ['pulse', 'markets', 'track', 'portfolio', 'token']) $('view-' + v).hidden = v !== view;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === view));
  closeMenus(); $('searchResults').hidden = true;
  if (view === 'token') { if (!S.tk || S.tk.token !== lc(m[1])) openToken(m[1]); }
  else S.tk = null;
  if (view === 'markets') loadMarkets();
  render();
}
function toggleFav(t) {
  t = lc(t); S.favs.has(t) ? S.favs.delete(t) : S.favs.add(t);
  store('m98favs', [...S.favs]); if (!S.byToken.has(t) && S.ready) resolveToken(t); render();
}
function searchResults() {
  const v = $('searchInput').value.trim(), box = $('searchResults');
  if (!v) { box.hidden = true; return; }
  const q = v.toLowerCase(); let h = '';
  if (isAddr(v)) h += `<a href="#t/${lc(v)}">Open <b>${short(v)}</b></a>`;
  h += [...S.launches.values()].filter(L => `${L.symbol} ${L.name}`.toLowerCase().includes(q) || L.token === q).sort((a, b) => (mcOf(b) || 0) - (mcOf(a) || 0)).slice(0, 8)
    .map(L => `<a href="#t/${L.token}"><span class="av xs">${avatarHtml(L)}</span><b>${esc(L.symbol)}</b> <span>${esc(L.name)}</span><span class="muted">${mcText(L)}</span></a>`).join('');
  box.innerHTML = h || '<a>No match in the current window. Paste the token address instead.</a>';
  box.hidden = false;
}
function loadPrefs() {
  const s = load('m98term', {});
  if (s.rpc) S.rpc = s.rpc; if (Array.isArray(s.presets) && s.presets.length === 3) S.presets = s.presets.map(x => typeof x === 'object' && x ? { buy: { ...mkPre(5).buy, ...x.buy }, sell: { ...mkPre(5).sell, ...x.sell } } : mkPre(Number(x) || 5));
  if (s.preset != null) S.preset = +s.preset || 0; if (s.logos != null) S.logos = !!s.logos; if (s.notif != null) S.notif = !!s.notif; if (s.strip) S.strip = s.strip;
  const c = load('m98cols', {}); for (const k of ['new', 'hot']) if (c[k]) { if (c[k].amt >= 0) S.cols[k].amt = +c[k].amt; if (c[k].pre >= 0 && c[k].pre < 3) S.cols[k].pre = +c[k].pre; }
  S.filters = { new: {}, hot: {}, grad: {}, ...load('m98filters', {}) };
  S.favs = new Set(load('m98favs', []).filter(isAddr).map(lc));
  S.wallets = load('m98wallets', []).filter(w => w && isAddr(w.a));
  S.recent = load('m98recent', []).filter(r => r && isAddr(r.t)).slice(0, 12);
  document.querySelectorAll('.i[data-i]').forEach(el => { el.innerHTML = ICON[el.dataset.i] || ''; });
  buildCtl();
}
const savePrefs = () => store('m98term', { rpc: S.rpc, presets: S.presets, preset: S.preset, logos: S.logos, notif: S.notif, strip: S.strip });

document.addEventListener('click', e => {
  const t = e.target, tk = S.tk, on = sel => t.closest(sel);
  if (!on('.acct')) closeMenus();
  if (!on('.search')) $('searchResults').hidden = true;
  let el;
  if ((el = on('[data-fav]'))) { e.preventDefault(); toggleFav(el.dataset.fav); return; }
  if ((el = on('[data-cp]'))) { copy(el.dataset.cp); return; }
  if ((el = on('[data-qb]'))) { const L = S.byToken.get(el.dataset.qb), c = S.cols[el.dataset.col]; if (L) runTrade(L, true, parseUnits(String(c.amt), 18), null, S.presets[c.pre], el); return; }
  if ((el = on('[data-unwatch]'))) { S.wallets = S.wallets.filter(w => w.a !== el.dataset.unwatch); store('m98wallets', S.wallets); render(); return; }
  if ((el = on('[data-strip]'))) { S.strip = el.dataset.strip; savePrefs(); renderStrip(); return; }
  if ((el = on('[data-cpre]'))) { const [c, i] = el.dataset.cpre.split(':'); S.cols[c].pre = +i; saveCols(); ctlState(); render(); return; }
  if ((el = on('[data-filter]'))) { openFilters(el.dataset.filter); return; }
  if ((el = on('[data-act]'))) {
    closeMenus(); const a = el.dataset.act;
    if (a === 'settings') openSettings(); else if (a === 'notes') openNotes(); else if (a === 'logout') setAccount(null);
    else if (a === 'tset') { TS.side = el.dataset.col ? 'buy' : (S.tk?.tab || 'buy'); openTset(el.dataset.col ? S.cols[el.dataset.col].pre : S.preset); }
    return;
  }
  if (on('#connectBtn')) { tryConnect(); return; }
  if (on('#balBtn')) { $('balMenu').hidden ? openMenu('balMenu') : closeMenus(); return; }
  if (on('#avBtn')) { $('avMenu').hidden ? openMenu('avMenu') : closeMenus(); return; }
  if (on('a[href]')) return;
  if ((el = on('[data-token]')) && el.dataset.token) { S.pendingPool = el.dataset.pool || null; location.hash = '#t/' + el.dataset.token; return; }
  if (t.dataset.fcol) { readFilters(); openFilters(t.dataset.fcol); return; }
  if (t.id === 'fApply') { readFilters(); $('filters').hidden = true; render(); return; }
  if (t.id === 'fReset') { S.filters[S.fcol] = {}; store('m98filters', S.filters); ctlState(); openFilters(S.fcol); render(); return; }
  if (tk && (t.dataset.iv || t.dataset.unit || t.dataset.mode || t.dataset.log)) {
    if (t.dataset.iv) { tk.iv = +t.dataset.iv; tk.fit = null; } if (t.dataset.unit) tk.unit = t.dataset.unit; if (t.dataset.mode) tk.mode = t.dataset.mode; if (t.dataset.log) tk.log = !tk.log;
    renderCbar(); drawChart(); return;
  }
  if (tk && t.dataset.btab) { tk.btab = t.dataset.btab; renderToken(); return; }
  if (tk && t.dataset.tf) { tk.tf[t.dataset.tf] = !tk.tf[t.dataset.tf]; renderToken(); return; }
  if (t.dataset.tsp != null) { TS.pre = +t.dataset.tsp; openTset(); return; }
  if (t.dataset.tss) { TS.side = t.dataset.tss; openTset(); return; }
  if (t.dataset.gm) { S.presets[TS.pre][TS.side].gasMode = t.dataset.gm; tsApply(); openTset(); return; }
  if (t.id === 'tsDone') { tsApply(); $('tset').hidden = true; return; }
  if (t.dataset.tab && tk) { tk.tab = t.dataset.tab; tk.exact = null; renderPanels(); return; }
  if (t.dataset.preset != null && tk) { S.preset = +t.dataset.preset; savePrefs(); tk.keepAmt = true; renderPanels(); return; }
  if (t.dataset.amt) { $('amtIn').value = t.dataset.amt; updateQuote(); return; }
  if (t.dataset.pct && tk?.tokBal != null) { const v = tk.tokBal * BigInt(t.dataset.pct) / 100n; $('amtIn').value = (Number(v / 10n ** 12n) / 1e6).toString(); tk.exact = v; updateQuote(); return; }
  if (t.id === 'execBtn' && tk?.L) {
    if (!S.account) { tryConnect(); return; }
    const buy = tk.tab === 'buy', p = pairMeta(tk.L.pair);
    runTrade(tk.L, buy, !buy && tk.exact ? tk.exact : parseUnits($('amtIn').value, buy ? p.dec : 18), tk.params, S.presets[S.preset], t); return;
  }
  if (t.id === 'pfRefresh') { S.account ? loadPortfolio() : tryConnect(); return; }
  if (on('#settingsBtn')) { openSettings(); return; }
  if (t.id === 'notesClear') { S.notes = []; openNotes(); return; }
  if (t.dataset.close != null || t.classList.contains('modal')) { document.querySelectorAll('.modal').forEach(m => { m.hidden = true; }); return; }
  if (t.id === 'setSave') {
    const old = S.rpc; S.rpc = safeUrl($('setRpc').value) || CFG.rpcDefault; S.logos = $('setLogos').checked; S.notif = $('setNotif').checked;
    savePrefs();
    if (S.rpc !== old) location.reload(); else { $('settings').hidden = true; ctlState(); if (S.tk) renderPanels(); render(); }
  }
});
function openSettings() { $('setRpc').value = S.rpc; $('setLogos').checked = S.logos; $('setNotif').checked = S.notif; $('settings').hidden = false; }
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'amtIn') { if (S.tk) S.tk.exact = null; updateQuote(); }
  if (t.id === 'searchInput') searchResults();
  if (t.dataset.ts) { S.presets[TS.pre][TS.side][t.dataset.ts] = t.value.trim().replace(',', '.'); savePrefs(); }
  if (t.dataset.cq) { S.cols[t.dataset.cq].q = t.value; render(); }
  if (t.dataset.camt) { const v = num(t.value); S.cols[t.dataset.camt].amt = v > 0 ? v : 0; saveCols(); render(); }
  if (t.id === 'mkQ' || t.id === 'mkLiq') renderMarkets();
});
document.addEventListener('change', e => { if (e.target.id === 'mkDex') renderMarkets(); });
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('searchInput').focus(); }
  if (e.key === 'Escape') { document.querySelectorAll('.modal').forEach(m => { m.hidden = true; }); closeMenus(); $('searchResults').hidden = true; document.activeElement.blur(); }
});
$('searchForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('searchInput').value.trim(), first = $('searchResults').querySelector('a[href]');
  if (isAddr(v)) location.hash = '#t/' + lc(v); else if (first) location.hash = first.getAttribute('href'); else return toast('No token found. Paste a token address (0x…).', true);
  $('searchInput').value = ''; $('searchResults').hidden = true; $('searchInput').blur();
});
$('trackForm').addEventListener('submit', e => {
  e.preventDefault(); const a = $('trackAddr').value.trim();
  if (!isAddr(a)) return toast('That is not a valid wallet address.', true);
  if (!S.wallets.some(w => w.a === lc(a))) S.wallets.push({ a: lc(a), name: clean($('trackName').value, 24) });
  store('m98wallets', S.wallets); $('trackAddr').value = $('trackName').value = ''; render();
});
document.querySelectorAll('.cards').forEach(box => {
  const tag = box.parentElement.querySelector('.paused');
  box.addEventListener('mouseenter', () => { box._hover = true; tag.hidden = false; });
  box.addEventListener('mouseleave', () => { box._hover = false; tag.hidden = true; render(); });
});
window.addEventListener('hashchange', route);
if (window.ethereum?.on) ethereum.on('accountsChanged', a => setAccount(a[0] || null));

loadPrefs(); route(); poll();
if (window.ethereum && load('m98conn', 0)) ethereum.request({ method: 'eth_accounts' }).then(a => { if (a[0]) setAccount(a[0]); }).catch(() => { });
setInterval(poll, 4000);
setInterval(render, 1000);
setInterval(loadEthUsd, 30000);
setInterval(() => { if (S.tk?.L && !document.hidden) loadParams(); }, 8000);
