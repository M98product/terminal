'use strict';
/* Loxley motion: reveal on scroll, pointer tilt, layered hero, and the 3D depth scene. All of it is skipped when the reader prefers reduced motion. */
const FX = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let io = null, off = [], first = true;
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };

  function tilt(el, max = 7) {
    let raf = 0;
    on(el, 'pointermove', e => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { el.style.transform = `perspective(1000px) rotateX(${((.5 - y) * max).toFixed(2)}deg) rotateY(${((x - .5) * max * 1.2).toFixed(2)}deg) translateZ(8px)`; el.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--gy', (y * 100).toFixed(1) + '%'); el.classList.add('tilting'); });
    });
    on(el, 'pointerleave', () => { cancelAnimationFrame(raf); el.style.transform = ''; el.classList.remove('tilting'); });
  }
  function hero() {
    const h = document.querySelector('.hero'), st = h?.querySelector('.statue'), card = h?.querySelector('.herocard'); if (!h || !st) return;
    let mx = 0, my = 0, sy = 0, raf = 0;
    const paint = () => { raf = 0; st.style.transform = `translate3d(${(mx * -14).toFixed(1)}px,${(my * -8 + sy * .16).toFixed(1)}px,0) scale(${(1 + sy * .00012).toFixed(4)})`; if (card && innerWidth > 980) card.style.transform = `perspective(1100px) rotateY(${(mx * 5).toFixed(2)}deg) rotateX(${(my * -4).toFixed(2)}deg) translate3d(${(mx * 10).toFixed(1)}px,${(my * 6).toFixed(1)}px,0)`; };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    on(h, 'pointermove', e => { if (e.pointerType === 'touch') return; const r = h.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - .5; my = (e.clientY - r.top) / r.height - .5; ask(); });
    on(h, 'pointerleave', () => { mx = my = 0; ask(); });
    on(window, 'scroll', () => { sy = Math.min(scrollY, 900); ask(); }, { passive: true });
  }
  /* the same money as 3D stacks across prices: flat over every price, tall inside a band */
  function depthScene() {
    const floor = document.getElementById('floor'); if (!floor) return;
    const N = 21; floor.innerHTML = Array.from({ length: N }, (_, k) => `<div class="bar" style="--k:${k}"><i class="t"></i><i class="f"></i><i class="s"></i></div>`).join('') + '<span class="pxtag">price</span>';
    const bars = [...floor.querySelectorAll('.bar')], set = w => {
      const n = w ? Math.max(1, Math.round(w / 3)) : N, hgt = w ? clamp(330 / n, 18, 230) : 9, half = (n - 1) / 2;
      bars.forEach((b, k) => { const inB = !w || Math.abs(k - 10) <= half; b.classList.toggle('in', !!w && inB); b.style.setProperty('--h', (inB ? hgt : 3) + 'px'); b.style.transitionDelay = Math.abs(k - 10) * 22 + 'ms'; });
      floor.style.setProperty('--top', (w ? hgt : 9) + 'px');
      document.getElementById('depthX').textContent = w ? depth(w).toFixed(0) + '×' : '1×';
      document.getElementById('depthT').textContent = w ? 'deeper than the same money spread over every price' : 'the baseline: thin everywhere, including where nothing trades';
      document.querySelectorAll('[data-depth]').forEach(b => { const a = +b.dataset.depth === w; b.classList.toggle('on', a); b.setAttribute('aria-pressed', a); });
    };
    set(0);
    document.querySelectorAll('[data-depth]').forEach(b => on(b, 'click', () => set(+b.dataset.depth)));
    const scene = floor.closest('.scene');
    if (calm || !('IntersectionObserver' in window)) return set(10);
    const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { setTimeout(() => set(10), 350); o.disconnect(); } }, { threshold: .45 }); o.observe(scene); off.push(() => o.disconnect());
    on(scene, 'pointermove', e => { if (e.pointerType === 'touch') return; const r = scene.getBoundingClientRect(); floor.style.setProperty('--rz', (-32 + ((e.clientX - r.left) / r.width - .5) * 16).toFixed(1) + 'deg'); floor.style.setProperty('--rx', (58 - ((e.clientY - r.top) / r.height - .5) * 10).toFixed(1) + 'deg'); });
    on(scene, 'pointerleave', () => { floor.style.removeProperty('--rz'); floor.style.removeProperty('--rx'); });
  }
  function mount(view) {
    off.forEach(f => f()); off = []; io?.disconnect();
    depthScene();
    if (calm || !('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('fx');
    document.body.classList.toggle('enter', first && view === 'home'); first = false;
    io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12, rootMargin: '0px 0px -7% 0px' });
    document.querySelectorAll('[data-rv]').forEach(el => io.observe(el));
    document.querySelectorAll('[data-tilt]').forEach(el => tilt(el));
    if (view === 'home') hero();
  }
  return { mount };
})();
