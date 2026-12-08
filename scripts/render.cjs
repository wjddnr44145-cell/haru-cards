#!/usr/bin/env node
// Render a post folder (posts/<id>/post.json) into Instagram assets — design v3 ("playbook").
// usage: node scripts/render.cjs posts/<id>
//
// Output: cardNN.jpg (1080x1350 carousel), story.jpg (1080x1920), reel.mp4 (10 s, 9:16),
// reel_cover.jpg, slides.json.  Older renderers: scripts/render_v2.cjs (editorial), scripts/render_v1.cjs.
//
// Design rules (v3, 12/8 — from the reference carousel the user sent):
//  * one fixed brand system: near-black background + faint grid + one hot-pink accent, white bold type
//  * every card: short pink bar → pink label (like "Rule #1") → white headline → short lines
//  * one message per card, short lines instead of paragraphs, key words in pink
//  * a white "tip box" at the bottom for the takeaway (why), and a summary + action outro
//  * inline marks:  **pink bold**   __white bold__   *pink italic*   \n line break
//  * a point that starts with "!" is a big white punch line, "~" a small grey aside
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const NM = path.join(ROOT, "node_modules");
const W = 1080, H = 1350, SH = 1920;
const HANDLE = "@news___pick";
const TAKE_LABEL = "한 줄 정리";

const C = {
  bg: "#0C0C10", ink: "#FFFFFF", body: "#C9CAD3", mute: "#7C7D88", accent: "#FF2E8A",
  line: "rgba(255,255,255,.12)", grid: "rgba(255,255,255,.035)", box: "#F4F4F6", boxInk: "#16161B",
};

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const rich = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>')
  .replace(/__(.+?)__/g, '<b class="st">$1</b>')
  .replace(/\*(.+?)\*/g, '<i class="it">$1</i>')
  .replace(/\n/g, "<br>");
const fileUrl = (p) => "file://" + p.split(path.sep).map(encodeURIComponent).join("/");
const pad = (n) => String(n).padStart(2, "0");

function fontCss() {
  const pre = path.join(NM, "pretendard/dist/web/static/woff2");
  return ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700", "ExtraBold:800", "Black:900"].map((x) => {
    const [n, w] = x.split(":");
    return `@font-face{font-family:P;font-weight:${w};src:url(${fileUrl(path.join(pre, `Pretendard-${n}.woff2`))}) format("woff2")}`;
  }).join("\n");
}

const ICON = {
  save: `<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4.5L6 21z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>`,
  share: `<svg viewBox="0 0 24 24"><path d="M21 3 3 10.5l7 2.8M21 3l-7.5 18-3.5-7.7M21 3 10 13.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`,
  follow: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`,
};

function css() {
  const k = (n) => `calc(var(--k,1)*${n}px)`;
  return `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:P,sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:break-word;background:${C.bg};color:${C.ink}}
