#!/usr/bin/env node
// Render a post folder (posts/<id>/post.json) into Instagram assets — design v2 ("editorial").
// usage: node scripts/render.cjs posts/<id>
//
// Output: cardNN.jpg (1080x1350 carousel), story.jpg (1080x1920), reel.mp4 (10 s, 9:16),
// reel_cover.jpg, slides.json.  The v1 renderer is kept in scripts/render_v1.cjs.
//
// Design rules (v2): magazine-like editorial layouts instead of one repeated template —
//  * a palette per post (paper / ink / accent), picked from PALETTES by post.palette or by hash
//  * serif display headlines (Noto Serif KR), poster numbers (Black Han Sans), body Pretendard
//  * each card picks a layout: list · statement · stat · table (item.layout or automatic)
//  * the cover picks a style: poster · frame · split (post.cover.style or automatic)
//  * photos are framed and toned to the palette, never a dark full-bleed wallpaper
//  * marker highlights for **text**, hand-drawn circle/arrow, paper grain
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const NM = path.join(ROOT, "node_modules");
const W = 1080, H = 1350, SH = 1920;
const HANDLE = "@news___pick";
const TAKE_LABEL = "한 줄 정리";

const PALETTES = {
  // light
  tomato: { paper: "#F2EDE3", ink: "#1C1A17", accent: "#E0482C", soft: "#F6C9B8", line: "rgba(28,26,23,.18)" },
  forest: { paper: "#E9EDE2", ink: "#16241B", accent: "#2E6A3E", soft: "#C9E0B5", line: "rgba(22,36,27,.18)" },
  navy: { paper: "#EDF0F4", ink: "#131A2C", accent: "#2747D0", soft: "#C9D4FA", line: "rgba(19,26,44,.18)" },
  butter: { paper: "#F5EAC6", ink: "#1D1A10", accent: "#C8401C", soft: "#FFD95C", line: "rgba(29,26,16,.2)" },
  lilac: { paper: "#EFEAF4", ink: "#211A2A", accent: "#7038A8", soft: "#DCC8F2", line: "rgba(33,26,42,.18)" },
  // dark
  night: { paper: "#151413", ink: "#F1ECE2", accent: "#FF5C3B", soft: "rgba(255,92,59,.32)", line: "rgba(241,236,226,.18)", dark: true },
  lime: { paper: "#0F1519", ink: "#E8EFE9", accent: "#C4F04C", soft: "rgba(196,240,76,.28)", line: "rgba(232,239,233,.16)", dark: true },
  wine: { paper: "#26100E", ink: "#F5E8E1", accent: "#FF9C7C", soft: "rgba(255,156,124,.3)", line: "rgba(245,232,225,.18)", dark: true },
};
const LIGHT = ["tomato", "forest", "navy", "butter", "lilac"], DARK = ["night", "lime", "wine"];

const hash = (s) => [...String(s || "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// **bold** → marker highlight, \n → line break
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>').replace(/\n/g, "<br>");
const fileUrl = (p) => "file://" + p.split(path.sep).map(encodeURIComponent).join("/");

function palette(post) {
  if (post.palette && PALETTES[post.palette]) return { name: post.palette, ...PALETTES[post.palette] };
  const pool = post.mood === "dark" ? DARK : LIGHT;
  const name = pool[hash(post.issue || post.cover?.title) % pool.length];
  return { name, ...PALETTES[name] };
}

function fontCss() {
  const pre = path.join(NM, "pretendard/dist/web/static/woff2");
  const faces = ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700", "ExtraBold:800", "Black:900"].map((x) => {
    const [n, w] = x.split(":");
    return `@font-face{font-family:P;font-weight:${w};src:url(${fileUrl(path.join(pre, `Pretendard-${n}.woff2`))}) format("woff2")}`;
  });
  const links = ["noto-serif-kr/700.css", "noto-serif-kr/900.css", "black-han-sans/400.css", "gowun-batang/700.css"]
    .map((c) => `<link rel="stylesheet" href="${fileUrl(path.join(NM, "@fontsource", c))}">`);
  return { faces: faces.join("\n"), links: links.join("") };
}

const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

