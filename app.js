'use strict';
/* M98 Terminal — Robinhood Chain (Pons v2). Tout est lu on-chain via JSON-RPC ; aucune clé, aucun backend. */

const CFG = {
  chainId: 4663, chainHex: '0x1237', chainName: 'Robinhood Chain',
  rpcDefault: 'https://rpc.mainnet.chain.robinhood.com',
  explorer: 'https://robinhoodchain.blockscout.com',
  factory: '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e',      // Pons v2 launch factory
  weth: '0x0bd7d308f8e1639fab988df18a8011f41eacad73',
  usdg: '0x5fc5360d0400a0fd4f2af552add042d716f1d168',
  wethUsdgPool: '0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca',  // Uniswap v3, token0 = WETH, token1 = USDG
  dexApi: 'https://api.dexpaprika.com/networks/robinhood',
  supply: 1e9,
};
const ZERO = '0x0000000000000000000000000000000000000000';
const SEL = {
  buy: '0x59a87bc1', sell: '0xd04c6983', getReserves: '0x0902f1ac', realQuoteReserve: '0x4f1f58fd',
  sellableTokens: '0x808bcddc', feeBps: '0x24a9d853', creatorTaxBps: '0xc1bb8901', snipe: '0xd7e1ef39',
  getTokenInfo: '0xabb1dc44', getLaunchedToken: '0x3cf28b5a', name: '0x06fdde03', symbol: '0x95d89b41',
  decimals: '0x313ce567', balanceOf: '0x70a08231', allowance: '0xdd62ed3e', approve: '0x095ea7b3', slot0: '0x3850c7bd',
};
const TOPIC = {
  launch: '0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607',
  grad: '0x0a44ef75df69c534f43cd6c1aa3ef8983065fe5fe79ef9e79f6494e6f258c259',
  buy: '0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455',
  sell: '0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df',
};

const S = {
  rpc: CFG.rpcDefault, slip: 5, quick: 0.01, logos: true,
  head: 0, headTs: 0, rate: 10, cursor: 0, lat: 0, ethUsd: null, noBatch: false, busy: false, ready: false,
  launches: new Map(), byToken: new Map(), grads: [], feed: [], pairs: new Map(),
  account: null, ethBal: null, tk: null, markets: null, marketsAt: 0,
};

/* ---------- utils ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lc = a => String(a || '').toLowerCase();
const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
const W = (d, i) => { const h = d.slice(2 + 64 * i, 66 + 64 * i); return h.length === 64 ? BigInt('0x' + h) : 0n; };
const addrW = (d, i) => '0x' + d.slice(2 + 64 * i + 24, 66 + 64 * i);
const topicAddr = t => '0x' + t.slice(26);
const pad = v => BigInt(v).toString(16).padStart(64, '0');
const padA = a => lc(a).replace('0x', '').padStart(64, '0');
const hx = n => '0x' + Math.max(0, Math.floor(n)).toString(16);
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a);
const clean = (s, n = 40) => String(s || '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').trim().slice(0, n);

function strAt(h, off) {                       // h : hex sans 0x, off : offset en octets
  const len = parseInt(h.substr(off * 2, 64), 16);
  if (!Number.isFinite(len) || len > 4000) return '';
  const hex = h.substr(off * 2 + 64, len * 2);
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16);
  return new TextDecoder().decode(b);
}
function decStr(r) {                           // string ABI ou bytes32
  if (!r || r.length < 66) return '';
  try {
    if (r.length === 66) return strAtRaw(r.slice(2));
    return strAt(r.slice(2), Number(W(r, 0)));
  } catch { return ''; }
}
function strAtRaw(h) { const b = []; for (let i = 0; i < h.length; i += 2) { const c = parseInt(h.substr(i, 2), 16); if (c) b.push(c); } return new TextDecoder().decode(new Uint8Array(b)); }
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
  return v.toPrecision(3).replace(/\.?0+$/, '').replace(/e-(\d+)/, 'e-$1');
}
const fmtUsd = v => v == null || !Number.isFinite(v) ? '—' : '$' + compact(v);
const fmtPct = v => v == null || !Number.isFinite(v) ? '—' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}%</span>`;
function fmtAge(ts) {
  const d = Math.max(0, Date.now() / 1000 - ts);
  if (d < 60) return Math.floor(d) + 's'; if (d < 3600) return Math.floor(d / 60) + 'm';
  if (d < 86400) return Math.floor(d / 3600) + 'h'; return Math.floor(d / 86400) + 'j';
}
function toast(html, err) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.innerHTML = html;
  $('toasts').appendChild(t); setTimeout(() => t.remove(), err ? 9000 : 7000);
}
const txLink = h => `<a href="${CFG.explorer}/tx/${esc(h)}" target="_blank" rel="noopener">voir la transaction</a>`;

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
  if (j.error) throw new Error(j.error.message || 'Erreur RPC');
  return j.result;
}
async function batch(calls) {                  // calls : [[method, params], …] → résultats (null si échec)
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

/* ---------- modèle ---------- */
function pairMeta(addr) {
  const a = lc(addr);
  if (a === ZERO || a === CFG.weth) return { sym: 'ETH', dec: 18, native: true };
  if (a === CFG.usdg) return { sym: 'USDG', dec: 6, usd: 1 };
  if (!S.pairs.has(a)) { S.pairs.set(a, { sym: '…', dec: 18, usd: null, pending: true }); loadPair(a); }
  return S.pairs.get(a);
}
async function loadPair(a) {
  const [s, d] = await batch([call(a, SEL.symbol), call(a, SEL.decimals)]);
  const p = S.pairs.get(a); p.sym = clean(decStr(s), 10) || '?'; p.dec = d ? Number(W(d, 0)) : 18; p.pending = false;
}
const pairUsd = p => p.native ? S.ethUsd : p.usd;
const tsOf = (bn, log) => log && log.blockTimestamp ? Number(log.blockTimestamp) : S.headTs - (S.head - bn) / S.rate;

