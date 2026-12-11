'use strict';
/* Loxley live mode — real Uniswap V3 positions held by the connected wallet.
   Loxley has no contract of its own: every transaction goes to Uniswap's position manager and is signed by the user.
   The position manager is checked on the chain (its WETH and its factory) before any transaction is offered. */

const NP = {
  positions: '0x99fbab88', balanceOf: '0x70a08231', byIndex: '0x2f745c59', mint: '0x88316456', decrease: '0x0c49ccbe', collect: '0xfc6f7865',
  multicall: '0xac9650d8', increase: '0x219f5d17', swapV1: '0x414bf389', swapV2: '0x04e45aaf', factory: '0xc45a0155', weth9: '0x4aa4a4fc', approve: '0x095ea7b3', allowance: '0xdd62ed3e', deposit: '0xd0e30db0',
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
};
const SLIP = 0.01, MAX128 = (1n << 128n) - 1n, MAXTICK = 887272;
const w256 = v => { v = BigInt(v); if (v < 0n) v += 1n << 256n; return v.toString(16).padStart(64, '0'); };
const sInt = (r, i) => { const v = W(r, i); return Number(v >> 255n ? v - (1n << 256n) : v); };
const big = x => BigInt(Math.max(0, Math.floor(x)));
const sqrtAt = t => Math.pow(1.0001, t / 2);
const fromCall = (data, to = CFG.npm) => ['eth_call', [{ from: S.account, to, data }, 'latest']];
const deadline = () => w256(Math.floor(Date.now() / 1000) + 1200);
const human = (raw, dec) => Number(raw) / 10 ** dec;
const txUrl = h => `${CFG.explorer}/tx/${h}`;

