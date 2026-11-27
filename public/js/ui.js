import { getCardArtSvg, getCategoryGlyph, getGlyphSvg, getStickerSvg } from './illustrations.js';

export function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = String(dv);
      } else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const ch of list) {
    if (ch === null || ch === undefined || ch === false) continue;
    node.appendChild(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }
  return node;
}

export function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function toast(message, isError = false) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const t = h('div', { class: `toast ${isError ? 'is-err' : ''}`, role: 'status' }, message);
  stack.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transition = 'opacity 200ms ease';
    setTimeout(() => t.remove(), 220);
  }, 3400);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function statusPill(status) {
  const s = String(status || 'active').toLowerCase();
  const label = s.charAt(0).toUpperCase() + s.slice(1);
  return h('span', { class: `status-pill status-${s}` }, label);
}

export function itemThumbnail(item) {
  const wrap = h('div', { class: 'item-card-media' });
  if (item.has_image) {
    const img = h('img', {
      src: `/api/items/${item.id}/image`,
      alt: `${item.name} photo`,
      loading: 'lazy',
      referrerpolicy: 'no-referrer',
    });
    img.addEventListener('error', () => {
      img.remove();
      wrap.innerHTML = `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#C0C9D9,#EFCEBE)"><svg viewBox="0 0 140 140" width="96" height="96">${getGlyphSvg(getCategoryGlyph(item.category))}</svg></div>`;
    });
    wrap.appendChild(img);
  } else {
    const idx = Number(item.id || 0) % 12;
    wrap.innerHTML = getCardArtSvg(idx);
  }
  return wrap;
}

export function emptyState(title, subtitle, ctaLabel = null, ctaHref = null) {
  const art = h('div', { style: { width: '76px', height: '76px', margin: '0 auto 12px' } });
  art.innerHTML = getStickerSvg('tag');
  return h('div', { class: 'card', style: { textAlign: 'center', padding: '44px 20px' } }, [
    art,
    h('h3', { style: { margin: '0 0 6px', fontSize: '18px' } }, title),
    h('p', { style: { margin: '0 auto 18px', maxWidth: '420px', color: 'var(--sub)', fontSize: '14px' } }, subtitle),
    ctaLabel && ctaHref ? h('a', { href: ctaHref, class: 'btn btn-primary' }, ctaLabel) : null,
  ]);
}

export function openModal(title, contentEl, onClose = null) {
  const backdrop = h('div', { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true' });
  const closeBtn = h('button', { type: 'button', class: 'btn btn-outline btn-sm', 'aria-label': 'Close dialog' }, 'Close');
  const panel = h('div', { class: 'modal-panel' }, [
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' } }, [
      h('h3', { style: { margin: 0, fontSize: '18px', fontWeight: 600 } }, title),
      closeBtn,
    ]),
    contentEl,
  ]);

  const close = () => {
    backdrop.remove();
    if (onClose) onClose();
  };
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);
  return { close };
}

export function countUp(el, target) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || target <= 0) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now();
  const dur = 450;
  function tick(now) {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

export function launchConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#DDAD95', '#BAD9E6', '#BFD8CB', '#B0AEC6', '#EFCEBE'];
  const parts = Array.from({ length: 64 }, () => ({
    x: canvas.width * 0.5 + (Math.random() - 0.5) * 180,
    y: canvas.height * 0.45,
    vx: (Math.random() - 0.5) * 11,
    vy: -Math.random() * 10 - 3,
    size: 5 + Math.random() * 6,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.2,
  }));
  const start = performance.now();
  function draw(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (elapsed > 1200) return;
    const alpha = elapsed > 800 ? 1 - (elapsed - 800) / 400 : 1;
    ctx.globalAlpha = Math.max(0, alpha);
    for (const p of parts) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
