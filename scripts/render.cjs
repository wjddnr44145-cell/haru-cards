#!/usr/bin/env node
// Render a post folder (posts/<id>/post.json) into Instagram assets — design A ("클린 핀테크").
// usage: node scripts/render.cjs posts/<id>
//
// Output: cardNN.jpg (1080x1350 carousel), story.jpg (1080x1920), reel.mp4 (10 s, 9:16),
// reel_cover.jpg, slides.json.  Older renderers: scripts/render_v2.cjs (editorial), scripts/render_v1.cjs.
//
// Design A (chosen by the user 12/8): one fixed, app-like brand system —
//  * white background, ink #191F28, one blue #2F6BFF, warning red #F04452, grey boxes #F2F4F6, big radii
//  * every card: blue tag → bold headline → one block (number card / rows / groups / steps / lines) → blue tip box
//  * inline marks:  **blue bold**   __bold__   *red bold* (for "하지만"-type turns)   \n line break
//  * a point that starts with "!" is a big bold punch line, "~" a small grey aside
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const NM = path.join(ROOT, "node_modules");
const W = 1080, H = 1350, SH = 1920;
const HANDLE = "@news___pick";
const TAKE_LABEL = "한 줄 정리";
const C = { bg: "#FFFFFF", ink: "#191F28", sub: "#4E5968", mute: "#8B95A1", blue: "#2F6BFF", red: "#F04452", grey: "#F2F4F6", line: "#E5E8EB", tip: "#E8F3FF", tipInk: "#1B64DA", redBg: "#FFF0F1", green: "#00B386" };

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const rich = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>')
  .replace(/__(.+?)__/g, '<b class="st">$1</b>')
  .replace(/\*(.+?)\*/g, '<b class="rd">$1</b>')
  .replace(/\n/g, "<br>");
const plain = (s) => String(s ?? "").replace(/\*\*|__|\*/g, "");
const fileUrl = (p) => "file://" + p.split(path.sep).map(encodeURIComponent).join("/");
// Kinetic captions (12/27): split rich() HTML into words that pop one by one across [start, start+span] s,
// keeping <b> styling around each word. Words get the "kw" animation with staggered delays.
function kinetic(html, start, span) {
  const parts = html.split(/(<[^>]+>)/).filter((x) => x !== "");
  const words = [];
  const stack = [];
  const out = [];
  for (const p of parts) {
    if (p.startsWith("<br")) { out.push({ br: true }); continue; }
    if (p.startsWith("</")) { stack.pop(); continue; }
    if (p.startsWith("<")) { stack.push(p); continue; }
    p.split(/(\s+)/).forEach((w) => {
      if (!w) return;
      if (/^\s+$/.test(w)) out.push({ sp: true });
      else { const o = { w, open: stack.slice() }; out.push(o); words.push(o); }
    });
  }
  const n = Math.max(1, words.length);
  const step = Math.max(0.06, span / n);
  words.forEach((o, i) => (o.t = start + i * step));
  return out.map((o) => o.br ? "<br>" : o.sp ? " " : `<span class="kw a" style="animation:kw .28s ${o.t.toFixed(2)}s both">${o.open.join("")}${o.w}${o.open.map(() => "</b>").join("")}</span>`).join("");
}
const MASCOT = path.join(__dirname, "..", "assets", "mascot");

