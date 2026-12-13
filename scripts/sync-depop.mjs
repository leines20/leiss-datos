// Sincroniza products.json con la tienda de Depop @leissboutique.
// - Agrega los artículos nuevos que publiques en Depop.
// - Quita los artículos vendidos (o los que borres de Depop).
// - Conserva los nombres en español/inglés, la categoría y las fotos que ya tenías.
//
// Usa un "actor" de Apify que lee tiendas públicas de Depop.
// Necesita la variable de entorno APIFY_TOKEN (en GitHub: Settings > Secrets > Actions).
//
// Uso local:  APIFY_TOKEN=xxxx node scripts/sync-depop.mjs
// Prueba sin Apify (con un archivo exportado del actor):  node scripts/sync-depop.mjs --from export.json

import { readFile, writeFile } from 'node:fs/promises';

const SHOP = process.env.DEPOP_SHOP || 'leissboutique';
// lukass~depop-scraper recorre TODA la tienda (100 artículos por página).
// (abotapi~depop-scraper solo devolvía la primera página: 24 artículos).
const ACTOR = process.env.APIFY_ACTOR || 'lukass~depop-scraper';
const TOKEN = process.env.APIFY_TOKEN || '';
const FILE = new URL('../products.json', import.meta.url);
const FORCE = process.env.FORCE === '1';

const fromIdx = process.argv.indexOf('--from');
const FROM = fromIdx > -1 ? process.argv[fromIdx + 1] : null;

// ---------- 1. Traer los artículos de Depop vía Apify ----------
async function fetchFromApify() {
  if (!TOKEN) throw new Error('Falta APIFY_TOKEN');
  // maxTotalChargeUsd: tope de gasto por revisión (protege los $5 gratis del mes)
  const url = `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=280&clean=true&maxTotalChargeUsd=0.6`;
  const input = ACTOR.startsWith('lukass')
    ? {
        sellers: [SHOP],
        country: 'us',
        fetchDetails: false,        // más barato; no hace falta
        includeSellerDetails: false,
        includeSellerReviews: false,
        includeSoldItems: false,    // solo lo que está a la venta
        monitoringMode: false,
        maxItems: 1000,
        maxPagesPerSource: 20,      // hasta 2000 artículos
        proxy: { useApifyProxy: true },
      }
    : {
        mode: 'url',
        urls: [`https://www.depop.com/${SHOP}/`],
        maxPages: 0,
        maxListings: 0,
        fetchDetails: false,
        country: 'us',
        proxy: { useApifyProxy: true },
      };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`Apify respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Respuesta de Apify inesperada');
  return data;
}

// ---------- 2. Normalizar (acepta los nombres de campo de varios actores) ----------
const first = (...v) => v.find((x) => x !== undefined && x !== null && x !== '');
const cleanUrl = (u) => {
  try { const x = new URL(u); return `https://www.depop.com${x.pathname.replace(/\/?$/, '/')}`; } catch { return ''; }
};
const key = (u) => cleanUrl(u).toLowerCase();

