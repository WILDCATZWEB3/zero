import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

const outDirs = [
  path.resolve("public/brand"),
  path.resolve("/workspace/zero-brand"),
];
for (const dir of outDirs) fs.mkdirSync(dir, { recursive: true });

// Remove legacy PROOF assets from public/brand
const pubBrand = path.resolve("public/brand");
for (const f of fs.readdirSync(pubBrand)) {
  if (f.startsWith("proof-")) fs.unlinkSync(path.join(pubBrand, f));
}

// Premium monochrome zero mark: octagonal verification seal + geometric slashed-zero + subtle check
const markDarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <path d="M18 8H46L56 18V46L46 56H18L8 46V18L18 8Z" stroke="#27272A" stroke-width="1.5"/>
  <rect x="20" y="15" width="22" height="32" rx="11" stroke="#FFFFFF" stroke-width="4.2"/>
  <path d="M23.5 40L38.5 22" stroke="#A1A1AA" stroke-width="2.4" stroke-linecap="square"/>
  <circle cx="46" cy="46" r="8.5" fill="#09090B" stroke="#3F3F46" stroke-width="1.4"/>
  <path d="M42.2 46.2L44.8 48.8L50 43.4" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const markLightSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#FFFFFF"/>
  <path d="M18 8H46L56 18V46L46 56H18L8 46V18L18 8Z" stroke="#D4D4D8" stroke-width="1.5"/>
  <rect x="20" y="15" width="22" height="32" rx="11" stroke="#09090B" stroke-width="4.2"/>
  <path d="M23.5 40L38.5 22" stroke="#52525B" stroke-width="2.4" stroke-linecap="square"/>
  <circle cx="46" cy="46" r="8.5" fill="#FFFFFF" stroke="#D4D4D8" stroke-width="1.4"/>
  <path d="M42.2 46.2L44.8 48.8L50 43.4" stroke="#09090B" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const markTransparentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <path d="M16 6H48L58 16V48L48 58H16L6 48V16L16 6Z" stroke="#3F3F46" stroke-width="2"/>
  <rect x="20" y="15" width="22" height="32" rx="11" stroke="#FFFFFF" stroke-width="4.5"/>
  <path d="M23.5 40L38.5 22" stroke="#A1A1AA" stroke-width="2.6" stroke-linecap="square"/>
  <circle cx="46" cy="46" r="8.5" fill="#09090B" stroke="#52525B" stroke-width="1.5"/>
  <path d="M42.2 46.2L44.8 48.8L50 43.4" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 216 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#09090B"/>
  <path d="M18 8H46L56 18V46L46 56H18L8 46V18L18 8Z" stroke="#27272A" stroke-width="1.5"/>
  <rect x="20" y="15" width="22" height="32" rx="11" stroke="#FFFFFF" stroke-width="4.2"/>
  <path d="M23.5 40L38.5 22" stroke="#A1A1AA" stroke-width="2.4" stroke-linecap="square"/>
  <circle cx="46" cy="46" r="8.5" fill="#09090B" stroke="#3F3F46" stroke-width="1.4"/>
  <path d="M42.2 46.2L44.8 48.8L50 43.4" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter"/>
  <text x="80" y="42" fill="#FFFFFF" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="31" font-weight="600" letter-spacing="0.06em">zero</text>
</svg>`;

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="7" fill="#09090B"/>
  <path d="M9 4H23L28 9V23L23 28H9L4 23V9L9 4Z" stroke="#27272A" stroke-width="1"/>
  <rect x="10" y="8" width="12" height="16" rx="6" stroke="#FFFFFF" stroke-width="2.4"/>
  <path d="M12 20.5L20 11.5" stroke="#A1A1AA" stroke-width="1.5" stroke-linecap="square"/>
  <path d="M20.2 22.4L21.8 24L25 20.8" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="square"/>
</svg>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">
  <rect width="1200" height="630" fill="#050506"/>
  <defs>
    <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
      <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#18181B" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#grid)" opacity="0.65"/>
  <rect x="44" y="44" width="1112" height="542" rx="20" stroke="#27272A" stroke-width="1.5" fill="#09090B" fill-opacity="0.88"/>

  <!-- Emblem -->
  <g transform="translate(96, 118) scale(1.65)">
    <rect width="64" height="64" rx="14" fill="#09090B" stroke="#27272A" stroke-width="1.2"/>
    <path d="M18 8H46L56 18V46L46 56H18L8 46V18L18 8Z" stroke="#3F3F46" stroke-width="1.5"/>
    <rect x="20" y="16" width="24" height="32" rx="12" stroke="#FFFFFF" stroke-width="4.5"/>
    <path d="M23.5 41.5L40.5 22.5" stroke="#A1A1AA" stroke-width="2.6" stroke-linecap="square"/>
    <path d="M40.5 44.5L43.5 47.5L49.5 41.5" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter"/>
  </g>

  <text x="232" y="176" fill="#FFFFFF" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="60" font-weight="600" letter-spacing="0.04em">zero</text>
  <text x="234" y="216" fill="#A1A1AA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="20" font-weight="500" letter-spacing="0.14em">SOLANA TOKEN INTELLIGENCE</text>

  <text x="96" y="344" fill="#FFFFFF" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="50" font-weight="600" letter-spacing="-0.02em">Don’t trust the hype.</text>
  <text x="96" y="408" fill="#D4D4D8" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="50" font-weight="500" letter-spacing="-0.02em">Verify the token.</text>

  <line x1="96" y1="468" x2="1104" y2="468" stroke="#27272A" stroke-width="1"/>
  <text x="96" y="518" fill="#A1A1AA" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="21">Mint &amp; Freeze Authorities  ·  Token-2022 Extensions  ·  Holder Concentration  ·  Telegram Alerts</text>
  <text x="96" y="554" fill="#71717A" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="18">zero — Know what you’re holding.</text>
</svg>`;

function renderPng(svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: { loadSystemFonts: true },
  });
  return resvg.render().asPng();
}

const files = [
  ["zero-mark.svg", Buffer.from(markDarkSvg)],
  ["zero-mark-light.svg", Buffer.from(markLightSvg)],
  ["zero-mark-transparent.svg", Buffer.from(markTransparentSvg)],
  ["zero-wordmark.svg", Buffer.from(wordmarkSvg)],
  ["favicon.svg", Buffer.from(faviconSvg)],
  ["favicon-32.png", renderPng(faviconSvg, 32)],
  ["apple-touch-icon.png", renderPng(markDarkSvg, 180)],
  ["zero-logo-512.png", renderPng(markDarkSvg, 512)],
  ["zero-logo-1024.png", renderPng(markDarkSvg, 1024)],
  ["og-image.png", renderPng(ogSvg, 1200)],
];

for (const dir of outDirs) {
  for (const [name, data] of files) {
    fs.writeFileSync(path.join(dir, name), data);
  }
}

fs.writeFileSync(path.resolve("public/favicon.svg"), faviconSvg);
fs.writeFileSync(path.resolve("public/apple-touch-icon.png"), renderPng(markDarkSvg, 180));

console.log("Generated zero brand assets:", files.map(([n]) => n).join(", "));
