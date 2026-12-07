// Guarda la última publicación de Instagram @byleiss para la página web.
// Escribe instagram.json y la foto en ig/latest.jpg (así la foto no caduca).
// Usa el actor oficial de Apify "apify/instagram-scraper". Necesita APIFY_TOKEN.
//
// Uso: APIFY_TOKEN=xxxx node scripts/sync-instagram.mjs

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const USER = process.env.IG_USER || 'byleiss';
const TOKEN = process.env.APIFY_TOKEN || '';
const ROOT = new URL('../', import.meta.url);
const JSON_FILE = new URL('instagram.json', ROOT);
const IMG_DIR = new URL('ig/', ROOT);
const IMG_FILE = new URL('ig/latest.jpg', ROOT);

async function main() {
  if (!TOKEN) throw new Error('Falta APIFY_TOKEN');
  const res = await fetch('https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items?timeout=240&clean=true', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({
      directUrls: [`https://www.instagram.com/${USER}/`],
      resultsType: 'posts',
      resultsLimit: 3,
      skipPinnedPosts: true,
      addParentData: false,
    }),
  });
  if (!res.ok) throw new Error(`Apify respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const items = (await res.json()).filter((p) => p && p.url && !p.isPinned && (p.displayUrl || (p.images && p.images[0])));
  if (!items.length) throw new Error('No llegó ninguna publicación de Instagram.');
  items.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
  const p = items[0];

  let prev = {};
  try { prev = JSON.parse(await readFile(JSON_FILE, 'utf8')); } catch {}
  if (prev.shortCode && prev.shortCode === p.shortCode) {
    console.log(`Sin cambios: la última publicación sigue siendo ${p.url}`);
    return;
  }

  const imgUrl = p.displayUrl || p.images[0];
  const img = await fetch(imgUrl);
  if (!img.ok) throw new Error(`No se pudo descargar la foto (${img.status})`);
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length < 2000) throw new Error('La foto descargada está vacía.');
  await mkdir(IMG_DIR, { recursive: true });
  await writeFile(IMG_FILE, buf);

  const data = {
    url: String(p.url).split('?')[0],
    shortCode: p.shortCode || '',
    type: p.type || (p.videoUrl ? 'Video' : 'Image'),
    caption: String(p.caption || '').slice(0, 1200),
    timestamp: p.timestamp || '',
    img: 'ig/latest.jpg',
    imgVersion: p.shortCode || String(Date.now()),
    updated: new Date().toISOString(),
  };
  await writeFile(JSON_FILE, JSON.stringify(data, null, 1) + '\n');
  console.log(`Nueva publicación guardada: ${data.url}`);
}

main().catch((e) => { console.error('ERROR Instagram:', e.message); process.exit(1); });
