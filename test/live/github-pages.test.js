// The live site, checked in the owner's own Chrome: that LIVE_SITE_URL's home
// page loads and is served by GitHub Pages, and that the files kept out of the
// repository (.env, .private/, the sign-up list) are 404s there.
//
// Skipped unless LIVE_SITE_URL is set, so `npm test` needs no network:
//   LIVE_SITE_URL=https://the-stronghold.org/ \
//   NODE_PATH=/c/Users/Asus/AppData/Roaming/npm/node_modules \
//   node --test test/live/github-pages.test.js
// LIVE_CHROME_PORT is the Chrome's DevTools port (default 9222). The capture
// (home.png, a screenshot of the rendered page, and result.json, the statuses,
// headers and DNS answers) goes to LIVE_CAPTURE_DIR, by default a new folder
// in .private/live-captures/, which .gitignore keeps off the published site.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const fs = require('node:fs');
const path = require('node:path');

const SITE = process.env.LIVE_SITE_URL;
const PORT = process.env.LIVE_CHROME_PORT || '9222';
const REPO = path.resolve(__dirname, '..', '..');
// GitHub Pages' apex addresses (docs.github.com, "Managing a custom domain").
const PAGES_A = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
const PAGE_TEXT = 'A community for those who seek to live at their best';
const KEPT_OUT = ['.env', '.private/', '.private/file_formats.draft.md', 'subscribers.json'];

let puppeteer;
try { puppeteer = require('puppeteer'); } catch { puppeteer = null; }
const skip = !SITE ? 'LIVE_SITE_URL is not set'
  : !puppeteer ? 'puppeteer does not resolve (set NODE_PATH to the global node_modules)' : false;

const base = SITE ? new URL(SITE.endsWith('/') ? SITE : SITE + '/') : null;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = process.env.LIVE_CAPTURE_DIR
  || path.join(REPO, '.private', 'live-captures', `${stamp}-${base ? base.hostname : 'none'}`);
const result = { site: base && base.href, checkedAt: new Date().toISOString(), chromePort: PORT };
let browser;
let page;

const pick = (h) => ({ server: h.server, 'x-github-request-id': h['x-github-request-id'],
  via: h.via, 'x-served-by': h['x-served-by'], 'content-type': h['content-type'] });

before(async () => {
  if (skip) return;
  fs.mkdirSync(outDir, { recursive: true });
  browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
  page = await browser.newPage(); // a tab of its own; closed in after()
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1280, height: 900 });
});

after(async () => {
  if (skip) return;
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2));
  if (page) await page.close().catch(() => {});
  if (browser) browser.disconnect();
  console.log(`# capture: ${outDir}`);
});

test('live site on GitHub Pages', { skip }, async (t) => {
  await t.test('the domain resolves to GitHub Pages', async () => {
    if (base.hostname.endsWith('.github.io')) { result.dns = 'github.io host'; return; }
    const resolver = new dns.promises.Resolver();
    resolver.setServers(['1.1.1.1']);
    const a = await resolver.resolve4(base.hostname).catch((e) => e.code);
    result.dns = { resolver: '1.1.1.1', A: a };
    assert.ok(Array.isArray(a) && a.length, `no A record for ${base.hostname}: ${a}`);
    for (const ip of a) assert.ok(PAGES_A.includes(ip), `${ip} is not a GitHub Pages address`);
  });

  await t.test('the home page loads, served by GitHub Pages', async () => {
    const docs = [];
    const onResponse = (r) => {
      if (r.request().resourceType() === 'document') {
        docs.push({ url: r.url(), status: r.status(), headers: pick(r.headers()) });
      }
    };
    page.on('response', onResponse);
    try {
      await page.goto(base.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      // index.html moves on to The Stronghold.dc.html, which support.js renders.
      // textContent, not innerText: CSS upper-cases this line on screen.
      await page.waitForFunction((text) => document.body && document.body.textContent.includes(text),
        { timeout: 60000 }, PAGE_TEXT);
      await page.waitForNetworkIdle({ idleTime: 1000, timeout: 30000 }).catch(() => {});
    } finally {
      page.off('response', onResponse);
    }
    await page.screenshot({ path: path.join(outDir, 'home.png'), fullPage: true });
    result.home = { finalUrl: page.url(), title: await page.title(), documents: docs };
    const final = new URL(page.url());
    assert.equal(final.protocol, 'https:');
    assert.equal(final.hostname, base.hostname, 'the page was redirected to another host');
    assert.ok(docs.length, 'no document response was seen');
    for (const d of docs) {
      assert.equal(d.status, 200, `${d.url} answered ${d.status}`);
      assert.equal(d.headers.server, 'GitHub.com', `${d.url} was served by ${d.headers.server}`);
      assert.ok(d.headers['x-github-request-id'], `${d.url} has no x-github-request-id`);
    }
  });

  result.keptOut = {};
  for (const rel of KEPT_OUT) {
    await t.test(`${rel} is a 404`, async () => {
      const url = new URL(rel, base).href;
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const body = await res.text().catch(() => '');
      result.keptOut[rel] = { url, status: res.status(), headers: pick(res.headers()) };
      assert.equal(res.status(), 404);
      assert.ok(!body.includes('RAILWAY_TOKEN'), `${url} shows the .env contents`);
    });
  }
});