.slide,.stage{position:relative;overflow:hidden;background:${C.bg};color:${C.ink}}
.slide{width:${W}px;height:${H}px}
.grid{position:absolute;inset:0;background-image:linear-gradient(${C.grid} 1px,transparent 1px),linear-gradient(90deg,${C.grid} 1px,transparent 1px);background-size:54px 54px;z-index:0}
.glow{position:absolute;right:-260px;bottom:-300px;width:900px;height:900px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,46,138,.30),rgba(255,46,138,.08) 60%,transparent);z-index:0}
.hl{color:${C.accent};font-weight:800}
.st{color:${C.ink};font-weight:800}
.it{color:${C.accent};font-style:italic;font-weight:800;display:inline-block;transform:skewX(-6deg) rotate(-1.5deg);padding:0 .08em}
.top{position:absolute;left:84px;right:84px;top:58px;display:flex;justify-content:space-between;align-items:center;font-size:22px;font-weight:700;letter-spacing:.08em;color:${C.mute};z-index:3}
.top .brand b{color:${C.ink};letter-spacing:.02em}
.top .brand i{font-style:normal;color:${C.accent};margin:0 10px}
.foot{position:absolute;left:84px;right:84px;bottom:52px;display:flex;justify-content:space-between;gap:30px;font-size:19px;font-weight:600;letter-spacing:.12em;color:${C.mute};z-index:3}
.foot .src{letter-spacing:.02em;text-align:right}
.main{position:absolute;left:84px;right:84px;top:150px;bottom:120px;display:flex;flex-direction:column;z-index:2}
.bar{width:96px;height:8px;background:${C.accent};flex:none}
.label{margin-top:${k(40)};font-size:${k(50)};font-weight:800;color:${C.accent};letter-spacing:-.02em;line-height:1.2}
h1,h2{font-weight:800;letter-spacing:-.035em}
h2{margin-top:${k(12)};font-size:${k(72)};line-height:1.22}
.lines{margin-top:${k(60)};display:flex;flex-direction:column;gap:${k(44)}}
.lines p{font-size:${k(44)};line-height:1.5;font-weight:500;color:${C.body}}
.lines p.punch{font-size:${k(58)};line-height:1.42;font-weight:800;color:${C.ink}}
.lines p.aside{font-size:${k(32)};color:${C.mute}}
ul.sq{margin-top:${k(60)};list-style:none;display:flex;flex-direction:column;gap:${k(40)}}
ul.sq li{position:relative;padding-left:50px;font-size:${k(48)};line-height:1.45;font-weight:600;color:${C.body}}
ul.sq li:before{content:"";position:absolute;left:4px;top:${k(26)};width:14px;height:14px;background:${C.accent}}
.tip{margin-top:auto;background:${C.box};color:${C.boxInk};border-radius:22px;padding:${k(40)} 48px;text-align:center;font-size:${k(36)};line-height:1.5;font-weight:500}
.tip .tl{display:block;font-size:${k(22)};font-weight:800;letter-spacing:.14em;color:${C.accent};margin-bottom:${k(10)}}
.tip .hl,.tip .st{color:${C.boxInk};font-weight:800;box-shadow:inset 0 -.32em 0 rgba(255,46,138,.28)}
.tip .it{color:${C.accent}}
/* stat */
.statbox{margin-top:${k(46)};display:flex;align-items:baseline;gap:16px;white-space:nowrap}
.statbox .v{font-size:${k(230)};line-height:.95;font-weight:900;letter-spacing:-.05em;color:${C.accent}}
.statbox .u{font-size:${k(70)};font-weight:800}
.statcap{margin-top:${k(20)};font-size:${k(36)};font-weight:600;color:${C.body}}
/* table */
table{margin-top:${k(46)};width:100%;border-collapse:collapse;font-size:var(--tf,38px)}
th{text-align:left;font-size:21px;font-weight:700;letter-spacing:.14em;color:${C.mute};padding:0 14px 18px;border-bottom:2px solid ${C.ink}}
td{padding:var(--tp,26px) 14px;border-bottom:1px solid ${C.line};font-weight:600;color:${C.body};vertical-align:middle}
td:first-child{color:${C.ink};font-weight:700}
td:not(:first-child),th:not(:first-child){text-align:right}
tr.on td{background:rgba(255,46,138,.09)}
tr.on td:first-child{box-shadow:inset 6px 0 0 ${C.accent}}
.tnote{margin-top:20px;font-size:24px;line-height:1.45;color:${C.mute}}
/* cover */
.cv .ph{position:absolute;left:0;right:0;top:0;height:860px;background-size:cover;background-position:center;filter:saturate(.85) brightness(.82) contrast(1.05);z-index:1}
.cv .ph:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(12,12,16,.55) 0%,rgba(12,12,16,0) 22%,rgba(12,12,16,0) 50%,${C.bg} 100%)}
.cv .credit{position:absolute;right:84px;top:800px;font-size:17px;color:rgba(255,255,255,.55);z-index:3}
.cv .main{justify-content:flex-end;bottom:130px}
.cv .kick{display:flex;align-items:center;gap:20px;font-size:${k(32)};font-weight:800;color:${C.accent}}
.cv .kick:before{content:"";width:70px;height:7px;background:${C.accent}}
.cv .mega{margin-top:${k(20)};font-size:${k(300)};line-height:.92;font-weight:900;letter-spacing:-.055em;color:${C.accent};white-space:nowrap;margin-left:-6px}
.cv h1{margin-top:${k(26)};font-size:${k(104)};line-height:1.13}
.cv .sub{margin-top:${k(30)};font-size:${k(36)};line-height:1.5;font-weight:500;color:${C.body}}
.cv .go{margin-top:${k(40)};font-size:28px;font-weight:800;color:${C.accent};letter-spacing:.02em}
.share{align-self:flex-start;display:inline-flex;align-items:center;gap:12px;border:2.5px solid ${C.accent};color:${C.ink};border-radius:999px;padding:12px 26px 12px 20px;font-size:26px;font-weight:800;margin-bottom:${k(34)}}
.share svg{width:30px;height:30px;color:${C.accent}}
/* outro */
.o .take{margin-top:${k(30)};font-size:${k(72)};line-height:1.34;font-weight:800;letter-spacing:-.035em}
.o .tip{margin-top:auto}
.acts{margin-top:${k(34)};display:flex;gap:18px}
.acts span{flex:1;display:flex;align-items:center;justify-content:center;gap:12px;border:2px solid rgba(255,255,255,.4);border-radius:999px;padding:20px 0;font-size:28px;font-weight:800}
.acts span.on{border-color:${C.accent};background:${C.accent}}
.acts svg{width:30px;height:30px}
`;
}

function chrome(total, i, src) {
  return `<div class="grid"></div><div class="glow"></div>
    <div class="top"><span class="brand"><b>하루카드</b><i>|</i>내 돈 뉴스</span><span>${pad(i)} / ${pad(total)}</span></div>
    <div class="foot"><span>HARU CARD · ${HANDLE}</span><span class="src">${src ? "출처 · " + esc(src) : ""}</span></div>`;
}

function shareBadge(post) {
  return post.share_to ? `<div class="share">${ICON.share}${esc(post.share_to)}에게 보내 주세요</div>` : "";
}

function cover(post, dir, total) {
  const c = post.cover;
  const file = [c.photo, c.bg].find((f) => f && f.endsWith(".jpg") && fs.existsSync(path.join(dir, f)));
  const credit = c.photo && file === c.photo ? c.photo_credit : c.bg_credit;
  const big = c.big || (post.reel && post.reel.big);
  return `<div class="slide cv">${chrome(total, 1, "")}
    ${file ? `<div class="ph" style="background-image:url(${fileUrl(path.join(dir, file))})"></div><div class="credit">${esc(credit || "")}</div>` : ""}
    <div class="main">${shareBadge(post)}
      <div class="kick">${esc(c.kicker || "오늘의 내 돈 뉴스")}</div>
      ${!file && big ? `<div class="mega">${esc(big)}</div>` : ""}
      <h1 class="fit">${rich(c.title)}</h1>
      ${c.sub ? `<div class="sub">${rich(c.sub)}</div>` : ""}
      <div class="go">넘겨서 확인 →</div></div></div>`;
}

function lines(points) {
  return `<div class="lines">${(points || []).map((x) => {
    const cls = x.startsWith("!") ? "punch" : x.startsWith("~") ? "aside" : "";
    return `<p class="${cls}">${rich(cls ? x.slice(1).trim() : x)}</p>`;
  }).join("")}</div>`;
}

function tip(it) {
  return it.why ? `<div class="tip"><span class="tl">${esc(it.why_label || "포인트")}</span>${rich(it.why)}</div>` : "";
}

function content(post, it, i, total) {
  const lay = it.table ? "table" : it.stat ? "stat" : it.layout === "list" ? "list" : "lines";
  let body = "";
  if (lay === "table") {
    const t = it.table, n = t.rows.length;
    const vars = n <= 4 ? "--tf:42px;--tp:32px" : n <= 6 ? "--tf:36px;--tp:22px" : "--tf:31px;--tp:15px";
    body = `<table style="${vars}"><thead><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${t.rows.map((r, k) => `<tr class="${(t.highlight || []).includes(k) ? "on" : ""}">${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>
      ${t.note ? `<div class="tnote">${rich(t.note)}</div>` : ""}`;
  } else if (lay === "stat") {
    const s = it.stat;
    body = `<div class="statbox"><span class="v">${esc(s.value)}</span>${s.unit ? `<span class="u">${esc(s.unit)}</span>` : ""}</div>
      ${s.label ? `<div class="statcap">${rich(s.label)}</div>` : ""}${lines(it.points)}`;
  } else if (lay === "list") {
    body = `<ul class="sq">${(it.points || []).map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`;
  } else body = lines(it.points);
  return `<div class="slide">${chrome(total, i + 2, it.source)}<div class="main">
    <div class="bar"></div><div class="label">${esc(it.tag || "")}</div>
    <h2>${rich(it.headline)}</h2>${body}${tip(it)}</div></div>`;
}

