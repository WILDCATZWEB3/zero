import { chromium } from 'playwright-core';
const base = process.env.BASE || 'http://localhost:3030';
const out = 'docs/screenshots';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await p.goto(base + '/');
await p.waitForSelector('#board-body table', { timeout: 60000 });
await p.waitForTimeout(800);
await p.screenshot({ path: `${out}/home.png` });
await p.locator('#board').screenshot({ path: `${out}/board.png` });
for (const [name, mint] of [['vine', '6AJcP7wuLwmRYLBNbi825wgguaPsWzPBEHcHndpRpump'], ['two', '7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump'], ['rumors', 'CV8u678L71xAv21rGRjnaxvXkHsXvsb99w8z1NCNpump']]) {
  await p.goto(`${base}/t/${mint}`);
  await p.waitForSelector('.score', { timeout: 60000 });
  await p.waitForTimeout(800);
  await p.locator('#result').screenshot({ path: `${out}/result-${name}.png` });
  if (name === 'vine') {
    await p.locator('details').first().evaluate((d) => (d.open = true));
    await p.locator('.pat').first().screenshot({ path: `${out}/receipts-${name}.png` });
  }
}
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await m.goto(`${base}/t/6AJcP7wuLwmRYLBNbi825wgguaPsWzPBEHcHndpRpump`);
await m.waitForSelector('.score', { timeout: 60000 });
await m.waitForTimeout(500);
await m.screenshot({ path: `${out}/mobile.png` });
await b.close();