// Reel backgrounds (12/27 user request: pattern + colour change every post, never repeat).
// 16 patterns x 12 pastel palettes x 3 scales = 576 combos. Each post gets the first unused combo in a
// fixed shuffled order (history = posts/*/bg_theme.json), never sharing pattern or palette with the
// previous post. Re-rendering a post reuses its own bg_theme.json. post.reel.bg = {pattern, palette, scale} overrides.
const svgUri = (svg) => `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')`; // single quotes: lives inside a style="..." attribute
const BG_PALETTES = {
  cream: ["#FFF8EC", "#F6DDB4"], mint: ["#EAFBF3", "#B9E8D2"], sky: ["#EEF4FF", "#C9DAFF"], lavender: ["#F5F0FF", "#D9CCFF"],
  peach: ["#FFF1EA", "#FFCDB8"], lemon: ["#FFFCE3", "#F3E58A"], rose: ["#FFF0F4", "#FFC8D6"], sage: ["#F2F7ED", "#CFE2BD"],
  ice: ["#EEFBFD", "#BDEAF2"], sand: ["#F9F4EC", "#E4D3BB"], mist: ["#F3F4F9", "#C8CDE2"], apricot: ["#FFF6E8", "#FFD6A0"],
};
const BG_PATTERNS = {
  dots: (f, z) => [`radial-gradient(${f} 22%, transparent 23%)`, `${64 * z}px ${64 * z}px`],
  grid: (f, z) => [`linear-gradient(${f} 3px, transparent 3px), linear-gradient(90deg, ${f} 3px, transparent 3px)`, `${80 * z}px ${80 * z}px`],
  stripes: (f, z) => [`repeating-linear-gradient(45deg, ${f} 0 ${14 * z}px, transparent ${14 * z}px ${46 * z}px)`, "auto"],
  checker: (f, z) => [`conic-gradient(${f} 25%, transparent 0 50%, ${f} 0 75%, transparent 0)`, `${120 * z}px ${120 * z}px`],
  lines: (f, z) => [`repeating-linear-gradient(0deg, ${f} 0 3px, transparent 3px ${56 * z}px)`, "auto"],
  sunburst: (f, z) => [`repeating-conic-gradient(from 0deg at 50% 105%, ${f} 0 ${4 * z}deg, transparent ${4 * z}deg ${12 * z}deg)`, "auto"],
  rings: (f, z) => [`repeating-radial-gradient(circle at 85% 15%, ${f} 0 ${6 * z}px, transparent ${6 * z}px ${42 * z}px)`, "auto"],
  blobs: (f, z) => [`radial-gradient(circle at 12% 18%, ${f} 0 ${240 * z}px, transparent ${242 * z}px), radial-gradient(circle at 92% 55%, ${f} 0 ${300 * z}px, transparent ${302 * z}px), radial-gradient(circle at 20% 95%, ${f} 0 ${200 * z}px, transparent ${202 * z}px)`, "auto"],
  waves: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="60"><path d="M0 30 Q40 6 80 30 T160 30" stroke="${f}" stroke-width="8" fill="none"/></svg>`), `${160 * z}px ${60 * z}px`],
  zigzag: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="48"><polyline points="0,36 20,12 40,36 60,12 80,36" stroke="${f}" stroke-width="8" fill="none" stroke-linejoin="round"/></svg>`), `${80 * z}px ${48 * z}px`],
  plus: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><path d="M45 30v30M30 45h30" stroke="${f}" stroke-width="7" stroke-linecap="round"/></svg>`), `${90 * z}px ${90 * z}px`],
  triangles: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="110" height="96"><path d="M55 22 L80 66 L30 66 Z" fill="none" stroke="${f}" stroke-width="8" stroke-linejoin="round"/></svg>`), `${110 * z}px ${96 * z}px`],
  confetti: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect x="14" y="26" width="44" height="16" rx="8" fill="${f}" transform="rotate(30 36 34)"/><circle cx="140" cy="40" r="13" fill="${f}"/><rect x="104" y="128" width="44" height="16" rx="8" fill="${f}" transform="rotate(-40 126 136)"/><circle cx="50" cy="150" r="10" fill="${f}"/><path d="M168 92 l14 24 l-28 0 z" fill="${f}"/></svg>`), `${200 * z}px ${200 * z}px`],
  sparkle: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><path d="M40 20 Q44 40 60 44 Q44 48 40 68 Q36 48 20 44 Q36 40 40 20Z" fill="${f}"/><path d="M110 90 Q112 100 120 102 Q112 104 110 114 Q108 104 100 102 Q108 100 110 90Z" fill="${f}"/></svg>`), `${140 * z}px ${140 * z}px`],
  hearts: (f, z) => [svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><path d="M60 84 C30 62 28 40 44 34 C54 30 60 40 60 44 C60 40 66 30 76 34 C92 40 90 62 60 84Z" fill="${f}"/></svg>`), `${120 * z}px ${120 * z}px`],
  halftone: (f, z) => [`radial-gradient(${f} 30%, transparent 31%), radial-gradient(${f} 30%, transparent 31%)`, `${48 * z}px ${48 * z}px`, `0 0, ${24 * z}px ${24 * z}px`],
};
function bgOrder() {
  const P = Object.keys(BG_PATTERNS), C2 = Object.keys(BG_PALETTES), S = [1, 1.5, 0.75];
  const all = [];
  for (const s of S) for (const p of P) for (const c of C2) all.push({ pattern: p, palette: c, scale: s });
  let seed = 20261227; // fixed shuffle so the order is stable across runs
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all.sort((a, b) => S.indexOf(a.scale) - S.indexOf(b.scale)); // use every pattern x palette once before reusing at another scale
}
function pickBg(post, dir) {
  const own = path.join(dir, "bg_theme.json");
  if (post.reel && post.reel.bg) return post.reel.bg;
  if (fs.existsSync(own)) return JSON.parse(fs.readFileSync(own, "utf8"));
  const postsDir = path.join(__dirname, "..", "posts");
  const hist = fs.readdirSync(postsDir).filter((d) => fs.existsSync(path.join(postsDir, d, "bg_theme.json"))).sort()
    .map((d) => JSON.parse(fs.readFileSync(path.join(postsDir, d, "bg_theme.json"), "utf8")));
  const key = (t) => `${t.pattern}|${t.palette}|${t.scale}`;
  const used = new Set(hist.map(key));
  const last = hist.at(-1) || {};
  const order = bgOrder();
  const pick = order.find((t) => !used.has(key(t)) && t.pattern !== last.pattern && t.palette !== last.palette)
    || order.find((t) => !used.has(key(t))) || order[hist.length % order.length];
  fs.writeFileSync(own, JSON.stringify(pick) + "\n");
  return pick;
}
function bgLayer(t) {
  const [base, fg] = BG_PALETTES[t.palette] || BG_PALETTES.sky;
  const [img, size, pos] = (BG_PATTERNS[t.pattern] || BG_PATTERNS.dots)(fg, t.scale || 1);
  return `<div class="bgp a" style="position:absolute;inset:-240px;background-color:${base};background-image:${img};background-size:${size};${pos ? `background-position:${pos};` : ""}animation:bgdrift VAR_T linear both"></div>`;
}

function fontCss() {
  const pre = path.join(NM, "pretendard/dist/web/static/woff2");
  return ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700", "ExtraBold:800", "Black:900"].map((x) => {
    const [n, w] = x.split(":");
    return `@font-face{font-family:P;font-weight:${w};src:url(${fileUrl(path.join(pre, `Pretendard-${n}.woff2`))}) format("woff2")}`;
  }).join("\n");
}

function css() {
  const k = (n) => `calc(var(--k,1)*${n}px)`;
  return `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:P,sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:break-word;background:${C.bg};color:${C.ink};letter-spacing:-.02em}