function outro(post, total) {
  const o = post.outro || {};
  const hasTable = post.items.some((x) => x.table);
  const cta = post.share_to
    ? `<b class="st">${esc(post.share_to)} 단톡방</b>에 지금 보내 주세요.<br>필요할 때 꺼내 보게 <b class="st">저장</b>도 해 두시고요.`
    : hasTable ? `<b class="st">저장</b>해 두면 필요할 때<br>내 경우를 바로 찾을 수 있어요.`
      : rich(o.sub || "매일 아침·저녁, 내 지갑에 닿는 뉴스만\n**10초 만에** 정리해 드려요.");
  const on = post.share_to ? "share" : hasTable ? "save" : "follow";
  const act = (k, t) => `<span class="${on === k ? "on" : ""}">${ICON[k]}${t}</span>`;
  return `<div class="slide o">${chrome(total, total, "")}<div class="main">
    <div class="bar"></div><div class="label">${TAKE_LABEL}</div>
    <div class="take">${rich(post.take || o.title || "")}</div>
    <div class="tip">${cta}</div>
    <div class="acts">${act("save", "저장")}${act("share", "공유")}${act("follow", "팔로우")}</div></div></div>`;
}

async function show(page, html, tmp) {
  fs.writeFileSync(tmp, html);
  await page.goto(fileUrl(tmp), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(120);
}

// shrink --k until .main fits; giant one-line numbers shrink to the width first
async function fit(page) {
  await page.evaluate(() => {
    const s = document.querySelector(".slide");
    const m = s.querySelector(".main");
    for (const el of s.querySelectorAll(".mega,.statbox")) {
      const t = el.classList.contains("statbox") ? el.querySelector(".v") : el;
      let f = parseFloat(getComputedStyle(t).fontSize);
      const right = () => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
      while (right() > m.getBoundingClientRect().right - 4 && f > 90) { f -= 6; t.style.fontSize = f + "px"; }
    }
    const over = () => m.scrollHeight > m.clientHeight + 1
      || m.firstElementChild.getBoundingClientRect().top < m.getBoundingClientRect().top - 1
      || [...m.children].some((c) => c.getBoundingClientRect().bottom > m.getBoundingClientRect().bottom + 1);
    let k = 1;
    while (over() && k > 0.6) { k -= 0.03; s.style.setProperty("--k", k); }
  });
}

function pickMusic(post) {
  const MUSIC_DIR = path.join(ROOT, "assets/music");
  const pool = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")) : [];
  const moodKey = post.mood === "light" ? "light" : post.mood === "dark" ? "dark" : "neutral";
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
  const slides = [cover(post, dir, total), ...post.items.map((it, i) => content(post, it, i, total)), outro(post, total)];
  if (slides.length > 10) throw new Error("Instagram carousels allow at most 10 slides");
  const tmp = path.join(os.tmpdir(), `haru-${process.pid}.html`);

  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const files = [];
  for (let i = 0; i < slides.length; i++) {
    await show(page, doc(slides[i]), tmp);
    await fit(page);
    const name = `card${pad(i + 1)}.jpg`;
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 92 });
    files.push(name);
  }

  // story: the cover, slightly tilted, on the brand background
  await page.setViewportSize({ width: W, height: SH });
  await show(page, doc(`<div class="stage" style="width:${W}px;height:${SH}px"><div class="grid"></div><div class="glow"></div>
    <div style="position:absolute;left:84px;top:150px" class="bar"></div>
    <div style="position:absolute;left:84px;top:200px;font-size:40px;font-weight:800;color:${C.accent}">${post.format === "reel" ? "10초 요약" : "새 카드뉴스"}</div>
    <div style="position:absolute;left:84px;right:84px;top:262px;font-size:72px;line-height:1.2;font-weight:800;letter-spacing:-.035em">${post.share_to ? `${esc(post.share_to)}에게 꼭<br>보내야 할 소식` : "오늘 내 돈에<br>닿는 뉴스"}</div>
    <div style="position:absolute;left:150px;top:520px;width:780px;height:975px;transform:rotate(-2deg);border-radius:18px;box-shadow:0 30px 90px rgba(0,0,0,.7),0 0 0 2px rgba(255,255,255,.08);background:url(${fileUrl(path.join(dir, files[0]))}) center/cover"></div>
    <div style="position:absolute;left:84px;right:84px;bottom:150px;font-size:38px;font-weight:800;line-height:1.5">프로필에서 ${post.format === "reel" ? "영상으로" : "전체 카드로"} 보기 <span class="hl">→</span><br><span style="font-size:28px;font-weight:600;color:${C.mute}">${HANDLE}</span></div>
  </div>`, SH), tmp);
  await page.screenshot({ path: path.join(dir, "story.jpg"), type: "jpeg", quality: 92 });
  await browser.close();

  await motionReel(post, dir, tmp);
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify(files, null, 1));
  console.log(`rendered ${files.length} slides + story + reel (design v3) → ${dir}`);
}

