import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.ts';
import { probePlan, stats, UpstreamError } from './cg.ts';
import { fullCheck, isAddress } from './check.ts';
import { getBoard } from './board.ts';
import { cardPng, cardSvg, usd } from './card.ts';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pub = path.join(root, 'public');
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.json': 'application/json' };
const indexHtml = () => fs.readFileSync(path.join(pub, 'index.html'), 'utf8');

const results = new Map<string, { at: number; p: Promise<any> }>();
function check(mint: string, pool?: string) {
  const k = `${config.plan}|${mint}|${pool || ''}`;
  const hit = results.get(k);
  if (hit && Date.now() - hit.at < 90_000) return hit.p;
  const p = fullCheck(mint, pool);
  p.catch(() => results.delete(k));
  results.set(k, { at: Date.now(), p });
  return p;
}

function send(res: http.ServerResponse, status: number, body: any, type = 'application/json', extra: Record<string, string> = {}) {
  const data = type === 'application/json' ? JSON.stringify(body) : body;
  res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', ...extra });
  res.end(data);
}
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function origin(req: http.IncomingMessage) {
  if (config.publicUrl) return config.publicUrl;
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  return `${proto}://${req.headers.host}`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/health') return send(res, 200, { ok: true, plan: config.plan, paidFeatures: config.paid, ...stats() });
    if (p === '/api/check') {
      const mint = (url.searchParams.get('mint') || url.searchParams.get('address') || '').trim();
      const pool = url.searchParams.get('pool') || undefined;
      if (!isAddress(mint)) return send(res, 400, { error: 'Pass ?mint=<Solana token mint or pool address>' });
      const r = await check(mint, pool);
      const compact = url.searchParams.get('compact') === '1';
      return send(res, 200, compact ? { token: r.token, pool: { address: r.pool.address, dex: r.pool.dex }, score: r.score, estimate: r.estimate, sample: r.sample, meta: r.meta } : r, 'application/json', { 'cache-control': 'public, max-age=60' });
    }
    if (p === '/api/board') return send(res, 200, getBoard(url.searchParams.get('source') || 'trending'));
    let m = p.match(/^\/api\/card\/([1-9A-HJ-NP-Za-km-z]{32,44})\.(png|svg)$/);
    if (m) {
      const r = await check(m[1]);
      if (m[2] === 'svg') return send(res, 200, cardSvg(r), 'image/svg+xml', { 'cache-control': 'public, max-age=300' });
      return send(res, 200, cardPng(r), 'image/png', { 'cache-control': 'public, max-age=300' });
    }
    m = p.match(/^\/t\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (m || p === '/') {
      let html = indexHtml();
      if (m) {
        const o = origin(req);
        let title = 'zero · real traction check';
        let desc = 'How much of this Solana token\'s volume is real?';
        try {
          const r = await Promise.race([check(m[1]), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 8000))]) as any;
          title = `$${r.token.symbol}: ${r.score.organicPct.toFixed(0)}% organic · zero`;
          desc = `24h reported ${usd(r.estimate.reported24hUsd)}, est. real ${usd(r.estimate.real24hUsd)}. ${r.sample.note}`;
        } catch { /* fall back to generic meta */ }
        const meta = `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${o}/api/card/${m[1]}.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${o}/api/card/${m[1]}.png">`;
        html = html.replace('<!--OG-->', meta).replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`);
      }
      return send(res, 200, html, types['.html']);
    }
    const file = path.normalize(path.join(pub, p));
    if (file.startsWith(pub) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return send(res, 200, fs.readFileSync(file), types[path.extname(file)] || 'application/octet-stream', { 'cache-control': 'public, max-age=3600' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e: any) {
    const status = e instanceof UpstreamError ? (e.status === 404 ? 404 : e.status === 400 ? 400 : 502) : 500;
    send(res, status, { error: e?.message || 'error' });
  }
});

const plan = await probePlan();
server.listen(config.port, () => {
  console.log(`zero listening on :${config.port} (data plan: ${plan}, paid features: ${config.paid ? 'on' : 'off'})`);
  getBoard('trending');
});
