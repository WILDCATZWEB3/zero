const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (x) => {
  if (x === null || x === undefined || !isFinite(x)) return '–';
  const a = Math.abs(x), s = x < 0 ? '-' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  if (a >= 1) return `${s}$${a.toFixed(0)}`;
  return `${s}$${a.toFixed(2)}`;
};
const pct = (x, d = 0) => (x === null || x === undefined ? '–' : `${Number(x).toFixed(d)}%`);
const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '');
const color = (org) => (org >= 80 ? 'var(--g)' : org >= 50 ? 'var(--a)' : 'var(--r)');
const tx = (h) => `<a class="mono" href="https://solscan.io/tx/${esc(h)}" target="_blank" rel="noopener">${short(h)}</a>`;
const acct = (a, label) => `<a class="mono" href="https://solscan.io/account/${esc(a)}" target="_blank" rel="noopener">${short(a)}</a>${label ? ` <span class="tag">${esc(label)}</span>` : ''}`;
const span = (s) => (s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const ago = (ts) => { const d = Date.now() / 1000 - ts; return d < 60 ? `${Math.round(d)}s ago` : d < 3600 ? `${Math.round(d / 60)}m ago` : `${(d / 3600).toFixed(1)}h ago`; };

let boardSource = 'trending';

async function loadBoard() {
  const body = $('#board-body');
  try {
    const b = await (await fetch(`/api/board?source=${boardSource}`)).json();
    const pick = $('#pick');
    if (b.rows.length && !pick.dataset.done && boardSource === 'trending') {
      pick.dataset.done = '1';
      pick.innerHTML = '<span class="muted" style="font-size:13px;align-self:center">Trending now:</span>' +
        b.rows.slice().sort((x, y) => y.volume24hUsd - x.volume24hUsd).slice(0, 8).map((r) => `<button data-mint="${esc(r.mint)}">$${esc(r.symbol)}</button>`).join('');
    }
    if (!b.rows.length) body.innerHTML = `<p class="muted"><span class="spin"></span>Checking ${b.pending || ''} pools… first run takes a moment.</p>`;
    else body.innerHTML = `<table><thead><tr><th>#</th><th>Token</th><th class="num">24h reported</th><th class="num">Est. real</th><th>Flagged share</th><th>Main pattern</th><th class="num">Sample</th></tr></thead><tbody>` +
      b.rows.map((r, i) => `<tr class="click" data-mint="${esc(r.mint)}" data-pool="${esc(r.pool)}"><td class="num">${i + 1}</td><td><b>$${esc(r.symbol)}</b> <span class="muted">${esc(r.dex || '')}</span></td><td class="num">${usd(r.volume24hUsd)}</td><td class="num">${usd(r.real24hUsd)}</td><td class="num">${pct(r.flaggedPct)}<span class="meter"><i style="width:${r.flaggedPct}%;background:${color(r.organicPct)}"></i></span></td><td>${esc(r.topPattern || '—')}</td><td class="num muted">${r.trades} trades / ${span(r.spanSec)}</td></tr>`).join('') +
      `</tbody></table>${b.pending > 0 ? `<p class="muted"><span class="spin"></span>${b.pending} more pools being checked…</p>` : `<p class="muted" style="font-size:12px">Updated ${b.generatedAt ? new Date(b.generatedAt).toLocaleTimeString() : ''}. Each row uses that pool's latest trade sample.</p>`}`;
    if (b.building || !b.rows.length) setTimeout(loadBoard, 4000);
  } catch { body.innerHTML = '<p class="err">Could not load the board.</p>'; }
}

function spark(ohlcv) {
  if (!ohlcv?.length) return '';
  const rows = ohlcv.slice().reverse();
  const vols = rows.map((r) => r[5]);
  const max = Math.max(...vols, 1);
  const w = 100 / rows.length;
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none">${rows.map((r, i) => `<rect x="${i * w + 0.3}" y="${40 - (r[5] / max) * 38}" width="${w - 0.6}" height="${(r[5] / max) * 38}" fill="#111" opacity=".85"><title>${new Date(r[0] * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${usd(r[5])}</title></rect>`).join('')}</svg>`;
}

function render(r) {
  const s = r.score, e = r.estimate, sm = r.sample;
  const counted = r.patterns.filter((p) => p.countsTowardFake);
  const ctx = r.patterns.filter((p) => !p.countsTowardFake);
  const pats = [...counted.sort((a, b) => b.flaggedUsd - a.flaggedUsd), ...ctx];
  const share = location.origin + '/t/' + r.token.address;
  const xText = encodeURIComponent(`$${r.token.symbol}: ${s.organicPct.toFixed(0)}% of sampled volume looks organic (est. real 24h volume ${usd(e.real24hUsd)} of ${usd(e.reported24hUsd)} reported). Checked with zero`);
  const winners = r.winners;
  const h = r.holders;
  return `
  <div class="tokenhead">
    ${r.token.image ? `<img src="${esc(r.token.image)}" alt="">` : ''}
    <div><div class="sym">$${esc(r.token.symbol)} <span class="muted" style="font-size:16px;font-weight:400">${esc(r.token.name)}</span></div>
    <div class="addr mono">${esc(r.token.address)} · pool ${acct(r.pool.address)} on ${esc(r.pool.dex)}</div></div>
    <div class="actions"><a class="btn" href="/api/card/${esc(r.token.address)}.png" target="_blank">Share card</a><a class="btn" href="https://x.com/intent/post?text=${xText}&url=${encodeURIComponent(share)}" target="_blank" rel="noopener">Post</a><a class="btn" href="/api/check?mint=${esc(r.token.address)}" target="_blank">JSON</a></div>
  </div>

  <div class="card score">
    <div>
      <div class="big" style="color:${color(s.organicPct)}">${pct(s.organicPct)}</div>
      <div class="verdict">organic volume · ${esc(s.verdictText)}</div>
    </div>
    <div>
      <div class="bar"><i style="width:${s.organicPct}%;background:${color(s.organicPct)}"></i><i style="width:${s.flaggedPct}%;background:#e5e5e5"></i></div>
      <div class="kv">
        <div><b>${usd(e.reported24hUsd)}</b><span>24h volume reported (this pool)</span></div>
        <div><b style="color:${color(s.organicPct)}">${usd(e.real24hUsd)}</b><span>Estimated real 24h volume</span></div>
        <div><b>${pct(s.top5SharePct)}</b><span>Volume from top 5 wallets in sample</span></div>
      </div>
      <div class="note"><b>Sample:</b> ${esc(sm.note)} ${sm.truncated ? 'Older trades were not read.' : ''} ${usd(s.sampleFlaggedUsd)} of ${usd(s.sampleUsd)} sampled volume matched a flagged pattern; ${pct(s.flaggedTradePct)} of trades were touched. The 24h estimate scales the sample share to the reported 24h figure.</div>
    </div>
  </div>

  <div class="grid g2" style="margin-top:16px">
    <div class="card">
      <h3>Flagged patterns · receipts</h3>
      ${pats.length ? pats.map((p) => `<div class="pat">
        <div class="pat-head"><b>${esc(p.title)}</b><span class="tag ${p.countsTowardFake ? '' : 'ctx'}">${p.countsTowardFake ? usd(p.flaggedUsd) + ' · ' + p.tradeCount + ' trades' : 'context only'}</span></div>
        <div class="muted" style="font-size:13px">${esc(p.explain)} Wallets involved: ${p.wallets.length}.</div>
        <details><summary>Show ${Math.min(p.receipts.length, 40)} receipts${p.tradeCount > p.receipts.length ? ` of ${p.tradeCount}` : ''}</summary>
          <div class="table-wrap"><table><thead><tr><th>Tx</th><th>Wallet</th><th>Side</th><th class="num">USD</th><th>When</th></tr></thead><tbody>
          ${p.receipts.map((x) => `<tr><td>${tx(x.tx)}</td><td>${acct(x.wallet)}</td><td>${x.kind}</td><td class="num">${usd(x.usd)}</td><td class="muted">${ago(x.ts)}</td></tr>`).join('')}
          </tbody></table></div></details>
      </div>`).join('') : '<p class="muted">No flagged patterns in this sample.</p>'}
    </div>
    <div class="card">
      <h3>Hourly volume · last 24h</h3>
      ${spark(r.ohlcv) || '<p class="muted">No chart data.</p>'}
      <h3 style="margin-top:20px">Most active wallets in sample</h3>
      <div class="table-wrap"><table><thead><tr><th>Wallet</th><th class="num">Buys/Sells</th><th class="num">Volume</th><th class="num">Share</th><th class="num">Net cash</th></tr></thead><tbody>
      ${r.wallets.slice(0, 10).map((w) => `<tr><td>${w.flagged ? '<span class="dot" style="background:var(--r)" title="Flagged pattern"></span>' : '<span class="dot" style="background:#ddd"></span>'}${acct(w.wallet)}</td><td class="num">${w.buys}/${w.sells}</td><td class="num">${usd(w.grossUsd)}</td><td class="num">${pct(w.sharePct, 1)}</td><td class="num ${w.netUsd >= 0 ? 'pos' : 'neg'}">${usd(w.netUsd)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="muted" style="font-size:12px">Red dot = wallet involved in a flagged pattern. Net cash = sold minus bought inside the sample.</p>
    </div>
  </div>

  ${r.meta.paidFeatures ? `<div class="grid g2" style="margin-top:16px">
    <div class="card">
      <h3>Who's winning</h3>
      ${winners ? `
        <div class="kv" style="margin-top:0;grid-template-columns:repeat(3,1fr)">
          <div><b>${pct(winners.summary.top1SharePct)}</b><span>of profit went to the #1 trader</span></div>
          <div><b>${pct(winners.summary.top10PctSharePct)}</b><span>to the top ${winners.summary.top10PctCount} of ${winners.summary.traders} listed</span></div>
          <div><b>${winners.flaggedOverlap}</b><span>top traders also flagged in sample</span></div>
        </div>
        <div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Trader</th><th class="num">Realized</th><th class="num">Unrealized</th><th class="num">Bought</th></tr></thead><tbody>
        ${winners.top.slice(0, 10).map((t) => `<tr><td>${t.flaggedInSample ? '<span class="dot" style="background:var(--r)"></span>' : '<span class="dot" style="background:#ddd"></span>'}${acct(t.address, t.label)}</td><td class="num ${t.realized >= 0 ? 'pos' : 'neg'}">${usd(t.realized)}</td><td class="num">${t.unrealized ? usd(t.unrealized) : '–'}</td><td class="num">${usd(t.buyUsd)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="muted" style="font-size:12px">Top ${winners.summary.traders} traders by realized PnL from CoinGecko. ${winners.summary.inProfit} of them are in profit, sharing ${usd(winners.summary.totalProfitUsd)}.</p>`
      : '<p class="muted">Top-trader PnL needs a CoinGecko Analyst key. Wallet net cash from the trade sample is shown above.</p>'}
    </div>
    <div class="card">
      <h3>Holder concentration</h3>
      ${h ? `
        <div class="kv" style="margin-top:0">
          ${h.count ? `<div><b>${Number(h.count).toLocaleString()}</b><span>holders</span></div>` : ''}
          ${h.distribution && h.distribution.top_10 ? `<div><b>${pct(h.distribution.top_10, 1)}</b><span>held by top 10</span></div>` : ''}
          ${h.list?.length && h.top10ExPoolsPct !== null && h.top10ExPoolsPct !== undefined ? `<div><b>${pct(h.top10ExPoolsPct, 1)}</b><span>top 10 excl. pools</span></div>` : ''}
        </div>
        ${h.list?.length ? `<div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>#</th><th>Holder</th><th class="num">Share</th><th class="num">Value</th></tr></thead><tbody>
        ${h.list.slice(0, 10).map((x) => `<tr><td class="num">${x.rank}</td><td>${acct(x.address, x.label)}</td><td class="num">${pct(x.pct, 2)}</td><td class="num">${usd(x.valueUsd)}</td></tr>`).join('')}
        </tbody></table></div>` : ''}`
        : '<p class="muted empty">Holder data not available for this token</p>'}
    </div>
  </div>` : ''}
  <p class="muted" style="font-size:12px;margin-top:12px">Checked ${new Date(r.meta.generatedAt).toLocaleString()} · ${r.meta.paidFeatures ? 'CoinGecko Pro API' : 'CoinGecko public onchain API'} · Flags describe patterns, not intent.</p>`;
}

async function run(mint, pool) {
  const box = $('#result');
  box.hidden = false;
  box.innerHTML = `<div class="card"><span class="spin"></span>Reading the latest trades for <span class="mono">${esc(short(mint))}</span>…</div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (location.pathname !== `/t/${mint}`) history.pushState({}, '', `/t/${mint}`);
  try {
    const res = await fetch(`/api/check?mint=${encodeURIComponent(mint)}${pool ? `&pool=${pool}` : ''}`);
    const r = await res.json();
    if (!res.ok) throw new Error(r.error || 'Check failed');
    box.innerHTML = render(r);
    if (!r.meta.paidFeatures) {
      $('#tab-volume').hidden = true;
      if (boardSource === 'volume') {
        boardSource = 'trending';
        document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.src === 'trending'));
        $('#board-body').innerHTML = '<p class="muted"><span class="spin"></span>Loading…</p>';
        loadBoard();
      }
    }
    document.title = `$${r.token.symbol}: ${r.score.organicPct.toFixed(0)}% organic · zero`;
  } catch (e) { box.innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
}

$('#f').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#q').value.trim(); if (v) run(v); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mint]');
  if (b && !e.target.closest('a')) { $('#q').value = b.dataset.mint; run(b.dataset.mint, b.dataset.pool); }
  const t = e.target.closest('#tabs button');
  if (t) { boardSource = t.dataset.src; document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === t)); $('#board-body').innerHTML = '<p class="muted"><span class="spin"></span>Loading…</p>'; loadBoard(); }
});
fetch('/api/health').then((r) => r.json()).then((h) => { if (h.paidFeatures) $('#tab-volume').hidden = false; });
const m = location.pathname.match(/^\/t\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
if (m) { $('#q').value = m[1]; run(m[1]); }
loadBoard();
