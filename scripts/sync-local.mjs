// Sincronización GRATIS desde tu propia computadora (sin Apify).
//
// Abre la tienda pública de Depop en un navegador invisible (Chromium de Playwright),
// lee los artículos que están a la venta, actualiza products.json y lo sube a GitHub.
// Netlify publica la página sola cuando llega el cambio.
//
// Requisitos (una vez):  npm install   y   npx playwright install chromium
// Uso:                   node scripts/sync-local.mjs
// Programarlo:           ver README (Programador de tareas de Windows o cron en Mac).

import { chromium } from 'playwright';
import { writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SHOP = process.env.DEPOP_SHOP || 'leissboutique';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.depop-export.json');
const NO_PUSH = process.argv.includes('--no-push');

const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
const out = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT }).toString().trim();

// "leissboutiqwe-green-esther-graphic-crewneck-sweatshirt-d81c" -> "Green esther graphic crewneck sweatshirt"
function titleFromSlug(slug) {
  const parts = slug.split('-');
  parts.shift();                                  // nombre de la tienda
  if (/^[0-9a-f]{4}$/i.test(parts[parts.length - 1] || '')) parts.pop(); // código final
  const t = parts.join(' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : slug;
}

async function scrape() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      locale: 'en-US',
      viewport: { width: 1366, height: 900 },
    });
    const resp = await page.goto(`https://www.depop.com/${SHOP}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!resp || resp.status() >= 400) throw new Error(`Depop respondió ${resp ? resp.status() : 'sin respuesta'}`);
    await page.waitForSelector('a[href*="/products/"]', { timeout: 30000 });

    // bajar hasta el final para que carguen todos los artículos
    let last = 0;
    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, 4000);
      await page.waitForTimeout(900);
      const n = await page.locator('a[href*="/products/"]').count();
      if (n === last && i > 3) break;
      last = n;
    }

    return await page.evaluate(() => {
      const seen = new Set(), items = [];
      for (const a of document.querySelectorAll('a[href*="/products/"]')) {
        const u = new URL(a.href);
        const url = 'https://www.depop.com' + u.pathname.replace(/\/?$/, '/');
        if (seen.has(url)) continue;
        seen.add(url);
        let card = a;
        for (let k = 0; k < 4 && card.parentElement && !/\$\s?\d/.test(card.innerText); k++) card = card.parentElement;
        const txt = card.innerText || '';
        const prices = (txt.match(/\$\s?\d+(?:[.,]\d{2})?/g) || []).map((p) => parseFloat(p.replace(/[^0-9.]/g, '')));
        const img = a.querySelector('img');
        const m = img && (img.currentSrc || img.src).match(/(https:\/\/media-photos\.depop\.com\/[^/]+\/\d+\/[^/]+)\//);
        items.push({
          url,
          slug: u.pathname.split('/')[2] || '',
          price: prices.length ? Math.min(...prices) : 0,   // si está en oferta, el precio rebajado
          image_url: m ? m[1] + '/P1.jpg' : '',
          sold: /\bsold\b/i.test(txt),
        });
      }
      return items;
    });
  } finally {
    await browser.close();
  }
}

async function main() {
  console.log(`Leyendo depop.com/${SHOP} …`);
  const items = (await scrape()).map((x) => ({ ...x, title: titleFromSlug(x.slug) }));
  console.log(`Encontrados ${items.length} artículos a la venta.`);
  await writeFile(TMP, JSON.stringify(items));
  try {
    run(process.execPath, [path.join('scripts', 'sync-depop.mjs'), '--from', TMP]);
  } finally {
    await unlink(TMP).catch(() => {});
  }

  if (NO_PUSH) return;
  if (!out('git', ['status', '--porcelain', '--', 'products.json'])) { console.log('Nada que subir.'); return; }
  run('git', ['pull', '--rebase', '--autostash']);
  run('git', ['add', 'products.json']);
  run('git', ['commit', '-m', 'Actualiza productos desde Depop']);
  run('git', ['push']);
  console.log('Subido a GitHub. Netlify publicará la página en un minuto.');
}

main().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