function addLaunch(log) {
  const curve = lc(topicAddr(log.topics[2]));
  if (S.launches.has(curve)) return S.launches.get(curve);
  const bn = Number(log.blockNumber);
  const L = {
    token: lc(topicAddr(log.topics[1])), curve, deployer: lc(topicAddr(log.topics[3])),
    pair: lc(addrW(log.data, 0)), threshold: W(log.data, 2), block: bn, ts: tsOf(bn, log),
    name: '', symbol: '', meta: false, trades: [], n: 0, lastTrade: 0, dirty: true,
  };
  S.launches.set(curve, L); S.byToken.set(L.token, L); return L;
}
function addGrad(log) {
  const token = lc(topicAddr(log.topics[1]));
  if (S.grads.some(g => g.token === token)) return;
  const bn = Number(log.blockNumber), L = S.byToken.get(token);
  if (L) L.graduated = true;
  S.grads.push({ token, block: bn, ts: tsOf(bn, log), tokenAmt: W(log.data, 1), pairAmt: W(log.data, 2), name: L?.name || '', symbol: L?.symbol || '', meta: !!L?.meta });
  S.grads.sort((a, b) => b.block - a.block); S.grads.length = Math.min(S.grads.length, 60);
}
function parseTrade(log) {
  const buy = log.topics[0] === TOPIC.buy, bn = Number(log.blockNumber);
  return { buy, q: buy ? W(log.data, 0) : W(log.data, 1), t: buy ? W(log.data, 1) : W(log.data, 0), trader: lc(topicAddr(log.topics[1])), bn, ts: tsOf(bn, log), tx: log.transactionHash, k: log.transactionHash + ':' + log.logIndex };
}
function addTrade(log) {
  const L = S.launches.get(lc(log.address)); if (!L) return;
  const tr = parseTrade(log);
  if (L.trades.some(x => x.k === tr.k)) return;
  L.trades.push(tr); if (L.trades.length > 4000) L.trades.shift();
  L.n++; L.lastTrade = tr.ts; L.dirty = true;
  S.feed.unshift({ L, tr }); S.feed.length = Math.min(S.feed.length, 14);
  if (S.tk && S.tk.L === L) S.tk.redraw = true;
}
function tradeMc(L, tr) {                      // market cap implicite du trade, en USD si possible sinon en devise de cotation
  const p = pairMeta(L.pair), t = toNum(tr.t, 18); if (!t) return null;
  const mc = toNum(tr.q, p.dec) / t * CFG.supply, u = pairUsd(p);
  return u != null ? mc * u : mc;
}
function mcOf(L) { if (L.mcapQ == null) return null; const u = pairUsd(pairMeta(L.pair)); return u != null ? L.mcapQ * u : null; }
function mcText(L) {
  if (L.mcapQ == null) return '—';
  const p = pairMeta(L.pair), u = pairUsd(p);
  return u != null ? fmtUsd(L.mcapQ * u) : compact(L.mcapQ) + ' ' + esc(p.sym);
}