.s{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${C.bg};color:${C.ink}}
.hl{color:${C.blue};font-weight:800}
.st{font-weight:800}
.rd{color:${C.red};font-weight:800}
.hd{position:absolute;left:96px;right:96px;top:84px;display:flex;justify-content:space-between;align-items:center;z-index:3}
.logo{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:800;letter-spacing:-.03em}
.logo i{width:34px;height:34px;border-radius:10px;background:${C.blue};display:block;position:relative}
.logo i:after{content:"";position:absolute;left:9px;top:9px;width:16px;height:16px;border-radius:50%;background:#fff}
.logo small{font-size:24px;font-weight:600;color:${C.mute};margin-left:4px}
.pg{font-size:26px;font-weight:600;color:${C.mute}}
.m{position:absolute;left:96px;right:96px;top:200px;bottom:150px;display:flex;flex-direction:column}
.src{position:absolute;left:96px;right:96px;bottom:76px;font-size:24px;color:${C.mute};font-weight:500}
.k{font-size:${k(32)};font-weight:700;color:${C.blue}}
.k.r{color:${C.red}}
h1{margin-top:${k(22)};font-size:${k(84)};line-height:1.2;font-weight:800;letter-spacing:-.045em}
h2{margin-top:${k(20)};font-size:${k(68)};line-height:1.24;font-weight:800;letter-spacing:-.045em}
.sub{margin-top:${k(28)};font-size:${k(34)};line-height:1.55;color:${C.sub};font-weight:500}
.card{background:${C.grey};border-radius:40px;padding:${k(44)} 52px}
.blk{margin-top:${k(52)}}
.big{font-size:${k(150)};font-weight:800;letter-spacing:-.05em;color:${C.blue};line-height:1;white-space:nowrap}
.big small{font-size:${k(60)};margin-left:8px;color:${C.ink}}
.cap{font-size:${k(30)};font-weight:700;color:${C.sub}}
.chip{align-self:flex-start;display:inline-flex;align-items:center;gap:12px;background:${C.redBg};color:${C.red};font-size:30px;font-weight:700;padding:18px 30px;border-radius:999px;margin-bottom:${k(22)}}
.chip:before{content:"";width:14px;height:14px;border-radius:50%;background:${C.red}}
.photo{border-radius:40px;overflow:hidden;background:${C.grey} center/cover}
.credit{margin-top:10px;font-size:20px;color:${C.mute}}
/* rows / table */
table{width:100%;border-collapse:collapse;font-size:var(--tf,38px)}
th{text-align:left;font-size:24px;font-weight:700;color:${C.mute};padding:0 0 14px}
td{padding:var(--tp,28px) 0;font-weight:600;vertical-align:middle}
tbody tr+tr td{border-top:2px solid ${C.line}}
td:first-child{padding-right:20px}
td:not(:first-child),th:not(:first-child){text-align:right;font-weight:800;padding-left:20px}
tr.on td:not(:first-child){color:${C.blue}}
tr.on td:first-child{font-weight:800}
.tnote{margin-top:${k(18)};font-size:24px;line-height:1.45;color:${C.mute}}
/* groups */
.grp{border-radius:36px;padding:${k(36)} 44px}
.grp+.grp{margin-top:${k(24)}}
.grp h3{display:flex;align-items:center;gap:14px;font-size:${k(30)};font-weight:800;margin-bottom:${k(14)}}
.grp h3 i{width:18px;height:18px;border-radius:50%;display:block}
.grp p{font-size:${k(38)};font-weight:700;line-height:1.7;letter-spacing:-.03em}
.grp.bad{background:${C.redBg}}.grp.bad h3{color:${C.red}}.grp.bad h3 i{background:${C.red}}
.grp.good{background:${C.grey}}.grp.good h3{color:${C.sub}}.grp.good h3 i{background:${C.green}}.grp.good p{color:${C.sub}}
.grp.info{background:${C.tip}}.grp.info h3{color:${C.tipInk}}.grp.info h3 i{background:${C.blue}}
/* steps */
.step{display:flex;gap:30px;align-items:flex-start;padding:${k(32)} 0}
.step+.step{border-top:2px solid ${C.grey}}
.step .n{flex:none;width:60px;height:60px;border-radius:50%;background:${C.blue};color:#fff;font-size:30px;font-weight:800;display:flex;align-items:center;justify-content:center}
.step .t{font-size:${k(40)};font-weight:800;letter-spacing:-.03em;line-height:1.3;padding-top:6px}
.step .d{margin-top:10px;font-size:${k(30)};color:#6B7684;font-weight:500;line-height:1.45}
/* timeline */
.tl{margin-top:${k(44)};display:flex;position:relative}
.tl .x{flex:1;position:relative;padding-top:46px;font-size:${k(28)};font-weight:600;color:${C.sub};line-height:1.4}
.tl .x b{display:block;color:${C.ink};font-size:${k(32)};font-weight:800}
.tl .x:before{content:"";position:absolute;left:0;top:8px;width:22px;height:22px;border-radius:50%;background:${C.blue}}
.tl .x:after{content:"";position:absolute;left:30px;right:16px;top:18px;height:3px;background:#D1D6DB}
.tl .x:last-child:after{display:none}
/* lines */
.lines{display:flex;flex-direction:column;gap:${k(34)}}
.lines p{font-size:${k(40)};line-height:1.5;font-weight:600;color:${C.sub}}
.lines p.punch{font-size:${k(50)};line-height:1.4;font-weight:800;color:${C.ink}}
.lines p.aside{font-size:${k(30)};font-weight:500;color:${C.mute}}
.tip{margin-top:${k(36)};background:${C.tip};border-radius:30px;padding:${k(32)} 40px;font-size:${k(32)};font-weight:700;line-height:1.5;color:${C.tipInk}}
.tip .tl2{display:block;font-size:${k(24)};font-weight:800;margin-bottom:6px;opacity:.75}
.tip .hl,.tip .st{color:${C.tipInk};font-weight:900}
.btn{display:flex;align-items:center;justify-content:center;height:112px;border-radius:28px;font-size:36px;font-weight:800}
.btn.p{background:${C.blue};color:#fff}.btn.g{background:${C.grey};color:${C.sub}}
.btn+.btn{margin-top:18px}
/* image-led cover */
.cvp .hero{position:absolute;left:0;right:0;top:0;height:${k(800)};background:${C.grey} center/cover}
.cvp .hero:before{content:"";position:absolute;left:0;right:0;top:0;height:220px;background:linear-gradient(rgba(0,0,0,.45),transparent)}
.cvp .hd .logo,.cvp .hd .pg{color:#fff}
.cvp .hd .logo i{background:#fff}.cvp .hd .logo i:after{background:${C.blue}}
.cvp .badge{position:absolute;left:96px;top:calc(${k(800)} - 96px);z-index:4;background:${C.blue};color:#fff;border-radius:32px;padding:18px 40px 22px;font-size:${k(112)};font-weight:900;letter-spacing:-.05em;line-height:1;white-space:nowrap;box-shadow:0 18px 40px rgba(47,107,255,.35)}
.cvp .badge.r{background:${C.red};box-shadow:0 18px 40px rgba(240,68,82,.35)}
.cvp .pcredit{position:absolute;right:30px;top:calc(${k(800)} - 40px);font-size:18px;color:rgba(255,255,255,.8);z-index:3}
.cvp .m{top:calc(${k(800)} + 70px)}
.cvp h1{margin-top:${k(18)};font-size:${k(80)}}
.cvp .sub{margin-top:${k(20)};font-size:${k(32)}}
.cvp .m .chip{margin-bottom:${k(6)}}
/* art & photos on content cards */
.art{position:absolute;right:70px;top:150px;width:${k(270)};height:${k(270)};background:center/contain no-repeat;z-index:1;mix-blend-mode:multiply}
.has-art h2,.has-art .k{max-width:640px}
.has-art .blk:first-of-type{margin-top:${k(70)}}
.iphoto{margin-top:${k(40)};height:${k(430)};border-radius:36px;background:${C.grey} center/cover;flex:none}
`;
}

const hd = (i, total, tag) => `<div class="hd"><div class="logo"><i></i>하루카드${tag ? `<small>${esc(tag)}</small>` : ""}</div><div class="pg">${i} / ${total}</div></div>`;

function photoFile(dir, ...names) {
  return names.find((f) => f && f.endsWith(".jpg") && fs.existsSync(path.join(dir, f)));
}

function cover(post, dir, total) {
  const c = post.cover;
  const file = photoFile(dir, c.photo, c.bg);
  const credit = c.photo && file === c.photo ? c.photo_credit : c.bg_credit;
  const big = c.big || (post.reel && post.reel.big);
  if (file) {
    return `<div class="s cvp"><div class="hero" style="background-image:url(${fileUrl(path.join(dir, file))});background-position:${c.focus || "center"}"></div>${hd(1, total)}
      <div class="pcredit">${esc(credit || "")}</div>
      ${big ? `<div class="badge ${c.tone === "warn" ? "r" : ""}">${esc(big)}</div>` : ""}
      <div class="m">${post.share_to ? `<div class="chip">${esc(post.share_to)}에게 공유해 주세요</div>` : c.kicker ? `<div class="k">${esc(c.kicker)}</div>` : ""}
      <h1>${rich(c.title)}</h1>${c.sub ? `<div class="sub">${rich(c.sub)}</div>` : ""}</div>
      <div class="src">${esc(post.date_label || "")} · 넘겨서 확인 →</div></div>`;
  }
  let block = "";
  if (file) block = `<div class="photo" style="flex:1;min-height:300px;margin-top:${"calc(var(--k,1)*60px)"};background-image:url(${fileUrl(path.join(dir, file))})"></div><div class="credit">${esc(credit || "")}</div>`;
  else if (big) block = `<div class="card blk" style="margin-top:calc(var(--k,1)*70px)"><div class="cap">${esc(c.big_label || c.kicker || "")}</div><div class="big" style="margin-top:18px">${esc(big)}</div></div>`;
  return `<div class="s">${hd(1, total)}<div class="m">
    ${post.share_to ? `<div class="chip">${esc(post.share_to)}에게 공유해 주세요</div>` : ""}
    ${!post.share_to && c.kicker ? `<div class="k">${esc(c.kicker)}</div>` : ""}
    <h1>${rich(c.title)}</h1>
    ${c.sub ? `<div class="sub">${rich(c.sub)}</div>` : ""}${block}</div>
    <div class="src">${esc(post.date_label || "")} · 내 돈 뉴스 · 넘겨서 확인 →</div></div>`;
}

function lines(points) {
  return `<div class="lines">${(points || []).map((x) => {
    const cls = x.startsWith("!") ? "punch" : x.startsWith("~") ? "aside" : "";
    return `<p class="${cls}">${rich(cls ? x.slice(1).trim() : x)}</p>`;
  }).join("")}</div>`;
}

function block(it) {
  if (it.table) {
    const t = it.table, n = t.rows.length;
    const vars = n <= 3 ? "--tf:40px;--tp:32px" : n <= 5 ? "--tf:36px;--tp:24px" : n <= 7 ? "--tf:32px;--tp:17px" : "--tf:29px;--tp:12px";
    return `<div class="card blk" style="padding-top:calc(var(--k,1)*36px);padding-bottom:calc(var(--k,1)*20px)"><table style="${vars}">
      ${t.cols ? `<thead><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>` : ""}
      <tbody>${t.rows.map((r, k) => `<tr class="${(t.highlight || []).includes(k) ? "on" : ""}">${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${t.note ? `<div class="tnote">${rich(t.note)}</div>` : ""}`;
  }
  if (it.groups) {
    return `<div class="blk">${it.groups.map((g) => `<div class="grp ${g.tone || "info"}"><h3><i></i>${esc(g.label)}</h3><p>${rich(g.text)}</p></div>`).join("")}</div>`;
  }
  if (it.stat) {
    const s = it.stat;
    return `<div class="card blk">${s.label ? `<div class="cap">${rich(s.label)}</div>` : ""}<div class="big" style="margin-top:18px">${esc(s.value)}${s.unit ? `<small>${esc(s.unit)}</small>` : ""}</div></div>
      ${it.points ? `<div class="blk" style="margin-top:calc(var(--k,1)*40px)">${lines(it.points)}</div>` : ""}`;
  }
  if (it.layout === "list") {
    return `<div class="blk" style="margin-top:calc(var(--k,1)*30px)">${(it.points || []).map((x, k) => {
      const [t, ...d] = x.split("\n");
      return `<div class="step"><div class="n">${k + 1}</div><div><div class="t">${rich(t)}</div>${d.length ? `<div class="d">${rich(d.join(" "))}</div>` : ""}</div></div>`;
    }).join("")}</div>`;
  }
  return `<div class="blk">${lines(it.points)}</div>`;
}

function content(post, it, i, total, dir) {
  const art = it.art && fs.existsSync(path.join(dir, it.art)) ? it.art : null;
  const ph = it.photo && fs.existsSync(path.join(dir, it.photo)) ? it.photo : null;
  return `<div class="s ${art ? "has-art" : ""}">${hd(i + 2, total)}${art ? `<div class="art" style="background-image:url(${fileUrl(path.join(dir, art))})"></div>` : ""}<div class="m">
    <div class="k ${it.tone === "warn" ? "r" : ""}">${esc(it.tag || "")}</div>
    <h2>${rich(it.headline)}</h2>${ph ? `<div class="iphoto" style="background-image:url(${fileUrl(path.join(dir, ph))})"></div>` : ""}${block(it)}
    ${it.timeline ? `<div class="tl">${it.timeline.map((x) => `<div class="x"><b>${esc(x.t)}</b>${esc(x.d)}</div>`).join("")}</div>` : ""}
    ${it.why ? `<div class="tip">${it.why_label ? `<span class="tl2">${esc(it.why_label)}</span>` : ""}${rich(it.why)}</div>` : ""}</div>
    <div class="src">${[it.source ? "출처 · " + esc(it.source) : "", esc(it.art_credit || it.photo_credit || "")].filter(Boolean).join(" &nbsp;/&nbsp; ")}</div></div>`;
}

function splitTake(t) {
  const s = String(t || "");
  const m = s.match(/^(.+?[.!?])\s+(.+)$/s);
  return m ? [m[1], m[2]] : [s, ""];
}

function outro(post, total) {
  const [head, rest] = splitTake(post.take || (post.outro || {}).title);
  const hasTable = post.items.some((x) => x.table);
  const primary = post.share_to ? `${esc(post.share_to)} 단톡방에 공유하기` : hasTable ? "저장하고 내 경우 다시 보기" : `팔로우하고 매일 받아보기`;
  const second = post.share_to || hasTable ? `팔로우하고 매일 받아보기 ${HANDLE}` : `저장해 두고 다시 보기`;
  return `<div class="s">${hd(total, total)}<div class="m">
    <div class="k">${TAKE_LABEL}</div>
    <h2 style="font-size:calc(var(--k,1)*64px)">${rich(head)}</h2>
    ${rest ? `<div class="sub">${rich(rest)}</div>` : ""}
    <div style="margin-top:auto"><div class="btn p">${primary}</div><div class="btn g">${second}</div></div></div>
    <div class="src">${HANDLE} · 매일 아침 7시 · 저녁 6시</div></div>`;
}

async function show(page, html, tmp) {
  fs.writeFileSync(tmp, html);
  await page.goto(fileUrl(tmp), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(120);
}

// shrink --k until .m fits; one-line big numbers shrink to the width first
async function fit(page) {
  await page.evaluate(() => {
    const s = document.querySelector(".s"), m = s.querySelector(".m");
    for (const el of s.querySelectorAll(".big")) {
      let f = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 2 && f > 70) { f -= 6; el.style.fontSize = f + "px"; }
    }
    const mb = () => m.getBoundingClientRect().bottom;
    const over = () => m.scrollHeight > m.clientHeight + 1 || [...m.querySelectorAll("*")].some((c) => c.getBoundingClientRect().bottom > mb() + 1);
    let k = 1;
    while (over() && k > 0.6) { k -= 0.03; s.style.setProperty("--k", k); }
  });
}

function pickMusic(post, dir) {
  const MUSIC_DIR = path.join(ROOT, "assets/music");
  const pool = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")) : [];
  const moodKey = post.mood === "light" ? "light" : post.mood === "dark" ? "dark" : "neutral";
  if (post.music === "none") return null; // voice only
  if (fs.existsSync(path.join(dir, "music.mp3"))) return path.join(dir, "music.mp3"); // per-post track (make_music.py --post)
  let music = post.music ? `${post.music}.mp3` : null;
  if (!music) {
    const cands = pool.filter((f) => f.startsWith(moodKey)).sort();
    const h = [...String(post.issue || "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    music = cands.length ? cands[h % cands.length] : null;
  }
  return music && fs.existsSync(path.join(MUSIC_DIR, music)) ? path.join(MUSIC_DIR, music) : null;
}

function doc(body, h = H) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss()}${css()}
    body{width:${W}px;height:${h}px;overflow:hidden}</style></head><body>${body}</body></html>`;
}

async function main() {
  const dir = path.resolve(process.argv[2] || "");
  const post = JSON.parse(fs.readFileSync(path.join(dir, "post.json"), "utf8"));
  const total = post.items.length + 2;
  const slides = [cover(post, dir, total), ...post.items.map((it, i) => content(post, it, i, total, dir)), outro(post, total)];
  if (slides.length > 10) throw new Error("Instagram carousels allow at most 10 slides");
  const tmp = path.join(os.tmpdir(), `haru-${process.pid}.html`);

  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const files = [];
  for (let i = 0; i < slides.length; i++) {
    await show(page, doc(slides[i]), tmp);
    await fit(page);
    const name = `card${String(i + 1).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 92 });
    files.push(name);
  }

  // story: the cover as a floating card on light grey
  await page.setViewportSize({ width: W, height: SH });
  await show(page, doc(`<div style="position:relative;width:${W}px;height:${SH}px;background:${C.grey}">
    <div class="hd" style="top:130px"><div class="logo"><i></i>하루카드</div><div class="pg">${esc(post.date_label || "")}</div></div>
    <div class="k" style="position:absolute;left:96px;top:250px;font-size:36px">${post.format === "reel" ? "10초 요약" : "새 카드뉴스"}</div>
    <h2 style="position:absolute;left:96px;right:96px;top:300px;font-size:72px">${post.share_to ? `${esc(post.share_to)}에게 꼭<br>알려야 할 소식` : "오늘 내 돈에<br>닿는 뉴스"}</h2>
    <div style="position:absolute;left:150px;top:560px;width:780px;height:975px;border-radius:40px;box-shadow:0 24px 70px rgba(25,31,40,.16);background:url(${fileUrl(path.join(dir, files[0]))}) center/cover"></div>
    <div class="btn p" style="position:absolute;left:96px;right:96px;bottom:150px">프로필에서 ${post.format === "reel" ? "영상으로" : "전체 카드로"} 보기</div>
  </div>`, SH), tmp);
  await page.screenshot({ path: path.join(dir, "story.jpg"), type: "jpeg", quality: 92 });
  await browser.close();

  await motionReel(post, dir, tmp);
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify(files, null, 1));
  console.log(`rendered ${files.length} slides + story + reel (design A) → ${dir}`);
}

// 10-second motion reel in design A.
//   0.0–3.2 s  (photo card) + big blue number pops + hook
//   3.2–7.2 s  three numbered steps arrive one by one
//   7.2–10  s  "그래서 내 돈은?" + money + take_short tip + action button
async function motionReel(post, dir, tmp) {
  const r = post.reel || { big: post.cover.big || "", hook: post.cover.title, beats: (post.items[0] || {}).points || [], money: (post.items.at(-1) || {}).why || "" };
  const FPS = 30;
  // Narration (scripts/make_voice.py → voice_0..4.mp3): scenes follow the clips.
  const vf = [0, 1, 2, 3, 4].map((i) => path.join(dir, `voice_${i}.mp3`));
  const hasVoice = vf.every((f) => fs.existsSync(f));
  // 1/1: optional spoken share ask (voice_5) right after the money line; the share button pulses with it.
  const vCta = path.join(dir, "voice_5.mp3");
  if (hasVoice && fs.existsSync(vCta)) vf.push(vCta);
  let ctaAt = -1;
  const dur = (f) => parseFloat(require("child_process").execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
  let a1 = 1.6, a2 = 6.1, T = 10, bt = [1.8, 2.9, 4.0], vAt = [];
  let vDur = [0, 0, 0, 0, 0];
  if (hasVoice) {
    const d = vf.map(dur), g = 0.25; // 12/30: back to the 12/28-morning pacing (15 s reels coincided with reach collapse)
    vDur = d;
    vAt[0] = 0.0; // 12/31: voice from the very first frame (avg watch ~1.1 s)
    a1 = Math.max(1.6, vAt[0] + d[0] + 0.15);
    let t = a1 + 0.35;
    for (let k = 0; k < 3; k++) { vAt[k + 1] = t; bt[k] = t - 0.1; t += d[k + 1] + g; }
    a2 = t + 0.45; // hold the full 3-line list a moment before scene 3 (12/29)
    vAt[4] = a2 + 0.3;
    T = Math.max(10, Math.ceil((vAt[4] + d[4] + 1.6) * 10) / 10);
    if (d.length > 5) { vAt[5] = vAt[4] + d[4] + 0.2; ctaAt = vAt[5]; T = Math.max(T, Math.ceil((vAt[5] + d[5] + 1.0) * 10) / 10); }
  }
  // Mascot "하루" (scripts/mascot.py): pops in, then bobs. reel.mascot: false turns it off.
  const mas = (pose, pos, t0) => r.mascot === false ? "" : `<div class="mas a" style="${pos};animation:mpop .45s ${t0.toFixed(2)}s both"><img class="a" src="${fileUrl(path.join(MASCOT, pose + ".svg"))}" style="animation:bob 1.6s ${(t0 + 0.45).toFixed(2)}s infinite ease-in-out"></div>`;
  const bgt = pickBg(post, dir);
  console.log(`reel bg: ${bgt.pattern} / ${bgt.palette} / x${bgt.scale}`);
  const it = post.items || [];
  const pf = photoFile(dir, post.cover.photo, post.cover.bg);
  const vis = [[0, 0, a1, a1 + 0.25], [a1, a1 + 0.25, a2, a2 + 0.25], [a2, a2 + 0.25, T, T]].map(([a, b, c, d], i) =>
    `@keyframes vis${i + 1}{0%{opacity:${a ? 0 : 1}}${a ? `${(a / T) * 100}%{opacity:0}${(b / T) * 100}%{opacity:1}` : ""}${c < T ? `${(c / T) * 100}%{opacity:1}${(d / T) * 100}%{opacity:0}` : ""}100%{opacity:${c < T ? 0 : 1}}}`).join("\n");
  const cta = post.share_to ? `${esc(post.share_to)} 단톡방에 공유하기` : it.some((x) => x.table) ? `저장하고 내 경우 찾기` : `팔로우하고 매일 10초 요약`;
  const head = `<div class="hd" style="top:120px"><div class="logo"><i></i>하루카드<small>${esc(r.series || (hasVoice ? "생활 상식" : "10초 요약"))}</small></div><div class="pg">${HANDLE}</div></div>`;
  const body = `<style>
    .stage{position:relative;width:${W}px;height:${SH}px;overflow:hidden;background:#fff}
    .sc{position:absolute;inset:0;opacity:0}
    .prog{position:absolute;left:0;top:0;height:10px;width:100%;background:${C.blue};transform-origin:left;z-index:10}
    .s1 .pw{position:absolute;left:0;right:0;top:0;height:1080px;overflow:hidden}
    .s1 .pw:after{content:"";position:absolute;left:0;right:0;top:0;height:300px;background:linear-gradient(rgba(0,0,0,.45),transparent)}
    .s1 .pw .ph{position:absolute;inset:0;background-size:cover;background-position:center}
    .s1 .bc{position:absolute;left:96px;right:96px;top:${pf ? 960 : 560}px;background:${pf ? C.blue : C.grey};border-radius:44px;padding:36px 52px;${pf ? "box-shadow:0 24px 50px rgba(47,107,255,.35)" : ""}}
    .s1 .bc .big{font-size:200px;${pf ? "color:#fff" : ""}}
    .s1 .q{position:absolute;left:96px;right:96px;top:${pf ? 210 : 250}px;display:flex}
    .s1 .q > span{background:#fff;color:${C.ink};border-radius:36px 36px 36px 8px;padding:26px 40px;font-size:76px;line-height:1.22;font-weight:900;letter-spacing:-.045em;box-shadow:0 18px 50px rgba(0,0,0,.25)}
    .s1 .q b{color:${C.red}}
    .s1 .hook{position:absolute;left:96px;right:96px;top:${pf ? 1270 : 960}px;font-size:84px;line-height:1.22;font-weight:800;letter-spacing:-.045em}
    .s2 .k,.s3 .k{position:absolute;left:96px;top:300px;font-size:44px}
    .s2 .list{position:absolute;left:96px;right:96px;top:420px}
    .s2 .step{padding:78px 0;opacity:0}
    .s2 .step .n{width:100px;height:100px;font-size:50px}
    .s2 .step .t{font-size:80px;line-height:1.25;padding-top:4px;letter-spacing:-.04em}
    .s3 .money{position:absolute;left:96px;right:96px;top:380px;font-size:100px;line-height:1.22;font-weight:800;letter-spacing:-.045em}
    .s3 .tip{position:absolute;left:96px;right:96px;top:900px;margin:0;font-size:52px;padding:44px 48px;border-radius:40px}
    .wh .logo,.wh .pg,.wh .logo small{color:#fff}.wh .logo i{background:#fff}.wh .logo i:after{background:${C.blue}}
    .s3 .btn{position:absolute;left:96px;right:96px;bottom:260px;height:140px;font-size:46px;border-radius:36px}
    .a{animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
    @keyframes zoom{from{transform:scale(1)}to{transform:scale(1.12)}}
    @keyframes pop{0%{opacity:0;transform:translateY(40px) scale(1.12)}60%{opacity:1;transform:scale(.98)}100%{opacity:1;transform:none}}
    @keyframes slam{0%{opacity:0;transform:scale(1.3)}25%{opacity:1}65%{transform:scale(.95)}100%{opacity:1;transform:none}}
    @keyframes zin{from{transform:scale(1.35)}to{transform:scale(1.05)}}
    @keyframes throb{0%,100%{transform:none}50%{transform:scale(1.06)}}
    @keyframes settle{0%{transform:scale(1.08)}100%{transform:none}}
    @keyframes nudge{0%{transform:translateY(-14px) rotate(-1deg)}60%{transform:translateY(4px)}100%{transform:none}}
    @keyframes up{0%{opacity:0;transform:translateY(50px)}100%{opacity:1;transform:none}}
    @keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @keyframes bgdrift{from{transform:translate(0,0)}to{transform:translate(-120px,-160px)}}
    @keyframes kw{0%{opacity:0;transform:translateY(18px) scale(1.25)}60%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:none}}
    @keyframes ctapulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08);box-shadow:0 0 0 18px rgba(47,107,255,.25)}}
    @keyframes mpop{0%{opacity:0;transform:translateY(80px) scale(.6) rotate(-8deg)}60%{opacity:1;transform:translateY(-10px) scale(1.05)}100%{opacity:1;transform:none}}
    @keyframes bob{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-14px) rotate(2deg)}}
    .kw{display:inline-block}
    .mas{position:absolute;z-index:5;filter:drop-shadow(0 18px 24px rgba(20,23,31,.18))}
    .mas img{display:block;width:100%}
    ${vis}
  </style><div class="stage">
    ${bgLayer(bgt).replace("VAR_T", T + "s")}
    <div class="prog a" style="animation:bar ${T}s linear both"></div>
    <div class="sc s1 a" style="animation:vis1 ${T}s linear both">
      ${pf ? `<div class="pw"><div class="ph a" style="background-image:url(${fileUrl(path.join(dir, pf))});animation:zin 1.6s cubic-bezier(.2,.7,.3,1) both"></div></div>` : ""}${pf ? head.replace('class="hd"', 'class="hd wh"') : head}
      ${r.question ? `<div class="q a" style="animation:settle .3s 0s both"><span>${rich(r.question).replace(/class="hl"/g, "")}</span></div>` : ""}
      <div class="bc a" style="animation:settle .3s 0s both"><div class="big a" style="animation:throb .5s 1s 1 both">${esc(r.big)}</div></div>
      <div class="hook a" style="animation:up .3s .25s both">${rich(r.hook)}</div>
      ${mas(post.cover && post.cover.tone === "warn" ? "warn" : "surprise", "right:24px;top:" + (pf ? 600 : 1500) + "px;width:300px", 0.25)}</div>
    <div class="sc s2 a" style="animation:vis2 ${T}s linear both">${head}
      <div class="k a" style="animation:up .3s ${(a1 + 0.05).toFixed(2)}s both">핵심만 세 줄</div>
      <div class="list">${(r.beats || []).slice(0, 3).map((b, k) => `<div class="step a" style="animation:up .3s ${bt[k].toFixed(2)}s both"><div class="n">${k + 1}</div><div class="t">${kinetic(rich(b), bt[k] + 0.12, hasVoice ? Math.min(vDur[k + 1] * 0.5, 1.4) : 0.6)}</div></div>`).join("")}</div>
      ${mas("normal", "right:40px;top:1380px;width:400px", a1 + 0.15)}</div>
    <div class="sc s3 a" style="animation:vis3 ${T}s linear both">${head}
      <div class="k a" style="animation:up .3s ${(a2 + 0.05).toFixed(2)}s both">${esc(r.money_label || "그래서 내 돈은?")}</div>
      <div class="money a" style="animation:up .3s ${(a2 + 0.2).toFixed(2)}s both">${kinetic(rich(r.money), a2 + 0.3, hasVoice ? Math.min(vDur[4] * 0.6, 1.8) : 0.8)}</div>
      ${post.take_short ? `<div class="tip a" style="animation:up .4s ${(a2 + 0.8).toFixed(2)}s both">${esc(plain(post.take_short))}</div>` : ""}
      <div class="btn p a" style="animation:up .4s ${(a2 + 1.3).toFixed(2)}s both${ctaAt > 0 ? `, ctapulse .5s ${ctaAt.toFixed(2)}s 2 ease-in-out` : ""}">${cta}</div>
      ${mas("thumbs", "right:40px;top:1110px;width:300px", a2 + 0.9)}</div>
  </div>`;
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: SH }, deviceScaleFactor: 1 });
  await show(page, doc(body, SH), tmp);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".s1 .big")) {
      let f = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 2 && f > 100) { f -= 8; el.style.fontSize = f + "px"; }
    }
    const shrink = (sel, limit, min) => {
      for (const el of document.querySelectorAll(sel)) {
        let f = parseFloat(getComputedStyle(el).fontSize);
        while (el.getBoundingClientRect().bottom > limit && f > min) { f -= 3; el.style.fontSize = f + "px"; }
      }
    };
    shrink(".s1 .hook", 1760, 48);
    const list = document.querySelector(".s2 .list");
    // 1/2: bigger beats (80px) — each beat line shrinks until it fits on one line (min 56px)
    document.querySelectorAll(".s2 .step .t").forEach((el) => {
      let g = parseFloat(getComputedStyle(el).fontSize);
      while (el.getBoundingClientRect().height > g * 1.25 * 1.4 && g > 56) { g -= 2; el.style.fontSize = g + "px"; }
    });
    let f = 80;
    while (list && list.getBoundingClientRect().bottom > 1340 && f > 40) { f -= 3; list.querySelectorAll(".t").forEach((l) => (l.style.fontSize = f + "px")); }
    shrink(".s3 .money", 860, 56);
    shrink(".s3 .tip", 1400, 34);
    document.getAnimations().forEach((a) => a.pause());
  });
  const frameDir = path.join(dir, ".reel");
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });
  for (let f = 0; f < FPS * T; f++) {
    await page.evaluate((ms) => document.getAnimations().forEach((a) => (a.currentTime = ms)), (f * 1000) / FPS);
    await page.screenshot({ path: path.join(frameDir, `f${String(f).padStart(4, "0")}.jpg`), type: "jpeg", quality: 88 });
    if (f === 36) fs.copyFileSync(path.join(frameDir, "f0036.jpg"), path.join(dir, "reel_cover.jpg"));
  }
  await browser.close();
  const args = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frameDir, "f%04d.jpg")];
  const music = pickMusic(post, dir);
  if (music) { args.push("-stream_loop", "-1", "-i", music); console.log(`reel music: ${path.basename(music)}`); }
  else args.push("-f", "lavfi", "-t", String(T), "-i", "anullsrc=r=44100:cl=stereo");
  let fc = `[1:a]atrim=0:${T},afade=t=out:st=${T - 1.5}:d=1.5,volume=${hasVoice ? 0.22 : 0.85}[m]`;
  if (hasVoice) {
    vf.forEach((f) => args.push("-i", f));
    vf.forEach((_, i) => { fc += `;[${i + 2}:a]aresample=44100,aformat=channel_layouts=stereo,silenceremove=start_periods=1:start_threshold=-45dB,adelay=${Math.round(vAt[i] * 1000)}|${Math.round(vAt[i] * 1000)},volume=1.6[v${i}]`; });
    fc += `;[m]${vf.map((_, i) => `[v${i}]`).join("")}amix=inputs=${vf.length + 1}:duration=first:normalize=0,alimiter=limit=0.95[a]`;
    console.log(`reel voice: ${vf.length} clips, ${T}s`);
  } else fc = fc.replace("[m]", "[a]");
  args.push("-filter_complex", fc,
    "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(FPS), "-preset", "medium", "-crf", "20",
    "-c:a", "aac", "-b:a", "128k", "-t", String(T), "-movflags", "+faststart", path.join(dir, "reel.mp4"));
  require("child_process").execFileSync("ffmpeg", args, { stdio: "inherit" });
  fs.rmSync(frameDir, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