// hand-drawn marks (accent colour via currentColor)
const SCRIBBLE = `<svg class="scrib" viewBox="0 0 400 160" preserveAspectRatio="none"><path d="M30 92 C 40 30, 330 12, 372 62 C 405 104, 300 150, 170 146 C 70 143, 12 118, 24 80 C 32 52, 110 30, 210 26" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></svg>`;
const ARROW = `<svg class="arrow" viewBox="0 0 120 60"><path d="M6 40 C 30 12, 70 8, 104 30 M90 14 L106 31 L84 42" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function css(p) {
  const k = (n) => `calc(var(--k,1)*${n}px)`;
  return `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:P,sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:break-word;background:${p.paper};color:${p.ink}}
.slide{width:${W}px;height:${H}px;position:relative;overflow:hidden;background:${p.paper};color:${p.ink}}
.slide:after{content:"";position:absolute;inset:0;background:${GRAIN};opacity:${p.dark ? 0.1 : 0.16};mix-blend-mode:${p.dark ? "screen" : "multiply"};pointer-events:none;z-index:9}
.serif{font-family:"Noto Serif KR",serif;font-weight:900;letter-spacing:-.04em}
.poster{font-family:"Black Han Sans",P,sans-serif;font-weight:400;letter-spacing:-.02em}
.hand{font-family:"Gowun Batang",serif;font-weight:700}
.hl{font-weight:inherit;background:linear-gradient(transparent 58%,${p.soft} 58%,${p.soft} 92%,transparent 92%);padding:0 .06em}
${p.dark ? `.hl{color:${p.accent};background:none}` : ""}
.acc{color:${p.accent}}
/* masthead + footer */
.mast{position:absolute;left:84px;right:84px;top:64px;display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:18px;border-bottom:2px solid ${p.ink};z-index:3}
.mast .logo{font-family:"Gowun Batang",serif;font-weight:700;font-size:34px;letter-spacing:-.02em}
.mast .logo i{font-style:normal;font-family:P;font-weight:600;font-size:20px;letter-spacing:.12em;margin-left:14px;opacity:.6}
.mast .date{font-size:22px;font-weight:600;letter-spacing:.14em;opacity:.7}
.foot{position:absolute;left:84px;right:84px;bottom:58px;display:flex;justify-content:space-between;align-items:center;font-size:22px;font-weight:500;opacity:.62;z-index:3}
.foot .pg{font-family:"Noto Serif KR",serif;font-weight:700;font-size:24px;opacity:1}
.main{position:absolute;left:84px;right:84px;top:170px;bottom:130px;display:flex;flex-direction:column}
.label{display:flex;align-items:center;gap:18px;font-size:${k(26)};font-weight:700;letter-spacing:.06em;color:${p.accent}}
.label:before{content:"";width:46px;height:3px;background:${p.accent}}
/* photos: framed + toned */
.ph{position:relative;overflow:hidden;background:${p.accent}}
.ph .img{position:absolute;inset:0;background-size:cover;background-position:center;filter:grayscale(1) contrast(1.08) brightness(${p.dark ? 0.85 : 1.05})}
.ph .tone{position:absolute;inset:0;background:${p.accent};mix-blend-mode:${p.dark ? "multiply" : "screen"};opacity:${p.dark ? 0.55 : 0.5}}
.ph .tone2{position:absolute;inset:0;background:${p.ink};mix-blend-mode:${p.dark ? "normal" : "multiply"};opacity:${p.dark ? 0.25 : 0.12}}
.credit{font-size:17px;font-weight:500;opacity:.55;margin-top:10px;letter-spacing:.02em}
/* cover: poster */
.c-poster .kick{margin-top:40px}
.c-poster .stamp{top:660px}
.c-poster .mega{margin-top:${k(30)};font-size:${k(330)};line-height:.9;color:${p.accent};white-space:nowrap;margin-left:-8px}
.c-poster h1{margin-top:auto;padding-top:${k(30)};border-top:2px solid ${p.ink};font-size:${k(92)};line-height:1.14}
.c-poster .sub{margin-top:${k(30)};margin-bottom:${k(40)};font-size:${k(34)};line-height:1.5;font-weight:500;opacity:.78;max-width:760px}
/* cover: frame */
.c-frame .ph{height:${k(560)};flex:none;margin-top:6px}
.c-frame .kick{margin-top:${k(42)}}
.c-frame h1{margin-top:${k(22)};font-size:${k(86)};line-height:1.15}
.c-frame .sub{margin-top:${k(24)};font-size:${k(32)};line-height:1.5;font-weight:500;opacity:.78}
/* cover: split */
.c-split .top{position:absolute;left:0;right:0;top:0;height:${H * 0.6}px;background:${p.accent};color:${p.dark ? p.paper : "#fff"}}
.c-split .top .mast{border-color:currentColor}
.c-split .top .inner{position:absolute;left:84px;right:84px;bottom:56px}
.c-split .top .label{color:inherit}.c-split .top .label:before{background:currentColor}
.c-split h1{margin-top:26px;font-size:${k(96)};line-height:1.12}
.c-split .top .hl{background:none;color:inherit;text-decoration:underline;text-decoration-thickness:6px;text-underline-offset:10px}
.c-split .bot{position:absolute;left:0;right:0;top:${H * 0.6}px;bottom:0;display:flex}
.c-split .bot .ph{width:52%;height:100%}
.c-split .bot .txt{flex:1;padding:50px 84px 130px 48px;font-size:${k(32)};line-height:1.5;font-weight:600}
.stamp{position:absolute;right:84px;top:200px;z-index:5;transform:rotate(-7deg);border:4px solid ${p.accent};color:${p.accent};padding:14px 24px;font-size:28px;font-weight:800;letter-spacing:.04em;border-radius:8px;background:${p.paper}}
.stamp small{display:block;font-size:18px;font-weight:600;letter-spacing:.2em;opacity:.8}
/* content: shared */
h2{font-size:${k(74)};line-height:1.18;margin-top:${k(26)}}
.note{margin-top:auto;display:flex;gap:18px;align-items:flex-start;font-size:${k(36)};line-height:1.45;color:${p.ink}}
.note .arrow{flex:none;width:84px;height:42px;color:${p.accent};margin-top:8px}
.note .nl{display:block;font-family:P;font-size:${k(21)};font-weight:700;letter-spacing:.12em;color:${p.accent};margin-bottom:6px}
/* layout: list */
.l-list ol{margin-top:${k(54)};list-style:none;border-top:2px solid ${p.ink}}
.l-list li{display:flex;gap:30px;align-items:baseline;padding:${k(36)} 0;border-bottom:1.5px solid ${p.line};font-size:${k(42)};line-height:1.45;font-weight:500}
.l-list li .n{flex:none;font-family:"Noto Serif KR",serif;font-weight:900;font-size:${k(46)};color:${p.accent};width:62px}
/* layout: statement */
.l-statement h2{font-size:${k(100)};line-height:1.13;margin-top:${k(50)}}
.l-statement .body{margin-top:${k(50)};padding-top:${k(34)};border-top:2px solid ${p.ink};columns:1;font-size:${k(34)};line-height:1.62;font-weight:500;opacity:.88}
.l-statement .body p+p{margin-top:${k(14)}}
/* layout: stat */
.l-stat .big{position:relative;align-self:flex-start;margin-top:${k(50)};padding:10px 34px}
.l-stat .big .v{font-size:${k(220)};line-height:1;color:${p.accent};white-space:nowrap}
.l-stat .big .u{font-size:${k(64)};margin-left:10px}
.l-stat .big .scrib{position:absolute;left:-30px;right:-40px;top:-26px;bottom:-30px;width:calc(100% + 70px);height:calc(100% + 56px);color:${p.ink};opacity:.85}
.l-stat .cap{margin-top:${k(18)};font-size:${k(32)};font-weight:700}
.l-stat ul{margin-top:${k(44)};list-style:none}
.l-stat ul li{font-size:${k(38)};line-height:1.5;padding:${k(14)} 0 ${k(14)} 34px;position:relative;font-weight:500}
.l-stat ul li:before{content:"";position:absolute;left:0;top:${k(34)};width:16px;height:3px;background:${p.accent}}
/* layout: table */
.l-table table{margin-top:${k(46)};width:100%;border-collapse:collapse;font-size:var(--tf,38px)}
.l-table th{text-align:left;font-size:22px;font-weight:700;letter-spacing:.12em;padding:0 10px 16px;border-bottom:3px solid ${p.ink};opacity:.85}
.l-table td{padding:var(--tp,26px) 10px;border-bottom:1.5px solid ${p.line};font-weight:600;vertical-align:middle}
.l-table td:first-child{font-weight:800}
.l-table td:not(:first-child),.l-table th:not(:first-child){text-align:right}
.l-table tr.on td{background:${p.dark ? "rgba(255,255,255,.05)" : p.soft + "66"}}
.l-table td b{color:${p.accent};font-weight:900;background:none}
.l-table .tnote{margin-top:22px;font-size:24px;line-height:1.45;opacity:.6}
/* small inset photo on a content card */
.inset{position:absolute;right:84px;top:170px;width:250px;height:250px;z-index:2}
.inset .ph{width:100%;height:100%}
.has-inset h2{margin-right:290px}
/* outro */
.o .label{margin-top:${k(60)}}
.o .take{margin-top:${k(36)};font-size:${k(62)};line-height:1.36}
.o .rule{margin-top:${k(60)};border-top:2px solid ${p.ink}}
.o .cta{margin-top:${k(36)};font-size:${k(34)};line-height:1.55;font-weight:600}
.o .cta b{color:${p.accent}}
.o .sig{margin-top:${k(26)};font-size:${k(26)};font-weight:600;opacity:.6;letter-spacing:.04em}
`;
}

function mast(post) {
  return `<div class="mast"><span class="logo">하루카드<i>내 돈 뉴스</i></span><span class="date">${esc(post.date_label)}</span></div>`;
}
function photo(dir, file, cls = "") {
  if (!file) return "";
  const f = path.join(dir, file);
  if (!fs.existsSync(f)) throw new Error(`missing photo ${file}`);
  return `<div class="ph ${cls}"><div class="img" style="background-image:url(${fileUrl(f)})"></div><div class="tone"></div><div class="tone2"></div></div>`;
}
function stamp(post) {
  return post.share_to ? `<div class="stamp"><small>SHARE</small>${esc(post.share_to)}에게 보내 주세요</div>` : "";
}

function coverStyle(post) {
  const c = post.cover;
  const hasPhoto = !!((c.photo || c.bg) && (c.photo || c.bg).endsWith(".jpg"));
  if (c.style) return hasPhoto || c.style === "poster" ? c.style : "poster";
  const opts = hasPhoto ? ["frame", "split", "poster"] : ["poster"];
  return opts[hash(post.issue) % opts.length];
}

function cover(post, dir, total) {
  const c = { ...post.cover, bg: post.cover.photo || post.cover.bg, bg_credit: post.cover.photo ? post.cover.photo_credit : post.cover.bg_credit };
  const st = coverStyle(post);
  const big = c.big || (post.reel && post.reel.big);
  const foot = `<div class="foot"><span>${post.share_to ? "" : "넘겨서 읽기 →"}</span><span class="pg">01 / ${String(total).padStart(2, "0")}</span></div>`;
  if (st === "split") {
    return `<div class="slide c-split"><div class="top">${mast(post)}<div class="inner">
      <div class="label">${esc(c.kicker)}</div><h1 class="serif fit">${rich(c.title)}</h1></div></div>
      <div class="bot">${photo(dir, c.bg)}<div class="txt fit">${rich(c.sub || "")}</div></div>${stamp(post)}${foot}</div>`;
  }
  if (st === "frame") {
    return `<div class="slide c-frame">${mast(post)}<div class="main">
      ${photo(dir, c.bg)}<div class="credit">${esc(c.bg_credit || "")}</div>
      <div class="label kick">${esc(c.kicker)}</div><h1 class="serif fit">${rich(c.title)}</h1>
      ${c.sub ? `<div class="sub fit">${rich(c.sub)}</div>` : ""}</div>${stamp(post)}${foot}</div>`;
  }
  return `<div class="slide c-poster">${mast(post)}<div class="main">
    <div class="label kick">${esc(c.kicker)}</div>
    ${big ? `<div class="mega poster">${esc(big)}</div>` : ""}
    <h1 class="serif fit">${rich(c.title)}</h1>
    ${c.sub ? `<div class="sub fit">${rich(c.sub)}</div>` : ""}</div>${stamp(post)}${foot}</div>`;
}

function itemLayout(post, it, i) {
  if (it.table) return "table";
  if (it.stat) return "stat";
  if (it.layout) return it.layout;
  return ["list", "statement"][(hash(post.issue) + i) % 2];
}

function note(it) {
  return it.why ? `<div class="note">${ARROW}<div class="hand"><span class="nl">${esc(it.why_label || "포인트")}</span>${rich(it.why)}</div></div>` : "";
}

function content(post, it0, i, total, dir) {
  const it = it0.photo ? { ...it0, bg: it0.photo, bg_credit: it0.photo_credit } : it0;
  const lay = itemLayout(post, it, i);
  const pg = String(i + 2).padStart(2, "0") + " / " + String(total).padStart(2, "0");
  const foot = `<div class="foot"><span>출처 · ${esc(it.source || "")}${it.bg_credit && it.inset !== false && it.bg ? ` &nbsp;/&nbsp; ${esc(it.bg_credit)}` : ""}</span><span class="pg">${pg}</span></div>`;
  const inset = it.bg && it.bg.endsWith(".jpg") && lay !== "table" && lay !== "stat" ? `<div class="inset">${photo(dir, it.bg)}</div>` : "";
  let body = "";
  if (lay === "table") {
    const t = it.table, n = t.rows.length;
    const vars = n <= 4 ? "--tf:42px;--tp:34px" : n <= 6 ? "--tf:36px;--tp:24px" : "--tf:31px;--tp:16px";
    body = `<h2 class="serif fit">${rich(it.headline)}</h2>
      <table style="${vars}"><thead><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${t.rows.map((r, k) => `<tr class="${(t.highlight || []).includes(k) ? "on" : ""}">${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
      ${t.note ? `<div class="tnote">${rich(t.note)}</div>` : ""}${note(it)}`;
  } else if (lay === "stat") {
    const s = it.stat;
    body = `<h2 class="serif fit" style="font-size:calc(var(--k,1)*60px)">${rich(it.headline)}</h2>
      <div class="big">${SCRIBBLE}<span class="v poster">${esc(s.value)}</span>${s.unit ? `<span class="u poster">${esc(s.unit)}</span>` : ""}</div>
      ${s.label ? `<div class="cap fit">${rich(s.label)}</div>` : ""}
      <ul>${(it.points || []).map((x) => `<li class="fit">${rich(x)}</li>`).join("")}</ul>${note(it)}`;
  } else if (lay === "statement") {
    body = `<h2 class="serif fit">${rich(it.headline)}</h2>
      <div class="body">${(it.points || []).map((x) => `<p>${rich(x)}</p>`).join("")}</div>${note(it)}`;
  } else {
    body = `<h2 class="serif fit">${rich(it.headline)}</h2>
      <ol>${(it.points || []).map((x, k) => `<li><span class="n">${k + 1}</span><span>${rich(x)}</span></li>`).join("")}</ol>${note(it)}`;
  }
  return `<div class="slide l-${lay} ${inset ? "has-inset" : ""}">${mast(post)}${inset}<div class="main">
    <div class="label">${esc(it.tag || "")}</div>${body}</div>${foot}</div>`;
}