/* ---------- lecture de la chaîne ---------- */
async function syncHead() {
  const b = await rpc('eth_getBlockByNumber', ['latest', false]);
  S.head = Number(b.number); S.headTs = Number(b.timestamp);
}
async function scanWindow(topics, seconds) {   // réduit la fenêtre si le RPC renvoie trop de logs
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
    const s = W(r, 0); const v = Number((s * s * 10n ** 18n) >> 192n) / 1e6;   // USDG(6) par WETH(18)
    if (v > 50 && v < 1e6) S.ethUsd = v;
  } catch { }
  $('ethUsd').textContent = S.ethUsd ? '$' + S.ethUsd.toFixed(0) : '—';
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
      Telegram: safeUrl(soc(1)), Site: safeUrl(soc(3)),
    };
  } catch { }
}
async function refreshStates() {
  const all = [...S.launches.values()];
  const newest = all.sort((a, b) => b.block - a.block).slice(0, 30);
  const dirty = all.filter(L => L.dirty && !newest.includes(L)).sort((a, b) => b.lastTrade - a.lastTrade).slice(0, 40);
  const set = new Set([...newest.filter(L => L.dirty || L.qR == null), ...dirty]);
  if (S.tk?.L) set.add(S.tk.L);
  const calls = [], map = [];
  for (const L of set) {
    if (!L.meta) { calls.push(call(L.token, SEL.name), call(L.token, SEL.symbol), call(L.token, SEL.getTokenInfo)); map.push([L, 'name'], [L, 'symbol'], [L, 'info']); }
    calls.push(call(L.curve, SEL.getReserves), call(L.curve, SEL.realQuoteReserve)); map.push([L, 'res'], [L, 'real']);
  }
  for (const g of S.grads) if (!g.meta) { calls.push(call(g.token, SEL.name), call(g.token, SEL.symbol)); map.push([g, 'name'], [g, 'symbol']); }
  const res = await batch(calls);
  res.forEach((r, i) => {
    const [L, k] = map[i]; if (r == null) return;
    if (k === 'name') { L.name = clean(decStr(r)); }
    else if (k === 'symbol') { L.symbol = clean(decStr(r), 16); L.meta = true; }
    else if (k === 'info') decodeInfo(L, r);
    else if (k === 'res') {
      L.qR = W(r, 0); L.tR = W(r, 1); L.dirty = false;
      const p = pairMeta(L.pair), t = toNum(L.tR, 18);
      L.mcapQ = t ? toNum(L.qR, p.dec) / t * CFG.supply : null;
    } else if (k === 'real') {
      L.real = W(r, 0);
      L.progress = L.threshold > 0n ? Math.min(1, Number(L.real * 10000n / L.threshold) / 10000) : 0;
    }
  });
  if (S.launches.size > 900) {                 // on oublie les plus vieux lancements inactifs
    const old = all.sort((a, b) => Math.max(b.ts, b.lastTrade) - Math.max(a.ts, a.lastTrade)).slice(700);
    for (const L of old) if (L !== S.tk?.L) { S.launches.delete(L.curve); S.byToken.delete(L.token); }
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
    ll.forEach(addLaunch); gl.forEach(addGrad);
    S.cursor = S.head; S.ready = true;
    await refreshStates(); setRpc(true);
  } catch (e) { setRpc(false, e.message); }
  render();
  if (S.tk) openToken(S.tk.token);
}
async function poll() {
  if (S.busy || document.hidden) return; S.busy = true;
  try {
    if (!S.ready) { await boot(); return; }
    await syncHead();
    let from = S.cursor + 1; const maxGap = Math.floor(S.rate * 120);
    if (S.head - from > maxGap) from = S.head - maxGap;
    if (from <= S.head) {
      const [fl, tl] = await batch([
        ['eth_getLogs', [{ address: CFG.factory, topics: [[TOPIC.launch, TOPIC.grad]], fromBlock: hx(from), toBlock: hx(S.head) }]],
        ['eth_getLogs', [{ topics: [[TOPIC.buy, TOPIC.sell]], fromBlock: hx(from), toBlock: hx(S.head) }]],
      ]);
      if (fl && tl) {
        for (const l of fl) l.topics[0] === TOPIC.launch ? addLaunch(l) : addGrad(l);
        tl.forEach(addTrade); S.cursor = S.head;
      }
    }
    await refreshStates(); setRpc(true);
  } catch (e) { setRpc(false, e.message); }
  finally { S.busy = false; }
  render();
}
function setRpc(ok, msg) {
  const p = $('rpcPill'); p.className = 'pill ' + (ok ? 'ok' : 'bad');
  $('rpcTxt').textContent = ok ? `bloc ${S.head.toLocaleString('fr-FR')} · ${S.lat} ms` : 'RPC injoignable';
  p.title = ok ? S.rpc : (msg || '') + ' — ' + S.rpc;
}

/* ---------- rendu Pulse ---------- */
function avatarHtml(o) {
  const ini = esc((o.symbol || '?').slice(0, 3).toUpperCase());
  return S.logos && o.logo ? `<img src="${esc(o.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${ini}'))">` : ini;
}
function reconcile(box, items, emptyMsg) {
  if (!items.length) { box.innerHTML = `<div class="empty">${emptyMsg}</div>`; return; }
  const old = new Map([...box.children].filter(c => c.dataset.k).map(c => [c.dataset.k, c]));
  const els = items.map(it => {
    let el = old.get(it.k);
    if (!el) { el = document.createElement('div'); el.className = 'card'; el.dataset.k = it.k; el.dataset.token = it.token; el.innerHTML = '<div class="av"></div><div class="mid"></div><div class="rt"></div>'; }
    const [av, mid, rt] = el.children;
    if (el._av !== it.av) { av.innerHTML = it.av; el._av = it.av; }
    if (el._mid !== it.mid) { mid.innerHTML = it.mid; el._mid = it.mid; }
    if (el._rt !== it.rt) { rt.innerHTML = it.rt; el._rt = it.rt; }
    return el;
  });
  const cur = [...box.children];             // on ne touche au DOM que si l'ordre change (sinon on casse les clics en cours)
  if (cur.length !== els.length || cur.some((c, i) => c !== els[i])) box.replaceChildren(...els);
}
function cardOf(L) {
  const p = pairMeta(L.pair), pr = L.progress ?? 0, done = L.graduated || pr >= 1;
  return {
    k: L.token, token: L.token, av: avatarHtml(L),
    mid: `<div class="t"><span class="sym">${esc(L.symbol || short(L.token))}</span><span class="nm">${esc(L.name)}</span></div>
      <div class="meta"><span>${fmtAge(L.ts)}</span><span>Tx <b>${L.n}</b></span><span class="tag">${esc(p.sym)}</span><span>${(pr * 100).toFixed(0)}%</span></div>
      <div class="bar"><i style="width:${(pr * 100).toFixed(1)}%"></i></div>`,
    rt: `<span class="mc">${mcText(L)}</span>${!done && p.native ? `<button class="qb" data-qb="${L.token}" title="Achat rapide">⚡ ${S.quick} ETH</button>` : ''}`,
  };
}
function gradCard(g) {
  const L = S.byToken.get(g.token), o = L || g;
  return {
    k: g.token, token: g.token, av: avatarHtml(o),
    mid: `<div class="t"><span class="sym">${esc(o.symbol || short(g.token))}</span><span class="nm">${esc(o.name)}</span></div>
      <div class="meta"><span>gradué il y a ${fmtAge(g.ts)}</span><span class="tag">Uniswap v4</span></div>`,
    rt: `<span class="mc">${L ? mcText(L) : ''}</span>`,
  };
}
function render() {
  if (!$('view-pulse').hidden) {
    const all = [...S.launches.values()];
    const live = all.filter(L => !L.graduated && (L.progress ?? 0) < 1);
    const fresh = live.slice().sort((a, b) => b.block - a.block).slice(0, 40);
    const hot = live.filter(L => L.qR != null && L.progress > 0.02).sort((a, b) => b.progress - a.progress).slice(0, 40);
    const wait = S.ready ? 'Rien pour l’instant.' : 'Lecture de la chaîne…';
    reconcile($('colNew'), fresh.map(cardOf), wait); $('cNew').textContent = fresh.length;
    reconcile($('colHot'), hot.map(cardOf), S.ready ? 'Aucune courbe active dans la fenêtre.' : wait); $('cHot').textContent = hot.length;
    reconcile($('colGrad'), S.grads.slice(0, 40).map(gradCard), wait); $('cGrad').textContent = S.grads.length;
  }
  $('ticker').innerHTML = S.feed.length ? S.feed.map(({ L, tr }) => {
    const p = pairMeta(L.pair);
    return `<a href="#t/${L.token}"><span class="${tr.buy ? 'up' : 'down'}">${tr.buy ? 'ACHAT' : 'VENTE'}</span><b>${esc(L.symbol || short(L.token))}</b><span class="muted">${compact(toNum(tr.q, p.dec), 3)} ${esc(p.sym)}</span></a>`;
  }).join('') : '<span class="muted">En attente des trades…</span>';
  if (S.tk) renderToken();
}