const Live = {
  st: { ok: null, why: '', pos: [], bal: {}, eth: null, loaded: false, other: 0, router: 0 },
  on: () => DB.mode === 'live' && S.live === true && Live.st.ok !== false,

  /* ---- checks and reads ---- */
  async verify() {
    const st = Live.st, ps = [...S.pools.values()].filter(p => !p.sample);
    if (!S.live) { st.ok = false; st.why = 'Robinhood Chain is not answering.'; return false; }
    try {
      const r = await batch([call(CFG.npm, NP.factory), call(CFG.npm, NP.weth9), ...ps.map(p => call(p.id, NP.factory))]);
      try { const [code, rf] = await batch([['eth_getCode', [CFG.router, 'latest']], call(CFG.router, NP.factory)]); st.router = okWord(rf) && okWord(r[0]) && rf.slice(26) === r[0].slice(26) && typeof code === 'string' ? (code.includes(NP.swapV2.slice(2)) ? 2 : code.includes(NP.swapV1.slice(2)) ? 1 : 0) : 0; } catch { st.router = 0; }
      if (!okWord(r[0]) || !okWord(r[1])) throw new Error('The Uniswap position manager did not answer at its address.');
      if (lc('0x' + r[1].slice(26)) !== CFG.weth) throw new Error('The position manager does not use the expected WETH. Live mode stays off.');
      const fac = r[0].slice(26);
      ps.forEach((p, i) => { p.liveOk = okWord(r[2 + i]) && r[2 + i].slice(26) === fac; });
      st.ok = true; st.why = '';
    } catch (e) { st.ok = false; st.why = e.message || 'The position manager could not be checked.'; }
    return st.ok;
  },
  tokens() { const m = new Map(); for (const p of S.pools.values()) if (!p.sample) { m.set(lc(p.t0.a), p.t0); m.set(lc(p.t1.a), p.t1); } return m; },
  async balances() {
    if (!S.account) return;
    const tk = [...Live.tokens().keys()], r = await batch([['eth_getBalance', [S.account, 'latest']], ...tk.map(a => call(a, SEL.balanceOf + pad(S.account)))]);
    if (r[0]) { Live.st.eth = BigInt(r[0]); S.ethBal = Number(Live.st.eth) / 1e18; }
    tk.forEach((a, i) => { if (okWord(r[1 + i])) Live.st.bal[a] = W(r[1 + i], 0); });
  },
  bal: t => Live.st.bal[lc(t.a)] ?? 0n,
  async refresh() {
    const st = Live.st; if (!S.account || !st.ok) return;
    await Live.balances();
    const [n] = await batch([call(CFG.npm, NP.balanceOf + pad(S.account))]); if (!okWord(n)) return;
    const count = Math.min(Number(W(n, 0)), 80);
    const ids = (await batch(Array.from({ length: count }, (_, i) => call(CFG.npm, NP.byIndex + pad(S.account) + w256(i))))).filter(okWord).map(x => W(x, 0));
    const raw = await batch(ids.map(id => call(CFG.npm, NP.positions + w256(id))));
    const pools = [...S.pools.values()].filter(p => !p.sample), out = []; let other = 0;
    ids.forEach((id, i) => {
      const r = raw[i]; if (typeof r !== 'string' || r.length < 2 + 64 * 12) return;
      const t0 = '0x' + r.slice(2 + 64 * 2 + 24, 2 + 64 * 3), t1 = '0x' + r.slice(2 + 64 * 3 + 24, 2 + 64 * 4), fee = Number(W(r, 4)), liq = W(r, 7);
      if (liq === 0n && W(r, 10) === 0n && W(r, 11) === 0n) return;
      const p = pools.find(p => lc(p.t0.a) === t0 && lc(p.t1.a) === t1 && Math.round(p.fee * 1e6) === fee);
      if (!p) { other++; return; }
      out.push({ id: id.toString(), pool: p.id, tl: sInt(r, 5), tu: sInt(r, 6), liq, f0: W(r, 10), f1: W(r, 11) });
    });
    const fees = await batch(out.map(x => fromCall(NP.collect + w256(x.id) + pad(S.account) + w256(MAX128) + w256(MAX128))));
    out.forEach((x, i) => { if (typeof fees[i] === 'string' && fees[i].length >= 130) { x.f0 = W(fees[i], 0); x.f1 = W(fees[i], 1); } });
    const was = new Map(st.pos.map(x => [x.id, x.inR]));
    out.forEach(x => { const v = Live.view(x); x.inR = v.inR || v.near; if (was.get(x.id) === true && !x.inR) { toast(`${v.p.baseSym} / ${v.p.quoteSym} left its band. A move is ready to sign on the dashboard.`); logEv(0, v.p.baseSym + ' / ' + v.p.quoteSym, 'Out of range (live)', 'Position #' + x.id); } });
    st.pos = out.sort((a, b) => Number(BigInt(b.id) - BigInt(a.id))); st.other = other; st.loaded = true;
  },

  /* ---- maths in raw pool units ---- */
  p01: (p, tick) => Math.pow(1.0001, tick) * 10 ** (p.t0.dec - p.t1.dec),
  tickOf: (p, p01) => Math.log(p01 / 10 ** (p.t0.dec - p.t1.dec)) / Math.log(1.0001),
  ticksFor(p, a, b) {                       // display prices (quote per base) → a tick range on the pool's grid
    const sp = p.spacing, lo = Live.tickOf(p, p.quoteIs1 ? a : 1 / b), hi = Live.tickOf(p, p.quoteIs1 ? b : 1 / a), lim = Math.floor(MAXTICK / sp) * sp;
    let tl = Math.floor(lo / sp) * sp, tu = Math.ceil(hi / sp) * sp; if (tu <= tl) tu = tl + sp;
    return { tl: clamp(tl, -lim, lim - sp), tu: clamp(tu, -lim + sp, lim) };
  },
  edgesOf(p, tl, tu) { const x = Live.p01(p, tl), y = Live.p01(p, tu); return p.quoteIs1 ? { a: x, b: y } : { a: 1 / y, b: 1 / x }; },
  amts(liq, tl, tu, sp) { const sa = sqrtAt(tl), sb = sqrtAt(tu), s = clamp(sp, sa, sb); return [liq * (1 / s - 1 / sb), liq * (s - sa)]; },
  sp: p => Number(BigInt(p.sq)) / 2 ** 96,
  view(x) {
    const p = S.pools.get(x.pool), [a0, a1] = Live.amts(Number(x.liq), x.tl, x.tu, Live.sp(p)), e = Live.edgesOf(p, x.tl, x.tu);
    const h0 = a0 / 10 ** p.t0.dec, h1 = a1 / 10 ** p.t1.dec, g0 = human(x.f0, p.t0.dec), g1 = human(x.f1, p.t1.dec);
    const base = p.quoteIs1 ? h0 : h1, quote = p.quoteIs1 ? h1 : h0, fb = p.quoteIs1 ? g0 : g1, fq = p.quoteIs1 ? g1 : g0;
    return { p, ...e, base, quote, worth: base * p.P + quote, fees: fb * p.P + fq, fb, fq, inR: p.tick >= x.tl && p.tick < x.tu, near: p.tick >= x.tu ? p.tick < x.tu + p.spacing : p.tick < x.tl && p.tick >= x.tl - p.spacing, meta: DB.liveMeta?.[x.id] };
  },
  plan(p, w, q) { const { a, b } = edges(p.P, w), { tl, tu } = Live.ticksFor(p, a, b); return Live.planTicks(p, tl, tu, q); },   // a band of width w around the price
  planTicks(p, tl, tu, q) {                 // sized by an amount q of the quote token
    const sp = Live.sp(p), sa = sqrtAt(tl), sb = sqrtAt(tu);
    if (!(sp > sa && sp < sb)) return null;
    const d0 = 10 ** p.t0.dec, d1 = 10 ** p.t1.dec, L = p.quoteIs1 ? q * d1 / (sp - sa) : q * d0 / (1 / sp - 1 / sb);
    const a0 = L * (1 / sp - 1 / sb), a1 = L * (sp - sa), up = Math.min(sb, sp * Math.sqrt(1 + SLIP)), dn = Math.max(sa, sp * Math.sqrt(1 - SLIP));
    const e = Live.edgesOf(p, tl, tu);
    return { tl, tu, a0: big(a0), a1: big(a1), min0: big(L * (1 / up - 1 / sb) * .999), min1: big(L * (dn - sa) * .999), ...e, q,
      needBase: (p.quoteIs1 ? a0 / d0 : a1 / d1), needQuote: (p.quoteIs1 ? a1 / d1 : a0 / d0) };
  },
  /* the plan, shrunk by up to 3% when the wallet is a hair short (after a swap, for instance) */
  fit(p, w, q, ticks) {
    const mk = x => ticks ? Live.planTicks(p, ticks.tl, ticks.tu, x) : Live.plan(p, w, x), pl = mk(q); if (!pl) return null;
    const r = (b, a) => a === 0n ? 1 : Number(b) / Number(a), k = Math.min(1, r(Live.bal(p.t0), pl.a0), r(Live.bal(p.t1), pl.a1));
    return k < 1 && k >= .97 ? mk(q * k * .9995) : pl;
  },

  /* ---- calldata ---- */
  mintData: (p, o) => NP.mint + pad(p.t0.a) + pad(p.t1.a) + w256(Math.round(p.fee * 1e6)) + w256(o.tl) + w256(o.tu) + w256(o.a0) + w256(o.a1) + w256(o.min0) + w256(o.min1) + pad(S.account) + deadline(),
  decData: (id, liq, m0, m1) => NP.decrease + w256(id) + w256(liq) + w256(m0) + w256(m1) + deadline(),
  colData: id => NP.collect + w256(id) + pad(S.account) + w256(MAX128) + w256(MAX128),
  multi(datas) {
    const bodies = datas.map(d => { const h = d.slice(2); return w256(h.length / 2) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); });
    let off = datas.length * 32, heads = ''; for (const b of bodies) { heads += w256(off); off += b.length / 2; }
    return NP.multicall + w256(32) + w256(datas.length) + heads + bodies.join('');
  },

  /* ---- transactions ---- */
  async send(tx) {
    if (!window.ethereum || !S.account) throw new Error('Connect a wallet first.');
    if (parseInt(await ethereum.request({ method: 'eth_chainId' }), 16) !== CFG.chainId) await switchChain();
    const hash = await ethereum.request({ method: 'eth_sendTransaction', params: [{ from: S.account, ...tx }] });
    for (let i = 0; i < 150; i++) {
      await new Promise(r => setTimeout(r, Live.wait || 1200));
      let r = null; try { [r] = await batch([['eth_getTransactionReceipt', [hash]]]); } catch { }
      if (r) { if (r.status !== '0x1') throw new Error('The transaction failed on the chain. Nothing was moved by it.'); return { ...r, hash }; }
    }
    throw new Error('No confirmation after three minutes. Look at the transaction in your wallet before trying again.');
  },
  /* run signed steps one by one in a dialog; each step is built just before it is signed */
  async run(title, steps) {
    const m = $('modal'); m.hidden = false; const state = steps.map(() => 'wait'); let note = '', done = false, last = null;
    const paint = () => { m.innerHTML = `<div class="glass dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2><ol class="txsteps">${steps.map((s, i) => `<li class="${state[i]}"><span>${esc(s.label)}</span><em>${{ wait: 'Waiting', sign: 'Confirm in your wallet', skip: 'Not needed', ok: 'Done', bad: 'Stopped' }[state[i]]}</em></li>`).join('')}</ol><p class="help ${note && !done ? 'err' : ''}">${note || 'Keep this tab open until every step is done.'}</p>${done || note ? '<div class="acts end"><button class="btn dark" data-x>Close</button></div>' : ''}</div>`; const x = m.querySelector('[data-x]'); if (x) { x.onclick = () => { m.hidden = true; m.innerHTML = ''; }; x.focus(); } };
    paint();
    for (let i = 0; i < steps.length; i++) {
      try {
        const tx = await steps[i].tx(last);
        if (!tx) { state[i] = 'skip'; paint(); continue; }
        state[i] = 'sign'; paint(); last = await Live.send(tx); state[i] = 'ok'; paint();
        if (steps[i].after) await steps[i].after(last);
      } catch (e) { state[i] = 'bad'; note = esc(e.code === 4001 ? 'You rejected the request in your wallet. Nothing further was sent.' : (e.message || 'The step could not be completed.')); paint(); await Live.refresh().catch(() => { }); return false; }
    }
    done = true; note = 'All steps are confirmed on the chain.'; paint(); await Live.refresh().catch(() => { }); return true;
  },
  approveStep: (t, amount, spender = CFG.npm, what = 'deposit') => ({ label: `Allow ${t.sym} for this ${what}`, tx: async () => { const need = await amount(); if (need === 0n) return null; const [r] = await batch([call(t.a, NP.allowance + pad(S.account) + pad(spender))]); return okWord(r) && W(r, 0) >= need ? null : { to: t.a, data: NP.approve + pad(spender) + w256(need) }; } }),
  noteMint(r, p, putIn) { const lg = (r.logs || []).find(l => lc(l.address) === lc(CFG.npm) && l.topics?.[0] === NP.transfer && l.topics.length === 4); if (lg) { (DB.liveMeta ||= {})[BigInt(lg.topics[3]).toString()] = { putIn, t: Date.now() }; save(); } },

  async open(p, F) {
    const q0 = +F.amount, pl = Live.fit(p, F.w, q0), q = pl?.q; if (!pl) return toast('The price moved off the grid for this band. Try again.', true);
    if (pl.a0 > Live.bal(p.t0) || pl.a1 > Live.bal(p.t1)) return toast('Your wallet does not hold both amounts this band needs.', true);
    const ok = await ask({ title: 'Open this position with real funds?', body: `<p>You deposit about <b>${sig(pl.needBase)} ${esc(p.baseSym)}</b> and <b>${sig(pl.needQuote)} ${esc(p.quoteSym)}</b> into the band ${sig(pl.a)} – ${sig(pl.b)}.</p><p>The position is a standard Uniswap V3 position held by your wallet. Transactions go to the position manager <a href="${CFG.explorer}/address/${CFG.npm}" target="_blank" rel="noopener noreferrer">${short(CFG.npm)}</a>. Live mode has not been tested with real funds: start with a small amount.</p>`, ok: 'Continue to my wallet' });
    if (!ok) return;
    const fresh = () => Live.plan(p, F.w, q);
    const done = await Live.run('Opening your position', [
      Live.approveStep(p.t0, async () => pl.a0), Live.approveStep(p.t1, async () => pl.a1),
      { label: 'Deposit into the band', tx: async () => { await refreshChain(); const n = fresh(); if (!n) throw new Error('The price left this band while you were signing. Nothing was deposited.'); const o = { ...n, a0: n.a0 > pl.a0 ? pl.a0 : n.a0, a1: n.a1 > pl.a1 ? pl.a1 : n.a1 }; return { to: CFG.npm, data: Live.mintData(p, o) }; }, after: r => { Live.noteMint(r, p, pl.needBase * p.P + pl.needQuote); logEv(0, p.baseSym + ' / ' + p.quoteSym, 'Position opened (live)', `${sig(pl.needBase)} ${p.baseSym} + ${sig(pl.needQuote)} ${p.quoteSym}`); save(); } },
    ]);
    if (done) { S.form = null; location.hash = '#/dashboard'; }
  },
  async exitQuote(x) {                       // what a full withdrawal returns right now, and the floor we accept
    const [d] = await batch([fromCall(Live.decData(x.id, x.liq, 0, 0))]);
    if (typeof d !== 'string' || d.length < 130) throw new Error('The withdrawal could not be previewed. Nothing was sent.');
    const a0 = W(d, 0), a1 = W(d, 1), f = v => v * BigInt(Math.round((1 - SLIP) * 1000)) / 1000n;
    return { a0, a1, m0: f(a0), m1: f(a1) };
  },
  exitStep: (x, label, keep) => ({ label, tx: async () => { if (x.liq === 0n) return { to: CFG.npm, data: Live.colData(x.id) }; const e = await Live.exitQuote(x); if (keep) Object.assign(keep, e); return { to: CFG.npm, data: Live.multi([Live.decData(x.id, x.liq, e.m0, e.m1), Live.colData(x.id)]) }; } }),
  async close(x) {
    const v = Live.view(x);
    if (!await ask({ title: `Close ${v.p.baseSym} / ${v.p.quoteSym}?`, body: `<p>About <b>${sig(v.base + v.fb)} ${esc(v.p.baseSym)}</b> and <b>${sig(v.quote + v.fq)} ${esc(v.p.quoteSym)}</b> return to your wallet, fees included. Nothing is swapped.</p>`, ok: 'Close position', danger: true })) return;
    if (await Live.run('Closing your position', [Live.exitStep(x, 'Withdraw the liquidity and fees')])) logEv(0, v.p.baseSym + ' / ' + v.p.quoteSym, 'Position closed (live)', 'Position #' + x.id);
  },
  async claim(x) { const v = Live.view(x); if (await Live.run('Claiming fees', [{ label: `Collect ${sig(v.fb, 3)} ${v.p.baseSym} and ${sig(v.fq, 3)} ${v.p.quoteSym}`, tx: async () => ({ to: CFG.npm, data: Live.colData(x.id) }) }])) logEv(0, v.p.baseSym + ' / ' + v.p.quoteSym, 'Fees claimed (live)', 'Position #' + x.id); },
  async move(x) {
    const v = Live.view(x), p = v.p; if (v.inR || v.near) return toast('The band is still at the price. A move is only possible once the price leaves it.', true);
    if (x.liq === 0n) return toast('This position has no liquidity left. Claim what remains, then open a new one.', true);
    if (!await ask({ title: `Move the ${p.baseSym} / ${p.quoteSym} band?`, body: `<p>The old band is withdrawn to your wallet, then what it held is placed in a new band of the same width against the current price. Nothing is swapped. You sign each step and pay its gas.</p>`, ok: 'Continue to my wallet' })) return;
    const got = {}, width = x.tu - x.tl; let plan = null;
    const build = async () => {
      if (plan) return plan; await refreshChain(); await Live.balances();
      const sp = p.spacing, above = p.tick >= x.tu; let tl, tu, a0 = 0n, a1 = 0n;
      if (above) { tu = Math.floor(p.tick / sp) * sp; tl = tu - width; a1 = got.a1 + x.f1; if (a1 > Live.bal(p.t1)) a1 = Live.bal(p.t1); }
      else { tl = Math.ceil((p.tick + 1) / sp) * sp; tu = tl + width; a0 = got.a0 + x.f0; if (a0 > Live.bal(p.t0)) a0 = Live.bal(p.t0); }
      if (a0 === 0n && a1 === 0n) throw new Error('The old band held nothing to place. Your funds are in your wallet.');
      return plan = { tl, tu, a0, a1, min0: a0 * 99n / 100n, min1: a1 * 99n / 100n };
    };
    const ok = await Live.run('Moving your band', [
      Live.exitStep(x, 'Withdraw the old band', got),
      Live.approveStep(p.t0, async () => (await build()).a0), Live.approveStep(p.t1, async () => (await build()).a1),
      { label: 'Deposit into the new band', tx: async () => { plan = null; const o = await build(); return { to: CFG.npm, data: Live.mintData(p, o) }; }, after: r => Live.noteMint(r, p, v.meta?.putIn ?? null) },
    ]);
    logEv(0, p.baseSym + ' / ' + p.quoteSym, ok ? 'Band moved (live)' : 'Band move stopped (live)', ok ? 'Old position #' + x.id : 'Check your wallet: withdrawn funds stay there'); save();
  },
  /* what is missing for a plan, and the swap in this pool that would cover it */
  missing(p, pl) {
    const b0 = Live.bal(p.t0), b1 = Live.bal(p.t1), s0 = pl.a0 > b0 ? pl.a0 - b0 : 0n, s1 = pl.a1 > b1 ? pl.a1 - b1 : 0n; if (s0 === 0n && s1 === 0n) return null;
    if (s0 > 0n && s1 > 0n) return { both: true };
    const raw = Live.sp(p) ** 2, pad_ = 1.004 / (1 - p.fee), out = s0 > 0n ? s0 : s1, tin = s0 > 0n ? p.t1 : p.t0, tout = s0 > 0n ? p.t0 : p.t1;
    const amountIn = big(Number(out) * (s0 > 0n ? raw : 1 / raw) * pad_), spare = (s0 > 0n ? b1 - pl.a1 : b0 - pl.a0);
    return { tin, tout, out, amountIn, minOut: out * 99n / 100n, enough: amountIn <= spare, short: amountIn > spare ? amountIn - spare : 0n };
  },
  swapData(p, m) { const head = pad(m.tin.a) + pad(m.tout.a) + w256(Math.round(p.fee * 1e6)) + pad(S.account); return Live.st.router === 2 ? NP.swapV2 + head + w256(m.amountIn) + w256(m.minOut) + w256(0) : NP.swapV1 + head + deadline() + w256(m.amountIn) + w256(m.minOut) + w256(0); },
  async getMissing(p, F) {
    const pl = Live.plan(p, F.w, +F.amount), m = pl && Live.missing(p, pl); if (!m || m.both || !m.enough || !Live.st.router) return toast('This swap is not available right now.', true);
    const hin = human(m.amountIn, m.tin.dec), hout = human(m.out, m.tout.dec);
    if (!await ask({ title: `Swap for the missing ${m.tout.sym}?`, body: `<p>You swap about <b>${sig(hin)} ${esc(m.tin.sym)}</b> for at least <b>${sig(human(m.minOut, m.tout.dec))} ${esc(m.tout.sym)}</b> in this pool, through Uniswap's router <a href="${CFG.explorer}/address/${CFG.router}" target="_blank" rel="noopener noreferrer">${short(CFG.router)}</a>. The pool takes its ${(p.fee * 100).toFixed(2)}% fee. If the price moves more than 1% against you, the swap is cancelled.</p>`, ok: 'Continue to my wallet' })) return;
    if (await Live.run(`Swapping for ${m.tout.sym}`, [Live.approveStep(m.tin, async () => m.amountIn, CFG.router, 'swap'), { label: `Swap ${sig(hin)} ${m.tin.sym} for ${sig(hout)} ${m.tout.sym}`, tx: async () => ({ to: CFG.router, data: Live.swapData(p, m) }) }])) logEv(0, p.baseSym + ' / ' + p.quoteSym, 'Swapped (live)', `${sig(hin)} ${m.tin.sym} for ${m.tout.sym}`);
  },
  async add(x) {
    const v = Live.view(x), p = v.p, qt = p.quoteIs1 ? p.t1 : p.t0; if (!v.inR) return toast('Funds can be added while the price is inside the band. Move the band first.', true);
    const hq = human(Live.bal(qt), qt.dec);
    const q = await ask({ title: `Add funds to ${p.baseSym} / ${p.quoteSym}`, field: { label: 'Amount, ' + p.quoteSym, help: `Wallet: ${sig(hq)} ${p.quoteSym}. The band takes the matching amount of ${p.baseSym} beside it.`, check: n => !(n > 0) ? 'Enter an amount, like 250.' : n > hq ? `You hold ${sig(hq)} ${p.quoteSym}.` : '' }, ok: 'Continue' }); if (!q) return;
    const pl = Live.fit(p, 0, q, x); if (!pl) return toast('The price left the band. Nothing was added.', true);
    if (pl.a0 > Live.bal(p.t0) || pl.a1 > Live.bal(p.t1)) return toast(`This needs ${sig(pl.needBase)} ${p.baseSym} beside it and your wallet holds less.`, true);
    const ok = await Live.run('Adding funds', [Live.approveStep(p.t0, async () => pl.a0), Live.approveStep(p.t1, async () => pl.a1),
      { label: `Add ${sig(pl.needBase)} ${p.baseSym} and ${sig(pl.needQuote)} ${p.quoteSym}`, tx: async () => { await refreshChain(); const n = Live.planTicks(p, x.tl, x.tu, pl.q); if (!n) throw new Error('The price left the band while you were signing. Nothing was added.'); return { to: CFG.npm, data: NP.increase + w256(x.id) + w256(n.a0 > pl.a0 ? pl.a0 : n.a0) + w256(n.a1 > pl.a1 ? pl.a1 : n.a1) + w256(n.min0) + w256(n.min1) + deadline() }; } }]);
    if (ok) { const m = (DB.liveMeta ||= {})[x.id]; if (m?.putIn != null) m.putIn += pl.needBase * p.P + pl.needQuote; logEv(0, p.baseSym + ' / ' + p.quoteSym, 'Funds added (live)', `${sig(pl.needBase)} ${p.baseSym} + ${sig(pl.needQuote)} ${p.quoteSym}`); save(); }
  },
  async wrap() {
    const eth = Number(Live.st.eth ?? 0n) / 1e18;
    const v = await ask({ title: 'Wrap ETH into WETH', field: { label: 'Amount, ETH', help: `Your wallet holds ${sig(eth)} ETH. Keep some for gas.`, check: v => !(v > 0) ? 'Enter an amount, like 0.1.' : v >= eth ? 'That leaves no ETH for gas.' : '' }, ok: 'Wrap' });
    if (v) await Live.run('Wrapping ETH', [{ label: `Wrap ${sig(v)} ETH`, tx: async () => ({ to: CFG.weth, data: NP.deposit, value: '0x' + big(v * 1e18).toString(16) }) }]);
  },
  async setMode(to) {
    if (to === 'paper') { DB.mode = 'paper'; save(); toast('Paper mode: practice with simulated funds.'); return true; }
    if (DB.mode === 'live') return toast(Live.st.why || 'Live mode needs Robinhood Chain to answer.', true), false;
    if (!S.live) return toast('Live mode needs Robinhood Chain to answer. Try again in a moment.', true), false;
    if (!S.account) { await connect(); if (!S.account) return false; }
    if (!await Live.verify()) return toast(Live.st.why, true), false;
    if (!await ask({ title: 'Switch to live mode?', body: `<p>Live mode uses real funds from your wallet. Positions are standard Uniswap V3 positions that your wallet holds; Loxley never takes custody.</p><p>There is no keeper contract yet, so moves are not automatic: this page watches your bands while it is open and prepares each move for you to sign.</p><p>Live mode has not been tested with real funds. Start with an amount you can afford to lose.</p>`, ok: 'Use live mode' })) return false;
    DB.mode = 'live'; save(); await Live.refresh().catch(() => { }); return true;
  },

  /* ---- views ---- */
  form(p, F) {
    if (!S.account) return `<p class="warn">Live mode needs your wallet to read balances and sign the deposit.</p><button type="button" class="btn dark wide" data-act="connect">Connect wallet</button>`;
    const q = +F.amount, pl = q > 0 ? Live.fit(p, F.w, q) : null, bt = p.quoteIs1 ? p.t0 : p.t1, qt = p.quoteIs1 ? p.t1 : p.t0;
    const hb = human(Live.bal(bt), bt.dec), hq = human(Live.bal(qt), qt.dec), m = pl ? Live.missing(p, pl) : null, canSwap = m && !m.both && m.enough && Live.st.router > 0;
    const why = !p.liveOk ? 'This pool is not served by the Uniswap position manager, so it is paper only.' : !(q > 0) ? 'Enter an amount, like 250.' : !pl ? 'This band is too narrow for the pool\'s price grid. Widen it.'
      : !m ? '' : m.both ? `This band needs ${sig(pl.needQuote)} ${qt.sym} and ${sig(pl.needBase)} ${bt.sym}. Your wallet holds less of both.`
      : canSwap ? `Your wallet is short of ${sig(human(m.out, m.tout.dec))} ${m.tout.sym}. Swap for it below, then open the position.`
      : !Live.st.router ? `Your wallet is short of ${sig(human(m.out, m.tout.dec))} ${m.tout.sym}. Get it first; the swap router could not be checked.`
      : `Your wallet is short of ${sig(human(m.out, m.tout.dec))} ${m.tout.sym}, and of ${sig(human(m.short, m.tin.dec))} ${m.tin.sym} to swap for it. Lower the amount.`;
    const wethShort = m && !m.both && m.tout.sym === 'WETH' && Number(Live.st.eth ?? 0n) > 0;
    return `<label class="field">Amount, ${esc(p.quoteSym)}<input name="amount" inputmode="decimal" value="${esc(F.amount)}"></label>
      <p class="help ${why && (F.touched || m) ? 'err' : ''}">${why && (F.touched || m) ? esc(why) : `Wallet: ${sig(hq)} ${esc(qt.sym)} and ${sig(hb)} ${esc(bt.sym)}.`}</p>
      ${pl ? `<dl class="needs"><div><dt>This band also needs</dt><dd>${sig(pl.needBase)} <small>${esc(p.baseSym)}</small></dd></div><div><dt>Band on the pool's grid</dt><dd>${sig(pl.a)} – ${sig(pl.b)}</dd></div></dl>` : ''}
      ${canSwap ? `<button type="button" class="btn light wide" data-act="lswap">Swap ${sig(human(m.amountIn, m.tin.dec))} ${esc(m.tin.sym)} for the missing ${esc(m.tout.sym)}</button>` : ''}
      ${wethShort ? '<button type="button" class="btn light wide" data-act="wrap">Wrap ETH into WETH</button>' : ''}
      <button class="btn dark wide" ${why ? 'aria-disabled="true"' : ''}>Open position</button>
      <p class="fine">Real funds. You sign up to three transactions: one allowance per token, then the deposit, with ${SLIP * 100}% price tolerance. Moves are prepared here and signed by you.</p>`;
  },
  card(x) {
    const v = Live.view(x), p = v.p, share = v.worth > 0 ? v.base * p.P / v.worth * 100 : 0, net = v.meta?.putIn != null ? v.worth + v.fees - v.meta.putIn : null;
    return `<article class="glass pos" data-lpos="${x.id}">
    <div class="cardtop">${pairHtml(p)}<span class="pill st-${x.liq === 0n ? 'out' : v.inR ? 'in' : v.near ? 'near' : 'out'}">${x.liq === 0n ? 'Withdrawn, fees to claim' : v.inR ? 'In range' : v.near ? 'Beside the price, waiting' : 'Out of range, move ready'}</span></div>
    ${bandViz(v.a, v.b, p.P)}
    <dl class="posgrid">
      <div><dt>Worth now</dt><dd>${sig(v.worth)} <small>${esc(p.quoteSym)}</small></dd><small>${share.toFixed(0)}% ${esc(p.baseSym)} / ${(100 - share).toFixed(0)}% ${esc(p.quoteSym)}</small></div>
      <div><dt>Holds</dt><dd>${sig(v.base, 3)} <small>${esc(p.baseSym)}</small></dd><small>${sig(v.quote, 3)} ${esc(p.quoteSym)}</small></div>
      <div><dt>Unclaimed fees</dt><dd>${sig(v.fees, 3)} <small>${esc(p.quoteSym)}</small></dd><small>${sig(v.fb, 3)} ${esc(p.baseSym)} + ${sig(v.fq, 3)} ${esc(p.quoteSym)}</small></div>
      <div><dt>Since opened</dt><dd class="${net == null ? '' : sign(net)}">${net == null ? '—' : (net >= 0 ? '+' : '−') + sig(Math.abs(net), 3)} <small>${net == null ? '' : esc(p.quoteSym)}</small></dd><small>${net == null ? 'not opened in this browser' : 'against ' + sig(v.meta.putIn) + ' put in'}</small></div>
      <div><dt>Position</dt><dd>#${esc(x.id)}</dd><small><a href="${CFG.explorer}/token/${CFG.npm}/instance/${esc(x.id)}" target="_blank" rel="noopener noreferrer">on the explorer</a></small></div>
    </dl>
    <div class="acts"><button class="btn light sm" data-act="lmove" ${v.inR || v.near || x.liq === 0n ? 'aria-disabled="true"' : ''}>Move band now</button><button class="btn light sm" data-act="ladd" ${v.inR && x.liq > 0n ? '' : 'aria-disabled="true"'}>Add funds</button><button class="btn light sm" data-act="lclaim" ${x.f0 > 0n || x.f1 > 0n ? '' : 'aria-disabled="true"'}>Claim fees</button><button class="btn ghost sm" data-act="lclose">Close position</button></div>
  </article>`;
  },
  dashboard() {
    const st = Live.st, tk = Live.tokens(), held = [...tk.values()].filter(t => Live.bal(t) > 0n).slice(0, 6);
    const tot = st.pos.reduce((s, x) => { const v = Live.view(x), u = quoteUsd(v.p); return u ? s + (v.worth + v.fees) * u : s; }, 0);
    return `<section class="wrap page">
  <div class="pagehead"><div><h1>Dashboard</h1><p>Your Uniswap V3 positions on Robinhood Chain, read from the position manager. This page watches each band while it is open and prepares a move when the price leaves it; you sign every transaction.</p></div>
    <dl class="stats"><div><dt>In positions</dt><dd>${usd(tot)}</dd></div><div><dt>Wallet</dt><dd>${st.eth == null ? '—' : sig(Number(st.eth) / 1e18)} <small>ETH</small></dd><small>${held.map(t => sig(human(Live.bal(t), t.dec)) + ' ' + esc(t.sym)).join(' · ') || 'no pool tokens'}</small></div></dl></div>
  <h2 class="sub">Open positions</h2>
  <div class="posgridwrap">${!S.account ? `<div class="glass emptycard"><p>Connect the wallet that holds your positions.</p><button class="btn dark" id="walletBtn2" data-act="connect">Connect wallet</button></div>` : !st.loaded ? '<p class="loading">Reading your positions…</p>' : st.pos.map(Live.card).join('') || `<div class="glass emptycard"><p>This wallet has no position in the listed pools yet. Pick a pool, try a band on its past prices, then open one.</p><a class="btn dark" href="#/pools">Open the pools</a></div>`}</div>
  ${st.other ? `<p class="hint">${st.other} more position${st.other > 1 ? 's are' : ' is'} in pools that are not in your list. Add the pool by its address on the pools page to see ${st.other > 1 ? 'them' : 'it'}.</p>` : ''}
  <div class="subrow"><h2 class="sub">Activity</h2><div class="acts"><button class="btn light sm" data-act="csv" ${DB.log.length ? '' : 'aria-disabled="true"'}>Download CSV</button></div></div>
  <div class="glass tablewrap"><table class="tbl log"><tbody>${DB.log.slice(0, 40).map(l => `<tr><td class="when">${ago(l.t)}</td><td><b>${esc(l.pair || '')}</b></td><td>${esc(l.what)}</td><td class="dim">${esc(l.detail || '')}</td></tr>`).join('') || '<tr><td class="empty">Nothing has happened yet. Deposits, moves, claims and closes made here are listed.</td></tr>'}</tbody></table></div>
</section>`;
  },
};
