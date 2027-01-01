import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const root = process.cwd();
const outDir = path.join(root, 'public/brand');
const copyDir = '/workspace/proof-brand';
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(copyDir, { recursive: true });

const fonts = [
  path.join(root, 'public/fonts/Geist.ttf'),
  path.join(root, 'public/fonts/GeistMono.ttf'),
];

// Architectural octagonal verification seal + precision "P" monogram with verification notch
const markDarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <path d="M18 9H46L55 18V46L46 55H18L9 46V18L18 9Z" stroke="#27272A" stroke-width="1.5"/>
  <path d="M21 17H35.5C41.85 17 46 20.85 46 26.5C46 32.15 41.85 36 35.5 36H27V47H21V17ZM27 22.5V30.5H34.8C38.1 30.5 40 28.9 40 26.5C40 24.1 38.1 22.5 34.8 22.5H27Z" fill="#FFFFFF"/>
  <path d="M35.5 41.5L39.2 45.2L47 37.4" stroke="#A1A1AA" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const markLightSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#FFFFFF"/>
  <path d="M18 9H46L55 18V46L46 55H18L9 46V18L18 9Z" stroke="#D4D4D8" stroke-width="1.5"/>
  <path d="M21 17H35.5C41.85 17 46 20.85 46 26.5C46 32.15 41.85 36 35.5 36H27V47H21V17ZM27 22.5V30.5H34.8C38.1 30.5 40 28.9 40 26.5C40 24.1 38.1 22.5 34.8 22.5H27Z" fill="#09090B"/>
  <path d="M35.5 41.5L39.2 45.2L47 37.4" stroke="#52525B" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const markTransparentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <path d="M16 6H48L58 16V48L48 58H16L6 48V16L16 6Z" stroke="#3F3F46" stroke-width="2"/>
  <path d="M20 16H35.5C42.2 16 46.5 20.1 46.5 26C46.5 31.9 42.2 36 35.5 36H26.5V48H20V16ZM26.5 21.8V30.2H34.8C38.2 30.2 40.2 28.5 40.2 26C40.2 23.5 38.2 21.8 34.8 21.8H26.5Z" fill="#FFFFFF"/>
  <path d="M35.5 42L39.5 46L48 37.5" stroke="#A1A1AA" stroke-width="2.8" stroke-linecap="square"/>
</svg>`;

const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <path d="M18 9H46L55 18V46L46 55H18L9 46V18L18 9Z" stroke="#27272A" stroke-width="1.5"/>
  <path d="M21 17H35.5C41.85 17 46 20.85 46 26.5C46 32.15 41.85 36 35.5 36H27V47H21V17ZM27 22.5V30.5H34.8C38.1 30.5 40 28.9 40 26.5C40 24.1 38.1 22.5 34.8 22.5H27Z" fill="#FFFFFF"/>
  <path d="M35.5 41.5L39.2 45.2L47 37.4" stroke="#A1A1AA" stroke-width="2.6" stroke-linecap="square"/>
  <text x="82" y="42" fill="#FFFFFF" font-family="Geist" font-size="30" font-weight="700" letter-spacing="8">PROOF</text>
</svg>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <rect width="1200" height="630" fill="#050506"/>
  <rect x="40" y="40" width="1120" height="550" rx="20" fill="#0A0A0C" stroke="#222226" stroke-width="1.5"/>
  <line x1="88" y1="142" x2="1112" y2="142" stroke="#1C1C20" stroke-width="1"/>
  <line x1="88" y1="496" x2="1112" y2="496" stroke="#1C1C20" stroke-width="1"/>
  <g transform="translate(88, 72) scale(0.84)">
    <rect width="64" height="64" rx="14" fill="#111114" stroke="#27272A" stroke-width="1.5"/>
    <path d="M18 9H46L55 18V46L46 55H18L9 46V18L18 9Z" stroke="#3F3F46" stroke-width="1.5"/>
    <path d="M21 17H35.5C41.85 17 46 20.85 46 26.5C46 32.15 41.85 36 35.5 36H27V47H21V17ZM27 22.5V30.5H34.8C38.1 30.5 40 28.9 40 26.5C40 24.1 38.1 22.5 34.8 22.5H27Z" fill="#FFFFFF"/>
    <path d="M35.5 41.5L39.2 45.2L47 37.4" stroke="#A1A1AA" stroke-width="2.6" stroke-linecap="square"/>
  </g>
  <text x="158" y="109" fill="#FFFFFF" font-family="Geist" font-size="26" font-weight="700" letter-spacing="7">PROOF</text>
  <rect x="850" y="80" width="262" height="36" rx="18" fill="#141418" stroke="#27272A" stroke-width="1"/>
  <circle cx="872" cy="98" r="4" fill="#E4E4E7"/>
  <text x="888" y="103" fill="#D4D4D8" font-family="Geist Mono" font-size="13" letter-spacing="1">ROBINHOOD CHAIN · 4663</text>
  <text x="88" y="256" fill="#FFFFFF" font-family="Geist" font-size="60" font-weight="700" letter-spacing="-1.5">Don’t trust the hype.</text>
  <text x="88" y="328" fill="#A1A1AA" font-family="Geist" font-size="60" font-weight="700" letter-spacing="-1.5">Verify the token.</text>
  <text x="88" y="400" fill="#D4D4D8" font-family="Geist" font-size="24" font-weight="400">Evidence-backed onchain token intelligence, contract security,</text>
  <text x="88" y="434" fill="#D4D4D8" font-family="Geist" font-size="24" font-weight="400">holder concentration, and real-time alerts for Robinhood Chain.</text>
  <text x="88" y="546" fill="#A1A1AA" font-family="Geist Mono" font-size="16">PROOF — Know what you’re holding.</text>
  <text x="1112" y="546" text-anchor="end" fill="#71717A" font-family="Geist Mono" font-size="16">@futurelaunchxyz</text>
</svg>`;

function renderPng(svg, width) {
  const resvg = new Resvg(svg, {
    font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Geist' },
    fitTo: { mode: 'width', value: width },
  });
  return resvg.render().asPng();
}

const files = [
  ['proof-mark.svg', markDarkSvg],
  ['proof-mark-light.svg', markLightSvg],
  ['proof-mark-transparent.svg', markTransparentSvg],
  ['proof-wordmark.svg', wordmarkSvg],
  ['favicon.svg', markDarkSvg],
  ['proof-logo-512.png', renderPng(markDarkSvg, 512)],
  ['proof-logo-1024.png', renderPng(markDarkSvg, 1024)],
  ['apple-touch-icon.png', renderPng(markDarkSvg, 180)],
  ['favicon-32.png', renderPng(markDarkSvg, 32)],
  ['og-image.png', renderPng(ogSvg, 1200)],
];

for (const [name, content] of files) {
  fs.writeFileSync(path.join(outDir, name), content);
  fs.writeFileSync(path.join(copyDir, name), content);
}
fs.writeFileSync(path.join(root, 'public/favicon.svg'), markDarkSvg);
fs.writeFileSync(path.join(root, 'public/apple-touch-icon.png'), renderPng(markDarkSvg, 180));
console.log('Generated', files.length, 'brand assets in public/brand and /workspace/proof-brand');
