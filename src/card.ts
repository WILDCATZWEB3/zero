import { Resvg } from '@resvg/resvg-js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fonts = [path.join(root, 'public/fonts/Geist.ttf'), path.join(root, 'public/fonts/GeistMono.ttf')];
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const usd = (x: number | null | undefined) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const a = Math.abs(x);
  if (a >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(x / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(x / 1e3).toFixed(1)}K`;
  return `$${x.toFixed(0)}`;
};

export function cardSvg(r: any): string {
  const org = r.score.organicPct;
  const color = org >= 80 ? '#16a34a' : org >= 50 ? '#b45309' : '#dc2626';
  const sym = esc(('$' + (r.token.symbol || '?')).slice(0, 14));
  const name = esc((r.token.name || '').slice(0, 40));
  const date = new Date(r.meta.generatedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const bar = Math.max(0, Math.min(100, org)) * 10.4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#ffffff"/>
  <rect x="0" y="0" width="1200" height="8" fill="#111"/>
  <g transform="translate(80,64) scale(0.16)"><ellipse cx="140" cy="198" rx="112" ry="170" fill="none" stroke="#111" stroke-width="48"/><line x1="224" y1="74" x2="56" y2="324" stroke="#16a34a" stroke-width="36"/></g>
  <text x="138" y="108" font-family="Geist" font-weight="700" font-size="38" fill="#111">zero</text>
  <text x="1120" y="108" text-anchor="end" font-family="Geist Mono" font-size="22" fill="#666">real traction check · Solana</text>
  <text x="80" y="210" font-family="Geist" font-weight="700" font-size="64" fill="#111">${sym}</text>
  <text x="80" y="250" font-family="Geist" font-size="26" fill="#666">${name}</text>
  <text x="80" y="390" font-family="Geist" font-weight="800" font-size="128" fill="${color}">${org.toFixed(0)}%</text>
  <text x="80" y="430" font-family="Geist" font-size="30" fill="#111">of sampled volume looks organic · ${esc(r.score.verdictText)}</text>
  <rect x="80" y="462" width="1040" height="14" rx="7" fill="#eee"/>
  <rect x="80" y="462" width="${bar}" height="14" rx="7" fill="${color}"/>
  <text x="80" y="530" font-family="Geist Mono" font-size="26" fill="#111">24h reported ${usd(r.estimate.reported24hUsd)}  →  est. real ${usd(r.estimate.real24hUsd)}</text>
  <text x="80" y="580" font-family="Geist Mono" font-size="20" fill="#888">Last ${r.sample.trades} trades · ${esc(date)} · Data provided by CoinGecko</text>
</svg>`;
}

export function cardPng(r: any): Buffer {
  const svg = cardSvg(r);
  const out = new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Geist' }, fitTo: { mode: 'width', value: 1200 } });
  return out.render().asPng();
}