// 10-second motion reel in the same style.
//   0.0–3.2 s  big pink number pops, hook (photo slowly zooms behind, if any)
//   3.2–7.2 s  three lines arrive one by one
//   7.2–10  s  "그래서 내 돈은?" + money + take_short + action box
async function motionReel(post, dir, tmp) {
  const r = post.reel || { big: post.cover.big || "", hook: post.cover.title, beats: (post.items[0] || {}).points || [], money: (post.items.at(-1) || {}).why || "" };
  const FPS = 30, T = 10;
  const it = post.items || [];
  const photoFile = [post.cover.photo, post.cover.bg].find((f) => f && f.endsWith(".jpg") && fs.existsSync(path.join(dir, f)));
  const vis = [[0, 0, 3.0, 3.3], [3.0, 3.3, 7.0, 7.3], [7.0, 7.3, T, T]].map(([a, b, c, d], i) =>
    `@keyframes vis${i + 1}{0%{opacity:${a ? 0 : 1}}${a ? `${(a / T) * 100}%{opacity:0}${(b / T) * 100}%{opacity:1}` : ""}${c < T ? `${(c / T) * 100}%{opacity:1}${(d / T) * 100}%{opacity:0}` : ""}100%{opacity:${c < T ? 0 : 1}}}`).join("\n");
  const cta = post.share_to ? `<b class="st">${esc(post.share_to)} 단톡방</b>에 보내 주세요`
    : it.some((x) => x.table) ? `<b class="st">저장</b>하고 내 경우 찾아보세요` : `팔로우하면 매일 <b class="st">10초</b>로 정리해 드려요`;
  const head = `<div class="top" style="top:120px"><span class="brand"><b>하루카드</b><i>|</i>${esc(r.series || "10초 요약")}</span><span>${HANDLE}</span></div>`;
  const body = `<style>
    .stage{width:${W}px;height:${SH}px}
    .sc{position:absolute;inset:0;opacity:0;z-index:2}
    .prog{position:absolute;left:0;top:0;height:10px;width:100%;background:${C.accent};transform-origin:left;z-index:10}
    .s1 .ph{position:absolute;left:0;right:0;top:0;height:1100px;background-size:cover;background-position:center;filter:saturate(.85) brightness(.75)}
    .s1 .phw{position:absolute;left:0;right:0;top:0;height:1100px;overflow:hidden}
    .s1 .phw:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(12,12,16,.6),rgba(12,12,16,0) 25%,rgba(12,12,16,0) 45%,${C.bg})}
    .s1 .bar{position:absolute;left:84px;top:${photoFile ? 860 : 560}px}
    .s1 .big{position:absolute;left:78px;right:60px;top:${photoFile ? 900 : 610}px;font-size:280px;line-height:1;font-weight:900;letter-spacing:-.055em;color:${C.accent};white-space:nowrap}
    .s1 .hook{position:absolute;left:84px;right:84px;top:${photoFile ? 1210 : 930}px;font-size:84px;line-height:1.2;font-weight:800;letter-spacing:-.035em}
    .s2 .bar,.s3 .bar{position:absolute;left:84px;top:300px}
    .s2 .t,.s3 .t{position:absolute;left:84px;top:340px;font-size:54px;font-weight:800;color:${C.accent}}
    .s2 ul{position:absolute;left:84px;right:84px;top:520px;list-style:none;display:flex;flex-direction:column;gap:110px}
    .s2 li{position:relative;padding-left:64px;font-size:76px;line-height:1.3;font-weight:800;letter-spacing:-.03em;opacity:0}
    .s2 li:before{content:"";position:absolute;left:4px;top:32px;width:20px;height:20px;background:${C.accent}}
    .s3 .money{position:absolute;left:84px;right:84px;top:460px;font-size:110px;line-height:1.22;font-weight:800;letter-spacing:-.035em}
    .s3 .take{position:absolute;left:84px;right:84px;top:1000px;font-size:68px;line-height:1.35}
    .s3 .tip{position:absolute;left:84px;right:84px;bottom:300px;margin:0;font-size:44px;font-weight:600;padding:44px 40px}
    .a{animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
    @keyframes zoom{from{transform:scale(1)}to{transform:scale(1.12)}}
    @keyframes pop{0%{opacity:0;transform:translateY(40px) scale(1.25)}60%{opacity:1;transform:scale(.97)}100%{opacity:1;transform:none}}
    @keyframes up{0%{opacity:0;transform:translateY(50px)}100%{opacity:1;transform:none}}
    @keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    ${vis}
  </style><div class="stage"><div class="grid"></div><div class="glow"></div>
    <div class="prog a" style="animation:bar ${T}s linear both"></div>
    <div class="sc s1 a" style="animation:vis1 ${T}s linear both">
      ${photoFile ? `<div class="phw"><div class="ph a" style="background-image:url(${fileUrl(path.join(dir, photoFile))});animation:zoom 3.4s linear both"></div></div>` : ""}${head}
      <div class="bar"></div>
      <div class="big a" style="animation:pop .55s .1s both">${esc(r.big)}</div>
      <div class="hook a" style="animation:up .5s .55s both">${rich(r.hook)}</div></div>
    <div class="sc s2 a" style="animation:vis2 ${T}s linear both">${head}<div class="bar"></div>
      <div class="t a" style="animation:up .4s 3.1s both">핵심만 세 줄</div>
      <ul>${(r.beats || []).slice(0, 3).map((b, k) => `<li class="a" style="animation:up .45s ${(3.3 + k * 1.15).toFixed(2)}s both">${rich(b)}</li>`).join("")}</ul></div>
    <div class="sc s3 a" style="animation:vis3 ${T}s linear both">${head}<div class="bar"></div>
      <div class="t a" style="animation:up .4s 7.1s both">그래서 내 돈은?</div>
      <div class="money a" style="animation:up .5s 7.3s both">${rich(r.money)}</div>
      ${post.take_short ? `<div class="take a" style="animation:up .45s 7.8s both"><i class="it">${esc(post.take_short.replace(/\*\*/g, ""))}</i></div>` : ""}
      <div class="tip a" style="animation:up .45s 8.3s both">${cta}</div></div>
  </div>`;
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: SH }, deviceScaleFactor: 1 });
  await show(page, doc(body, SH), tmp);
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
    shrink(".s1 .hook", 1740, 48);
    const ul = document.querySelector(".s2 ul");
    let f = 76;
    while (ul && ul.getBoundingClientRect().bottom > 1720 && f > 40) { f -= 3; ul.querySelectorAll("li").forEach((l) => (l.style.fontSize = f + "px")); }
    shrink(".s3 .money", 860, 56);
    shrink(".s3 .take", 1380, 36);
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
