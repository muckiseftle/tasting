import { html, useEffect, useRef, useState } from '../vendor/ui.js';
import qrcode from '../vendor/qr.js';

// Strichliste wie auf dem Bierdeckel: Zeichen der Marke und Fortschrittsanzeige zugleich.
const S = ['M7 5 C8 14 6 24 7 35', 'M17 6 C16 16 18 25 17 34', 'M27 5 C28 15 26 26 27 35', 'M37 6 C36 15 38 25 37 34'];
export function Tally({ total, done, label }) {
  const groups = [];
  for (let i = 0; i < total; i += 5) groups.push(i);
  return html`<span class="tally" role="img" aria-label=${label || `${done} von ${total}`}>
    ${groups.map(g => html`<svg viewBox=${total - g < 5 ? `0 0 ${(total - g) * 10 + 4} 40` : '0 0 46 40'} aria-hidden="true">
      ${S.slice(0, Math.min(4, total - g)).map((d, i) => html`<path d=${d} class=${g + i < done ? 'on' : ''} />`)}
      ${total - g >= 5 && html`<path d="M2 30 C15 24 30 15 44 9" class=${g + 4 < done ? 'on' : ''} />`}
    </svg>`)}</span>`;
}

export const Mark = () => html`<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" /><path d="M16 18C17 28 15 37 16 47M27 18C26 29 28 37 27 46M38 18C39 28 37 38 38 47M49 18C48 28 50 37 49 46M9 42C24 36 41 28 56 21" /></svg>`;

const I = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8v8M12 8v8M16 8v8', grip: 'M5 9h14M5 15h14',
  dice: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.5 0 2.6-.9 3.4-2.1M14 8.500C14.8 7.6 15.7 7 17 7h3M17.5 4.500L20 7l-2.5 2.500M17.5 14.5L20 17l-2.5 2.5',
  share: 'M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8', more: 'M5 12h.01M12 12h.01M19 12h.01', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  plus: 'M12 5v14M5 12h14', next: 'M9 5l7 7-7 7',
};
export const Icon = ({ n }) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d=${I[n]} style=${n === 'more' ? 'stroke-width:3.5' : ''} /></svg>`;

export function QR({ text }) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return html`<svg class="qr" viewBox=${`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label="QR-Code zum Beitreten" shape-rendering="crispEdges"><path d=${d} /></svg>`;
}

export function Sheet({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return html`<dialog class="sheet" ref=${ref} aria-label=${title} onCancel=${e => { e.preventDefault(); onClose(); }} onClick=${e => e.target === ref.current && onClose()}>
    <div class="sheet-in"><header><h2>${title}</h2><button class="round-btn" aria-label="Schließen" onClick=${onClose}><${Icon} n="close" /></button></header>${children}</div></dialog>`;
}

let toastFn = () => {};
export const toast = t => toastFn(t);
export function Toasts() {
  const [t, set] = useState(null);
  useEffect(() => { toastFn = x => set({ x, k: Math.random() }); }, []);
  useEffect(() => { if (t) { const i = setTimeout(() => set(null), 2600); return () => clearTimeout(i); } }, [t]);
  return html`<div class="toast" role="status">${t && html`<span key=${t.k}>${t.x}</span>`}</div>`;
}

export async function copy(text, msg = 'Link kopiert') {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Kopieren:', text); }
}
export async function share(url, title) {
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(url);
}

// Zehn Stufen als ein Glas, das sich füllt. Tippen oder ziehen.
export function Pour({ value, onChange }) {
  const box = useRef();
  const at = e => {
    const r = box.current.getBoundingClientRect();
    onChange(Math.min(10, Math.max(1, Math.ceil(((e.clientX - r.left) / r.width) * 10))));
  };
  const key = e => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const v = step ? Math.min(10, Math.max(1, (value || 0) + step)) : { Home: 1, End: 10 }[e.key];
    if (v) { e.preventDefault(); onChange(v); }
  };
  return html`<div class="pour-wrap"><div class=${'pour' + (value ? '' : ' empty')} ref=${box} role="slider" tabindex="0" aria-label="Geschmack" aria-valuemin="1" aria-valuemax="10" aria-valuenow=${value || 0} aria-valuetext=${value ? `${value} von 10` : 'noch keine Note'}
    onKeyDown=${key} onPointerDown=${e => { box.current.setPointerCapture(e.pointerId); at(e); }} onPointerMove=${e => box.current.hasPointerCapture(e.pointerId) && at(e)}>
    <i style=${`width:${(value || 0) * 10}%`}></i>${Array.from({ length: 10 }, (_, i) => html`<span class=${i + 1 === value ? 'cur' : ''}>${i + 1}</span>`)}
  </div><div class="ends"><span>Bäh</span><span>Göttlich</span></div></div>`;
}

export const note = n => (n === null || n === undefined ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const pct = n => (n === null ? '–' : Math.round(n * 100) + ' %');