function priceOf(r) {
  const p = first(r.priceAmount, r.price?.priceAmount, r.price?.amount, r.priceAmount, r.price_amount, r.price);
  if (typeof p === 'number') return p;
  const n = parseFloat(String(p ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function imgOf(r) {
  const pics = first(r.photos, r.pictures, r.images, r.imageUrls) || [];
  const p0 = Array.isArray(pics) ? pics[0] : null;
  const asUrl = (v) => (typeof v === 'string' ? v : v && (v.url || v.src || (v.formats && (v.formats.P1?.url || v.formats.P0?.url))));
  let u = first(r.image_url, asUrl(r.mainPicture), r.main_photo, r.mainPhoto, r.imageUrl, r.image, asUrl(p0)) || '';
  // usar la versión de 640px (más liviana) si es una foto de Depop
  u = String(u).replace(/\/P(0|8|7)\.jpg$/, '/P1.jpg');
  return /^https:\/\/media-photos\.depop\.com\//.test(u) ? u : '';
}

function titleOf(r) {
  let t = first(r.itemName, r.title, r.name, String(r.description || '').split('\n')[0]) || '';
  t = String(t).replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();
  if (t.length > 80) t = t.slice(0, 77).replace(/\s+\S*$/, '') + '…';
  return t;
}

function isSold(r) {
  return r.sold === true || r.isSold === true || /^sold$|_sold|sold_/i.test(String(r.status || ''));
}

function catOf(text) {
  const t = text.toLowerCase();
  if (/\b(set|sets|conjunto|sweatsuit|tracksuit|two[- ]piece|three[- ]piece|2[- ]piece|3[- ]piece|matching|co-?ord)\b/.test(t)) return 'sets';
  if (/\b(jacket|coat|puffer|blazer|vest|cardigan|parka|windbreaker|chaqueta|abrigo)\b/.test(t)) return 'outer';
  if (/\b(pants?|jeans?|skirt|shorts?|leggings?|joggers?|trousers?|sweatpants|cargos?|falda|pantal[oó]n)\b/.test(t)) return 'bottoms';
  return 'tops';
}

function newOf(text) {
  return /\b(nwt|brand[- ]new|new with tags|totally new|nuevo|nueva)\b/i.test(text) || /\bnew\b(?! balance| era| look)/i.test(text);
}

function normalize(r) {
  const url = cleanUrl(first(r.itemUrl, r.url, r.link, r.productUrl, r.product_url, r.slug ? `https://www.depop.com/products/${r.slug}/` : ''));
  if (!url || !/\/products\//.test(url)) return null;
  const title = titleOf(r);
  const text = [title, r.description, r.category, r.categoryName].filter(Boolean).join(' ');
  return {
    url,
    title,
    price: priceOf(r),
    cat: catOf(text),
    img: imgOf(r),
    isNew: newOf(text),
    sold: isSold(r),
  };
}

// ---------- 3. Mezclar con lo que ya había ----------
async function main() {
  let prev = { products: [] };
  try { prev = JSON.parse(await readFile(FILE, 'utf8')); } catch {}
  const old = new Map((prev.products || []).map((p) => [key(p.url), p]));

  const raw = FROM ? JSON.parse(await readFile(FROM, 'utf8')) : await fetchFromApify();
  const seen = new Set();
  const live = [];
  for (const r of raw) {
    const n = normalize(r);
    if (!n || n.sold || seen.has(key(n.url))) continue;
    seen.add(key(n.url));
    const o = old.get(key(n.url));
    live.push({
      url: n.url,
      title: n.title || o?.title || '',
      ...(o?.es ? { es: o.es } : {}),
      ...(o?.en ? { en: o.en } : {}),
      price: n.price || o?.price || 0,               // el precio siempre viene de Depop
      cat: o?.cat || n.cat,                          // respeta la categoría que ya tenía
      img: o?.img?.startsWith('img/') ? o.img : (n.img || o?.img || ''),
      isNew: o ? !!o.isNew : n.isNew,
    });
  }

  // Seguridad: si el scraper falla y trae casi nada, no vaciamos la tienda.
  const before = (prev.products || []).length;
  if (!FORCE && before >= 5 && live.length < before * 0.4) {
    throw new Error(`Solo llegaron ${live.length} artículos (antes ${before}). No se actualiza. Usa FORCE=1 si es correcto.`);
  }

  const added = live.filter((p) => !old.has(key(p.url))).map((p) => p.title);
  const removed = [...old.values()].filter((p) => !seen.has(key(p.url))).map((p) => p.es || p.title);
  const changed = added.length || removed.length ||
    live.some((p) => { const o = old.get(key(p.url)); return o && o.price !== p.price; }) ||
    live.map((p) => key(p.url)).join() !== (prev.products || []).map((p) => key(p.url)).join();

  if (!changed) { console.log(`Sin cambios (${live.length} artículos).`); return; }

  await writeFile(FILE, JSON.stringify({ updated: new Date().toISOString(), shop: SHOP, products: live }, null, 1) + '\n');
  console.log(`products.json actualizado: ${live.length} artículos.`);
  if (added.length) console.log('Nuevos:\n  + ' + added.join('\n  + '));
  if (removed.length) console.log('Vendidos o quitados:\n  - ' + removed.join('\n  - '));
}

main().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