function outro(post, total) {
  const o = post.outro || {};
  const cta = post.share_to
    ? `<b>${esc(post.share_to)} 단톡방</b>에 이 게시물을 보내 주세요.<br>필요할 때 꺼내 보게 저장도 해 두시고요.`
    : post.items.some((x) => x.table)
      ? `<b>저장</b>해 두면 필요할 때 내 경우를 바로 찾을 수 있어요.`
      : `${rich(o.sub || "매일 아침·저녁, 내 지갑에 닿는 뉴스만 골라 정리해요.")}`;
  return `<div class="slide o">${mast(post)}<div class="main">
    <div class="label">${TAKE_LABEL}</div>
    <div class="take serif fit">${rich(post.take || o.title || "")}</div>
    <div class="rule"></div>
    <div class="cta fit">${cta}</div>
    <div class="sig">팔로우 ${HANDLE} · 매일 아침 7시 · 저녁 9시</div></div>
    <div class="foot"><span></span><span class="pg">${String(total).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span></div></div>`;
}

// open HTML from a temp file so file:// fonts and photos load
async function show(page, html, tmp) {
  fs.writeFileSync(tmp, html);
  await page.goto(fileUrl(tmp), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
}

// shrink --k until .main / .inner / .txt content fits; also fit giant one-line numbers to the width
async function fit(page) {
  await page.evaluate(() => {
    const s = document.querySelector(".slide") || document.body;
    for (const el of s.querySelectorAll(".mega,.big")) {
      const box = el.closest(".main") || s;
      const t = el.classList.contains("big") ? el.querySelector(".v") : el;
      let f = parseFloat(getComputedStyle(t).fontSize);
      const width = () => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
      while (width() > box.getBoundingClientRect().right - 10 && f > 90) { f -= 6; t.style.fontSize = f + "px"; }
    }
    const boxes = [...s.querySelectorAll(".main,.top .inner,.bot .txt")];
    const over = () => boxes.some((b) => (!b.classList.contains("inner") && b.scrollHeight > b.clientHeight + 1) || [...b.children].some((c) => c.getBoundingClientRect().bottom > b.getBoundingClientRect().bottom + 1))
      || (s.querySelector(".top .inner") && s.querySelector(".top .inner").getBoundingClientRect().top < 170);
    let k = 1;
    while (over() && k > 0.62) { k -= 0.03; s.style.setProperty("--k", k); }
  });
}

function pickMusic(post) {
  const MUSIC_DIR = path.join(ROOT, "assets/music");
  const pool = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")) : [];
  const moodKey = post.mood === "light" ? "light" : post.mood === "dark" ? "dark" : "neutral";
  let music = post.music ? `${post.music}.mp3` : null;
  if (!music) {
    const cands = pool.filter((f) => f.startsWith(moodKey)).sort();
    music = cands.length ? cands[hash(post.issue) % cands.length] : null;
  }
  return music && fs.existsSync(path.join(MUSIC_DIR, music)) ? path.join(MUSIC_DIR, music) : null;
}

function doc(p, fonts, body, h = H) {
  return `<!doctype html><html><head><meta charset="utf-8">${fonts.links}<style>${fonts.faces}${css(p)}
    body{width:${W}px;height:${h}px;overflow:hidden}</style></head><body>${body}</body></html>`;
}

async function main() {
  const dir = path.resolve(process.argv[2] || "");
  const post = JSON.parse(fs.readFileSync(path.join(dir, "post.json"), "utf8"));
  const p = palette(post);
  const fonts = fontCss();
  const total = post.items.length + 2;
  const slides = [cover(post, dir, total), ...post.items.map((it, i) => content(post, it, i, total, dir)), outro(post, total)];
  if (slides.length > 10) throw new Error("Instagram carousels allow at most 10 slides");
  const tmp = path.join(os.tmpdir(), `haru-${process.pid}.html`);

  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const files = [];
  for (let i = 0; i < slides.length; i++) {
    await show(page, doc(p, fonts, slides[i]), tmp);
    await fit(page);
    const name = `card${String(i + 1).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 92 });
    files.push(name);
  }

  // story: the cover as a printed card on paper, slightly tilted, with a short note
  await page.setViewportSize({ width: W, height: SH });
  await show(page, doc(p, fonts, `<div style="position:relative;width:${W}px;height:${SH}px;background:${p.paper};overflow:hidden">
    <div style="position:absolute;inset:0;background:${GRAIN};opacity:${p.dark ? 0.1 : 0.16};mix-blend-mode:${p.dark ? "screen" : "multiply"}"></div>
    <div style="position:absolute;left:84px;right:84px;top:150px;display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${p.ink};padding-bottom:18px">
      <span class="hand" style="font-size:44px">하루카드</span><span style="font-size:24px;font-weight:600;letter-spacing:.14em;opacity:.7">${esc(post.date_label)}</span></div>
    <div class="serif" style="position:absolute;left:84px;top:270px;font-size:64px;line-height:1.2">${post.format === "reel" ? "새 10초 요약이<br>올라왔어요" : "새 카드뉴스가<br>올라왔어요"}</div>
    <div style="position:absolute;left:130px;top:520px;width:820px;height:1025px;transform:rotate(-2.5deg);box-shadow:0 30px 80px rgba(0,0,0,${p.dark ? 0.6 : 0.22});background:url(${fileUrl(path.join(dir, files[0]))}) center/cover"></div>
    <div style="position:absolute;left:84px;right:84px;bottom:120px;font-size:36px;font-weight:700;line-height:1.5">프로필에서 ${post.format === "reel" ? "영상으로" : "전체 카드로"} 보기 <span class="acc">→</span><br><span style="font-size:28px;font-weight:500;opacity:.65">${HANDLE}</span></div>
  </div>`, SH), tmp);
  await page.screenshot({ path: path.join(dir, "story.jpg"), type: "jpeg", quality: 92 });
  await browser.close();

  await motionReel(post, dir, p, fonts, tmp);
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify(files, null, 1));
  console.log(`rendered ${files.length} slides + story + reel (palette ${p.name}, cover ${coverStyle(post)}) → ${dir}`);
}

// 10-second motion reel in the same editorial style.
//   0.0–3.2 s  big number pops, framed photo slowly zooms, hook in serif
//   3.2–7.2 s  three numbered lines arrive one by one
//   7.2–10  s  "내 돈 포인트" + 한 줄 정리 + save/share/follow line
async function motionReel(post, dir, p, fonts, tmp) {
  const r = post.reel || { big: post.cover.big || "", hook: post.cover.title, beats: (post.items[0] || {}).points || [], money: (post.items.at(-1) || {}).why || "" };
  const FPS = 30, T = 10;
  const it = post.items || [];
  const photoFile = [post.cover.photo, post.cover.bg, ...it.map((x) => x.photo || x.bg)].find((f) => f && f.endsWith(".jpg") && fs.existsSync(path.join(dir, f)));
  const vis = [[0, 0, 3.0, 3.3], [3.0, 3.3, 7.0, 7.3], [7.0, 7.3, T, T]].map(([a, b, c, d], i) =>
    `@keyframes vis${i + 1}{0%{opacity:${a ? 0 : 1}}${a ? `${(a / T) * 100}%{opacity:0}${(b / T) * 100}%{opacity:1}` : ""}${c < T ? `${(c / T) * 100}%{opacity:1}${(d / T) * 100}%{opacity:0}` : ""}100%{opacity:${c < T ? 0 : 1}}}`).join("\n");
  const cta = post.share_to ? `<b>${esc(post.share_to)} 단톡방</b>에 보내 주세요` : it.some((x) => x.table) ? `<b>저장</b>해 두고 내 경우 찾아보세요` : `팔로우하면 매일 <b>10초</b>로 정리해 드려요`;
  const mastR = `<div class="rm"><span class="hand">하루카드</span><span>${esc(r.series || "10초 요약")}</span></div>`;
  const body = `<style>
    .stage{position:relative;width:${W}px;height:${SH}px;overflow:hidden;background:${p.paper};color:${p.ink}}
    .stage:after{content:"";position:absolute;inset:0;background:${GRAIN};opacity:${p.dark ? 0.1 : 0.16};mix-blend-mode:${p.dark ? "screen" : "multiply"};z-index:9}
    .sc{position:absolute;inset:0;opacity:0}
    .rm{position:absolute;left:84px;right:84px;top:130px;display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${p.ink};padding-bottom:16px;font-size:26px;font-weight:700;letter-spacing:.1em}
    .rm .hand{font-size:42px;letter-spacing:-.02em}
    .prog{position:absolute;left:0;top:0;height:10px;width:100%;background:${p.accent};transform-origin:left;z-index:10}
    .s1 .frame{position:absolute;left:84px;right:84px;top:250px;height:700px}
    .s1 .frame .ph{width:100%;height:100%}
    .s1 .big{position:absolute;left:70px;right:60px;top:880px;font-size:270px;line-height:1;color:${p.accent};white-space:nowrap}
    .s1 .hook{position:absolute;left:84px;right:84px;top:1200px;font-size:80px;line-height:1.2}
    .s2 .t{position:absolute;left:84px;top:300px;font-size:30px;font-weight:700;letter-spacing:.1em;color:${p.accent}}
    .s2 ol{position:absolute;left:84px;right:84px;top:380px;list-style:none;border-top:3px solid ${p.ink}}
    .s2 li{display:flex;gap:34px;align-items:baseline;padding:52px 0;border-bottom:2px solid ${p.line};font-size:66px;line-height:1.3;font-weight:800;letter-spacing:-.03em;opacity:0}
    .s2 li .n{flex:none;font-family:"Noto Serif KR",serif;font-weight:900;color:${p.accent};font-size:76px;width:70px}
    .s3 .t{position:absolute;left:84px;top:330px;font-size:30px;font-weight:700;letter-spacing:.1em;color:${p.accent}}
    .s3 .money{position:absolute;left:84px;right:84px;top:400px;font-size:100px;line-height:1.2}
    .s3 .take{position:absolute;left:84px;right:84px;top:980px;padding-top:40px;border-top:3px solid ${p.ink};font-size:46px;line-height:1.5}
    .s3 .take .arrow{width:90px;height:45px;color:${p.accent};vertical-align:middle;margin-right:14px}
    .s3 .cta{position:absolute;left:84px;right:84px;bottom:230px;font-size:44px;font-weight:700;line-height:1.4}
    .s3 .cta b{color:${p.accent}}
    .s3 .h{position:absolute;left:84px;bottom:170px;font-size:30px;font-weight:600;opacity:.6}
    .a{animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
    @keyframes zoom{from{transform:scale(1)}to{transform:scale(1.12)}}
    @keyframes pop{0%{opacity:0;transform:translateY(40px) scale(1.25)}60%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:none}}
    @keyframes up{0%{opacity:0;transform:translateY(50px)}100%{opacity:1;transform:none}}
    @keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    ${vis}
  </style><div class="stage">
    <div class="prog a" style="animation:bar ${T}s linear both"></div>
    <div class="sc s1 a" style="animation:vis1 ${T}s linear both">${mastR}
      ${photoFile ? `<div class="frame"><div class="ph"><div class="img a" style="background-image:url(${fileUrl(path.join(dir, photoFile))});animation:zoom 3.4s linear both"></div><div class="tone"></div><div class="tone2"></div></div></div>` : ""}
      <div class="big poster a" style="animation:pop .55s .1s both;${photoFile ? "" : "top:600px"}">${esc(r.big)}</div>
      <div class="hook serif a" style="animation:up .5s .55s both">${rich(r.hook)}</div></div>
    <div class="sc s2 a" style="animation:vis2 ${T}s linear both">${mastR}
      <div class="t a" style="animation:up .4s 3.1s both">핵심만 세 줄</div>
      <ol>${(r.beats || []).slice(0, 3).map((b, k) => `<li class="a" style="animation:up .45s ${(3.3 + k * 1.15).toFixed(2)}s both"><span class="n">${k + 1}</span><span>${rich(b)}</span></li>`).join("")}</ol></div>
    <div class="sc s3 a" style="animation:vis3 ${T}s linear both">${mastR}
      <div class="t a" style="animation:up .4s 7.1s both">내 돈 포인트</div>
      <div class="money serif a" style="animation:up .5s 7.3s both">${rich(r.money)}</div>
      ${post.take_short ? `<div class="take hand a" style="animation:up .45s 7.8s both">${ARROW}${rich(post.take_short)}</div>` : ""}
      <div class="cta a" style="animation:up .45s 8.3s both">${cta}</div>
      <div class="h a" style="animation:up .45s 8.5s both">${HANDLE}</div></div>
  </div>`;
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: SH }, deviceScaleFactor: 1 });
  await show(page, doc(p, fonts, body, SH), tmp);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".s1 .big")) {
      let f = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 2 && f > 120) { f -= 8; el.style.fontSize = f + "px"; }
    }
    const shrink = (sel, limit, min) => {
      for (const el of document.querySelectorAll(sel)) {
        let f = parseFloat(getComputedStyle(el).fontSize);
        while (el.getBoundingClientRect().bottom > limit && f > min) { f -= 3; el.style.fontSize = f + "px"; }
      }
    };
    shrink(".s1 .hook", 1700, 48);
    const ol = document.querySelector(".s2 ol");
    let f = 66;
    while (ol && ol.getBoundingClientRect().bottom > 1720 && f > 40) { f -= 3; ol.querySelectorAll("li").forEach((l) => (l.style.fontSize = f + "px")); }
    shrink(".s3 .money", 940, 56);
    shrink(".s3 .take", 1500, 32);
    document.getAnimations().forEach((a) => a.pause());
  });
  const frameDir = path.join(dir, ".reel");
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });
  for (let f = 0; f < FPS * T; f++) {
    await page.evaluate((ms) => document.getAnimations().forEach((a) => (a.currentTime = ms)), (f * 1000) / FPS);
    await page.screenshot({ path: path.join(frameDir, `f${String(f).padStart(4, "0")}.jpg`), type: "jpeg", quality: 88 });
    if (f === 75) fs.copyFileSync(path.join(frameDir, "f0075.jpg"), path.join(dir, "reel_cover.jpg"));
  }
  await browser.close();
  const args = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(frameDir, "f%04d.jpg")];
  const music = pickMusic(post);
  if (music) { args.push("-stream_loop", "-1", "-i", music); console.log(`reel music: ${path.basename(music)}`); }
  else args.push("-f", "lavfi", "-t", String(T), "-i", "anullsrc=r=44100:cl=stereo");
  args.push("-filter_complex", `[1:a]atrim=0:${T},afade=t=in:d=0.3,afade=t=out:st=${T - 1.5}:d=1.5,volume=0.85[a]`,
    "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(FPS), "-preset", "medium", "-crf", "20",
    "-c:a", "aac", "-b:a", "128k", "-t", String(T), "-movflags", "+faststart", path.join(dir, "reel.mp4"));
  require("child_process").execFileSync("ffmpeg", args, { stdio: "inherit" });
  fs.rmSync(frameDir, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
