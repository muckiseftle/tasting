// Barcode lesen: nativ, sonst zxing (erst beim Öffnen geladen). Namen kommen von Open Food Facts.
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function detector() {
  try {
    const ok = await window.BarcodeDetector?.getSupportedFormats();
    if (ok?.includes('ean_13')) return new window.BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) });
  } catch {}
  const m = await import('../vendor/scan.js');
  m.prepareZXingModule({ overrides: { locateFile: (p, pre) => (p.endsWith('.wasm') ? new URL('../vendor/zxing_reader.wasm', import.meta.url).href : pre + p) } });
  return new m.BarcodeDetector({ formats: FORMATS });
}

export async function startScan(video, onCode) {
  let stopped = false, stream;
  const stop = () => { stopped = true; stream?.getTracks().forEach(t => t.stop()); };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    video.srcObject = stream;
    await video.play();
    const det = await detector();
    let last = '', lastAt = 0;
    (async () => {
      while (!stopped) {
        try {
          const [hit] = video.readyState >= 2 ? await det.detect(video) : [];
          if (hit && !stopped && (hit.rawValue !== last || Date.now() - lastAt > 4000)) {
            last = hit.rawValue; lastAt = Date.now();
            navigator.vibrate?.(60);
            onCode(hit.rawValue);
          } else if (hit) lastAt = Date.now();
        } catch {}
        await new Promise(r => setTimeout(r, 180));
      }
    })();
  } catch (e) { stop(); throw e; }
  return stop;
}

const cacheKey = 'bp:ean';
const cache = () => { try { return JSON.parse(localStorage.getItem(cacheKey)) || {}; } catch { return {}; } };
export const remember = (ean, name) => { try { localStorage.setItem(cacheKey, JSON.stringify({ ...cache(), [ean]: name })); } catch {} };

export async function lookup(ean) {
  if (cache()[ean]) return cache()[ean];
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=product_name,product_name_de,brands`, { signal: AbortSignal.timeout(7000) });
    const p = (await r.json()).product;
    if (!p) return null;
    const brand = (p.brands || '').split(',')[0].trim();
    const name = (p.product_name_de || p.product_name || '').trim();
    const full = (name.toLowerCase().includes(brand.toLowerCase()) ? name : `${brand} ${name}`).trim().slice(0, 60);
    if (full) remember(ean, full);
    return full || null;
  } catch { return null; }
}