/* ---------- Marchés (DexPaprika, optionnel) ---------- */
async function loadMarkets() {
  const tb = $('marketsTbl').tBodies[0];
  if (S.markets && Date.now() - S.marketsAt < 30000) return;
  try {
    const r = await fetch(`${CFG.dexApi}/pools/search?order_by=volume_usd_24h&sort=desc&limit=40`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = (await r.json()).results || [];
    const ids = [...new Set(rows.flatMap(p => (p.tokens || []).map(t => lc(t.id))))].filter(isAddr);
    const syms = await batch(ids.map(a => call(a, SEL.symbol)));
    const sym = new Map(ids.map((a, i) => [a, clean(decStr(syms[i]), 14) || short(a)]));
    S.markets = rows; S.marketsAt = Date.now();
    tb.innerHTML = rows.map(p => {
      const ts = (p.tokens || []).map(t => lc(t.id));
      const main = ts.find(a => a !== CFG.weth && a !== CFG.usdg) || ts[0] || '';
      return `<tr class="click" data-token="${esc(main)}" data-pool="${esc(p.id)}"><td><b>${ts.map(a => esc(sym.get(a) || short(a))).join(' / ')}</b></td><td class="muted">${esc(p.dex_name || '')}</td>
        <td class="r">${fmtUsd(p.price_usd)}</td><td class="r">${fmtPct(p.price_change_percentage_5m)}</td><td class="r">${fmtPct(p.price_change_percentage_1h)}</td><td class="r">${fmtPct(p.price_change_percentage_24h)}</td>
        <td class="r">${fmtUsd(p.volume_usd_24h)}</td><td class="r">${fmtUsd(p.liquidity_usd)}</td><td class="r">${(p.transactions_24h || 0).toLocaleString('fr-FR')}</td></tr>`;
    }).join('') || '<tr><td colspan="9" class="empty">Aucun pool.</td></tr>';
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="9" class="empty">Données de marché indisponibles (${esc(e.message)}). L’onglet Pulse fonctionne sans cette source.</td></tr>`;
  }
}

/* ---------- vue token ---------- */
const IVS = [[1, '1s'], [15, '15s'], [60, '1m'], [300, '5m'], [900, '15m']];
let chart = null, series = null;
function ensureChart() {
  if (chart || !window.LightweightCharts) return;
  chart = LightweightCharts.createChart($('chart'), {
    autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#6c7d76', fontFamily: 'JetBrains Mono, monospace' },
    grid: { vertLines: { color: '#101715' }, horzLines: { color: '#101715' } },
    timeScale: { timeVisible: true, secondsVisible: true, borderColor: '#17201d' }, rightPriceScale: { borderColor: '#17201d' },
    localization: { priceFormatter: v => compact(v) },
  });
  series = chart.addCandlestickSeries({ upColor: '#2fe38a', downColor: '#ff5d6c', borderVisible: false, wickUpColor: '#2fe38a', wickDownColor: '#ff5d6c' });
}
function candles(pts, iv) {                    // pts : [{ts, v}] triés
  const out = []; let c = null;
  for (const p of pts) {
    if (p.v == null || !Number.isFinite(p.v) || p.v <= 0) continue;
    const t = Math.floor(p.ts / iv) * iv;
    if (!c || t > c.time) { c = { time: t, open: c ? c.close : p.v, high: p.v, low: p.v, close: p.v }; c.high = Math.max(c.open, p.v); c.low = Math.min(c.open, p.v); out.push(c); }
    else { c.high = Math.max(c.high, p.v); c.low = Math.min(c.low, p.v); c.close = p.v; }
  }
  return out;
}
function drawChart() {
  const tk = S.tk; if (!tk) return; ensureChart(); if (!series) { $('chartNote').textContent = 'Graphique indisponible.'; return; }
  let data = [];
  if (tk.L) data = candles(tk.L.trades.slice().sort((a, b) => a.bn - b.bn).map(tr => ({ ts: tr.ts, v: tradeMc(tk.L, tr) })), tk.iv);
  else if (tk.ohlc) data = tk.ohlc;
  series.setData(data);
  if (tk.fit !== data.length > 0) { chart.timeScale().fitContent(); tk.fit = data.length > 0; }
  $('chartNote').textContent = data.length ? '' : (tk.loading ? 'Chargement de l’historique…' : 'Aucun trade à afficher.');
}
async function openToken(addr) {
  addr = lc(addr);
  S.tk = { token: addr, L: S.byToken.get(addr) || null, iv: 15, tab: 'buy', loading: true, params: null };
  $('tkHead').innerHTML = `<div class="av"></div><div><div class="ttl">${short(addr)}</div></div>`;
  $('tkTrades').innerHTML = '<tr><td colspan="6" class="empty">Chargement…</td></tr>';
  $('ivs').innerHTML = IVS.map(([s, l]) => `<button data-iv="${s}" class="${s === S.tk.iv ? 'on' : ''}">${l}</button>`).join('');
  renderPanels(); drawChart();
  if (!S.ready) return;
  const tk = S.tk;
  try {
    if (!tk.L) {                               // token hors fenêtre : on interroge la factory
      const r = await rpc('eth_call', [{ to: CFG.factory, data: SEL.getLaunchedToken + padA(addr) }, 'latest']);
      if (r && r.length >= 2 + 64 * 6 && lc(addrW(r, 0)) === addr && lc(addrW(r, 1)) !== ZERO) {
        tk.L = addLaunch({ address: CFG.factory, topics: [TOPIC.launch, '0x' + padA(addr), '0x' + padA(addrW(r, 1)), '0x' + padA(addrW(r, 2))], data: '0x' + padA(addrW(r, 4)) + pad(0) + pad(W(r, 5)), blockNumber: hx(Math.max(1, S.head - 9_000_000)) });
        tk.L.old = true;
      }
    }
    if (S.tk !== tk) return;
    if (tk.L) {
      const L = tk.L, f = { address: L.curve, topics: [[TOPIC.buy, TOPIC.sell]], toBlock: hx(S.head) };
      let logs;
      try { logs = await rpc('eth_getLogs', [{ ...f, fromBlock: hx(L.block) }]); }
      catch { logs = await rpc('eth_getLogs', [{ ...f, fromBlock: hx(S.head - Math.floor(S.rate * 1800)) }]); }
      const seen = new Set(L.trades.map(t => t.k));
      for (const l of logs) { const tr = parseTrade(l); if (!seen.has(tr.k)) L.trades.push(tr); }
      L.trades.sort((a, b) => a.bn - b.bn); L.n = Math.max(L.n, L.trades.length);
      if (L.old && L.trades.length) L.ts = L.trades[0].ts;
      await refreshStates(); await loadParams();
    } else await loadPoolMode(tk);
  } catch (e) { toast('Lecture du token impossible : ' + esc(e.message), true); }
  if (S.tk !== tk) return;
  tk.loading = false; renderPanels(); drawChart(); renderToken();
}
async function loadPoolMode(tk) {               // token non-Pons : infos on-chain + bougies DexPaprika si dispo
  const [n, s] = await batch([call(tk.token, SEL.name), call(tk.token, SEL.symbol)]);
  tk.ext = { name: clean(decStr(n)), symbol: clean(decStr(s), 16) };
  try {
    let pool = tk.pool;
    if (!pool) { const j = await (await fetch(`${CFG.dexApi}/tokens/${tk.token}/pools?limit=1&order_by=volume_usd&sort=desc`)).json(); pool = j.pools?.[0]?.id; }
    if (pool) {
      const j = await (await fetch(`${CFG.dexApi}/pools/${pool}/ohlcv?start=-24h&interval=5m&limit=288`)).json();
      tk.ohlc = (Array.isArray(j) ? j : []).map(c => ({ time: Math.floor(Date.parse(c.time_open) / 1000), open: +c.open, high: +c.high, low: +c.low, close: +c.close })).filter(c => c.time && c.close > 0).sort((a, b) => a.time - b.time);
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
  if (S.account) { S.ethBal = r[4] ? BigInt(r[4]) : null; tk.tokBal = r[5] ? W(r[5], 0) : null; tk.pairBal = p.native ? S.ethBal : (r[6] ? W(r[6], 0) : null); walletBtn(); }
  updateQuote();
}
function renderToken() {
  const tk = S.tk, L = tk.L, o = L || tk.ext || {};
  const head = $('tkHead'), key = (o.symbol || '') + '|' + (o.logo || '');
  if (head._k !== tk.token + key) {
    head._k = tk.token + key;
    head.innerHTML = `<div class="av">${avatarHtml(o)}</div><div><div class="ttl">${esc(o.symbol || short(tk.token))} <span class="muted small">${esc(o.name || '')}</span></div>
      <div class="muted small num">${short(tk.token)} · <a href="${CFG.explorer}/token/${tk.token}" target="_blank" rel="noopener" class="up">explorer</a></div></div><div class="stats" id="tkStats"></div>`;
  }
  const st = $('tkStats'); if (!st) return;
  if (L) {
    const p = pairMeta(L.pair), mc = mcOf(L), pr = L.progress ?? 0;
    st.innerHTML = `<div class="stat"><small>Market cap</small><b>${mcText(L)}</b></div>
      <div class="stat"><small>Prix</small><b>${mc != null ? '$' + compact(mc / CFG.supply) : L.mcapQ != null ? compact(L.mcapQ / CFG.supply) + ' ' + esc(p.sym) : '—'}</b></div>
      <div class="stat"><small>Courbe</small><b class="${pr >= 1 || L.graduated ? 'up' : ''}">${L.graduated ? 'graduée' : (pr * 100).toFixed(1) + '%'}</b></div>
      <div class="stat"><small>Collecté</small><b>${L.real != null ? compact(toNum(L.real, p.dec), 3) + ' / ' + compact(toNum(L.threshold, p.dec), 3) + ' ' + esc(p.sym) : '—'}</b></div>
      <div class="stat"><small>Trades</small><b>${L.n}</b></div>`;
    const rows = L.trades.slice(-60).reverse().map(tr => `<tr><td class="muted">${fmtAge(tr.ts)}</td><td class="${tr.buy ? 'up' : 'down'}">${tr.buy ? 'Achat' : 'Vente'}</td>
      <td class="r">${compact(toNum(tr.q, p.dec), 4)} ${esc(p.sym)}</td><td class="r">${compact(toNum(tr.t, 18))}</td><td class="r">${pairUsd(p) != null ? fmtUsd(tradeMc(L, tr)) : compact(tradeMc(L, tr))}</td>
      <td class="r"><a href="${CFG.explorer}/tx/${esc(tr.tx)}" target="_blank" rel="noopener">${short(tr.trader)}</a></td></tr>`).join('');
    $('tkTrades').innerHTML = rows || `<tr><td colspan="6" class="empty">${tk.loading ? 'Chargement…' : 'Aucun trade.'}</td></tr>`;
    if (tk.redraw) { tk.redraw = false; drawChart(); updateQuote(); }
  } else {
    st.innerHTML = ''; if (!tk.loading) $('tkTrades').innerHTML = '<tr><td colspan="6" class="empty">Trades en direct disponibles pour les tokens sur courbe Pons.</td></tr>';
  }
}
function renderPanels() {
  const tk = S.tk, L = tk.L, tp = $('tradePanel'), ip = $('infoPanel');
  if (!L) {
    tp.innerHTML = `<h4>Trader</h4><p class="desc">${tk.loading ? 'Chargement…' : 'Ce token n’est pas un lancement Pons v2 connu : le trading direct n’est pas encore branché pour lui (pools Uniswap).'}</p>`;
    ip.innerHTML = `<h4>Infos</h4><div class="kv"><span>Token</span><b><a href="${CFG.explorer}/token/${tk.token}" target="_blank" rel="noopener">${short(tk.token)}</a></b></div>`;
    return;
  }
  const p = pairMeta(L.pair), done = L.graduated || (L.progress ?? 0) >= 1;
  if (done) tp.innerHTML = `<h4>Trader</h4><p class="desc">La courbe est terminée : ce token se trade maintenant dans un pool Uniswap v4. L’exécution sur pools gradués n’est pas encore branchée dans ce terminal.</p><a class="btn block" style="display:block;text-align:center" href="https://ponsfamily.com/" target="_blank" rel="noopener">Ouvrir Pons</a>`;
  else {
    const buy = tk.tab === 'buy', unit = buy ? p.sym : (L.symbol || 'TOKEN');
    const presets = buy ? (p.native ? ['0.01', '0.05', '0.1', '0.5'] : ['10', '50', '100', '500']).map(v => `<button data-amt="${v}">${v}</button>`).join('') : [25, 50, 75, 100].map(v => `<button data-pct="${v}">${v}%</button>`).join('');
    tp.innerHTML = `<div class="tabs"><button data-tab="buy" class="buy ${buy ? 'on' : ''}">Acheter</button><button data-tab="sell" class="sell ${buy ? '' : 'on'}">Vendre</button></div>
      <div class="amt"><input id="amtIn" inputmode="decimal" placeholder="0.0" autocomplete="off"><span>${esc(unit)}</span></div>
      <div class="presets">${presets}</div><div id="quoteBox"></div>
      <button class="btn block ${buy ? 'primary' : 'sell'}" id="execBtn">${buy ? 'Acheter' : 'Vendre'}</button>
      <p class="warn" id="tradeWarn"></p>`;
    updateQuote();
  }
  const links = Object.entries(L.links || {}).filter(([, u]) => u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${k}</a>`).join(' · ');
  ip.innerHTML = `<h4>Infos</h4>${L.desc ? `<p class="desc">${esc(L.desc)}</p>` : ''}
    <div class="kv"><span>Token</span><b><a href="${CFG.explorer}/token/${L.token}" target="_blank" rel="noopener">${short(L.token)}</a></b></div>
    <div class="kv"><span>Courbe</span><b><a href="${CFG.explorer}/address/${L.curve}" target="_blank" rel="noopener">${short(L.curve)}</a></b></div>
    <div class="kv"><span>Créateur</span><b><a href="${CFG.explorer}/address/${L.deployer}" target="_blank" rel="noopener">${short(L.deployer)}</a></b></div>
    <div class="kv"><span>Cotation</span><b>${esc(p.sym)}</b></div><div class="kv"><span>Supply</span><b>1 000 000 000</b></div>
    ${links ? `<div class="kv"><span>Liens</span><b>${links}</b></div>` : ''}`;
}

/* ---------- cotation & exécution ---------- */
function quote(L, prm, buy, amt) {             // reproduit le pricing produit-constant de la courbe (frais inclus)
  if (L.qR == null || !prm || amt <= 0n) return null;
  const slip = BigInt(Math.round(S.slip * 100));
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
  const p = pairMeta(L.pair), buy = tk.tab === 'buy', amt = parseUnits($('amtIn').value, buy ? p.dec : 18);
  const q = quote(L, tk.params, buy, amt), sym = esc(L.symbol || 'TOKEN'), bal = buy ? tk.pairBal : tk.tokBal;
  let h = S.account ? `<div class="kv"><span>Solde</span><b>${bal != null ? compact(toNum(bal, buy ? p.dec : 18), 4) : '—'} ${buy ? esc(p.sym) : sym}</b></div>` : '';
  if (q) {
    h += `<div class="kv"><span>Tu reçois ≈</span><b>${compact(toNum(q.out, buy ? 18 : p.dec), 4)} ${buy ? sym : esc(p.sym)}</b></div>
      <div class="kv"><span>Minimum (slippage ${S.slip}%)</span><b>${compact(toNum(q.min, buy ? 18 : p.dec), 4)}</b></div>
      <div class="kv"><span>Frais + taxes</span><b>${(Number(q.fees) / 100).toFixed(2)}%</b></div>
      <div class="kv"><span>Impact prix</span><b class="${q.impact > 5 ? 'down' : ''}">${q.impact.toFixed(2)}%</b></div>`;
  }
  box.innerHTML = h;
  let w = '';
  if (q?.partial) w = 'Ton achat dépasse ce qui reste sur la courbe : il sera rempli partiellement et le surplus remboursé.';
  else if (tk.params && tk.params.snipe > 0n && buy) w = `Taxe anti-snipe active : ${(Number(tk.params.snipe) / 100).toFixed(1)}% sur cet achat.`;
  else if (bal != null && amt > bal) w = 'Solde insuffisant.';
  $('tradeWarn').textContent = w;
  $('execBtn').textContent = !S.account ? 'Connecter le wallet' : buy ? `Acheter ${L.symbol || ''}` : `Vendre ${L.symbol || ''}`;
}
async function connect() {
  if (!window.ethereum) throw new Error('Aucun wallet détecté (MetaMask, Rabby…). Le site doit être ouvert en http(s), pas en file://');
  const acc = await ethereum.request({ method: 'eth_requestAccounts' });
  S.account = lc(acc[0]); walletBtn(); loadParams(); refreshEth();
}
async function ensureChain() {
  if (!S.account) await connect();
  if (parseInt(await ethereum.request({ method: 'eth_chainId' }), 16) === CFG.chainId) return;
  try { await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CFG.chainHex }] }); }
  catch (e) {
    if (e.code !== 4902) throw e;
    await ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CFG.chainHex, chainName: CFG.chainName, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [CFG.rpcDefault], blockExplorerUrls: [CFG.explorer] }] });
  }
}
async function refreshEth() { if (!S.account) return; try { S.ethBal = BigInt(await rpc('eth_getBalance', [S.account, 'latest'])); } catch { } walletBtn(); }
function walletBtn() { $('walletBtn').textContent = S.account ? `${short(S.account)}${S.ethBal != null ? ' · ' + compact(toNum(S.ethBal, 18), 3) + ' ETH' : ''}` : 'Connecter'; }
async function sendTx(tx, label) {
  const hash = await ethereum.request({ method: 'eth_sendTransaction', params: [{ from: S.account, ...tx }] });
  toast(`${esc(label)} envoyé — ${txLink(hash)}`);
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 1000));
    let rc = null; try { rc = await rpc('eth_getTransactionReceipt', [hash]); } catch { }
    if (rc) { if (rc.status !== '0x1') throw new Error(label + ' : transaction annulée (revert)'); return hash; }
  }
  throw new Error(label + ' : pas de confirmation après 2 min, vérifie l’explorer');
}
async function approveIfNeeded(token, spender, amt) {
  const r = await rpc('eth_call', [{ to: token, data: SEL.allowance + padA(S.account) + padA(spender) }, 'latest']);
  if (W(r, 0) >= amt) return;
  await sendTx({ to: token, data: SEL.approve + padA(spender) + pad(amt) }, 'Autorisation');
}
async function trade(L, buy, amt, prm) {
  await ensureChain();
  const p = pairMeta(L.pair);
  if (p.pending) throw new Error('Devise de cotation en cours de chargement, réessaie');
  if (!prm || !prm.known) {                    // on relit toujours les frais avant de signer
    const r = await batch([call(L.curve, SEL.feeBps), call(L.curve, SEL.creatorTaxBps), call(L.curve, SEL.sellableTokens), call(L.curve, SEL.snipe + padA(S.account)), call(L.curve, SEL.getReserves)]);
    if (!r[0] || !r[4]) throw new Error('Impossible de lire la courbe, achat annulé');
    prm = { fee: W(r[0], 0), tax: r[1] ? W(r[1], 0) : 0n, sellable: r[2] ? W(r[2], 0) : null, snipe: r[3] ? W(r[3], 0) : 0n, known: true };
    L.qR = W(r[4], 0); L.tR = W(r[4], 1);
  }
  const q = quote(L, prm, buy, amt);
  if (!q || q.out <= 0n) throw new Error('Cotation impossible');
  if (buy) {
    if (!p.native) await approveIfNeeded(L.pair, L.curve, amt);
    const tx = { to: L.curve, data: SEL.buy + pad(amt) + pad(q.min) + padA(S.account) };
    if (p.native) tx.value = '0x' + amt.toString(16);
    return sendTx(tx, `Achat ${L.symbol}`);
  }
  await approveIfNeeded(L.token, L.curve, amt);
  return sendTx({ to: L.curve, data: SEL.sell + pad(amt) + pad(q.min) + padA(S.account) }, `Vente ${L.symbol}`);
}
async function runTrade(L, buy, amt, prm, btn) {
  if (btn) btn.disabled = true;
  try {
    if (amt <= 0n) throw new Error('Montant invalide');
    const h = await trade(L, buy, amt, prm);
    toast(`${buy ? 'Achat' : 'Vente'} confirmé ✓ — ${txLink(h)}`); L.dirty = true; loadParams(); refreshEth();
  } catch (e) { toast(esc(e.code === 4001 ? 'Transaction refusée dans le wallet.' : (e.shortMessage || e.message || 'Erreur')), true); }
  finally { if (btn) btn.disabled = false; }
}

/* ---------- navigation & événements ---------- */
function route() {
  const h = location.hash.slice(1) || 'pulse', m = h.match(/^t\/(0x[0-9a-fA-F]{40})$/);
  const view = m ? 'token' : h === 'markets' ? 'markets' : 'pulse';
  for (const v of ['pulse', 'markets', 'token']) $('view-' + v).hidden = v !== view;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === view));
  if (view === 'token') { if (!S.tk || S.tk.token !== lc(m[1])) { const pool = S.pendingPool; S.pendingPool = null; openToken(m[1]).then(() => { }); if (pool && S.tk) S.tk.pool = pool; } }
  else S.tk = null;
  if (view === 'markets') loadMarkets();
  render();
}
function settings() {
  try { const s = JSON.parse(localStorage.getItem('m98term') || '{}'); if (s.rpc) S.rpc = s.rpc; if (s.slip) S.slip = +s.slip; if (s.quick) S.quick = +s.quick; if (s.logos != null) S.logos = !!s.logos; } catch { }
}
document.addEventListener('click', e => {
  const t = e.target;
  const qb = t.closest('[data-qb]');
  if (qb) { e.stopPropagation(); const L = S.byToken.get(qb.dataset.qb); if (L) runTrade(L, true, parseUnits(String(S.quick), 18), null, qb); return; }
  const card = t.closest('[data-token]'); if (card && card.dataset.token) { S.pendingPool = card.dataset.pool || null; location.hash = '#t/' + card.dataset.token; return; }
  const tk = S.tk;
  if (t.dataset.iv && tk) { tk.iv = +t.dataset.iv; tk.fit = null; document.querySelectorAll('#ivs button').forEach(b => b.classList.toggle('on', b === t)); drawChart(); return; }
  if (t.dataset.tab && tk) { tk.tab = t.dataset.tab; renderPanels(); return; }
  if (t.dataset.amt) { $('amtIn').value = t.dataset.amt; updateQuote(); return; }
  if (t.dataset.pct && tk?.tokBal != null) { const v = tk.tokBal * BigInt(t.dataset.pct) / 100n; $('amtIn').value = (Number(v / 10n ** 12n) / 1e6).toString(); tk.exact = t.dataset.pct === '100' ? tk.tokBal : null; updateQuote(); return; }
  if (t.id === 'execBtn' && tk?.L) {
    if (!S.account) { connect().catch(er => toast(esc(er.message), true)); return; }
    const buy = tk.tab === 'buy', p = pairMeta(tk.L.pair);
    const amt = !buy && tk.exact ? tk.exact : parseUnits($('amtIn').value, buy ? p.dec : 18);
    runTrade(tk.L, buy, amt, tk.params, t); return;
  }
  if (t.id === 'walletBtn') { connect().catch(er => toast(esc(er.message), true)); return; }
  if (t.id === 'settingsBtn') { $('setRpc').value = S.rpc; $('setSlip').value = S.slip; $('setQuick').value = S.quick; $('setLogos').checked = S.logos; $('settings').hidden = false; return; }
  if (t.id === 'setCancel' || t.id === 'settings') { $('settings').hidden = true; return; }
  if (t.id === 'setSave') {
    const rpcUrl = safeUrl($('setRpc').value) || CFG.rpcDefault, slip = Math.min(50, Math.max(0.1, +$('setSlip').value || 5)), quick = Math.max(0.0001, +$('setQuick').value || 0.01);
    try { localStorage.setItem('m98term', JSON.stringify({ rpc: rpcUrl, slip, quick, logos: $('setLogos').checked })); } catch { }
    location.reload();
  }
});
document.addEventListener('input', e => { if (e.target.id === 'amtIn') { if (S.tk) S.tk.exact = null; updateQuote(); } });
$('searchForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('searchInput').value.trim();
  if (isAddr(v)) { location.hash = '#t/' + lc(v); $('searchInput').value = ''; } else toast('Colle une adresse de token valide (0x… 40 caractères).', true);
});
window.addEventListener('hashchange', route);
if (window.ethereum?.on) {
  ethereum.on('accountsChanged', a => { S.account = a[0] ? lc(a[0]) : null; S.ethBal = null; walletBtn(); loadParams(); refreshEth(); });
  ethereum.on('chainChanged', () => { });
}

settings(); route(); poll();
setInterval(poll, 4000);
setInterval(render, 1000);
setInterval(loadEthUsd, 30000);
setInterval(() => { if (S.tk?.L && !document.hidden) loadParams(); }, 8000);
