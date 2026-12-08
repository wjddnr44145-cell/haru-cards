#!/usr/bin/env node
// Render a post folder (posts/<id>/post.json) into 1080x1350 JPEG card slides.
// usage: node scripts/render.cjs posts/20261129-0730
//
// Each item may set "bg" to one of the AI backgrounds in assets/bg/<name>.jpg
// (economy, corporate, tech, politics, society, world). The cover uses
// cover.bg, or the first item's bg. Without bg a card falls back to the plain
// light layout.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const FONT_DIR = path.join(ROOT, "node_modules/pretendard/dist/web/static/woff2");
const BG_DIR = path.join(ROOT, "assets/bg");
const W = 1080, H = 1350;
const HANDLE = "@news___pick";
const PERSONA = "🧑‍💼 하루 대리"; // the account's fixed voice (see RUNBOOK 3-A)

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// **bold** → highlighted span, \n → line break
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>').replace(/\n/g, "<br>");

function fontFaces() {
  return ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700", "ExtraBold:800", "Black:900"]
    .map((x) => {
      const [n, w] = x.split(":");
      const b64 = fs.readFileSync(path.join(FONT_DIR, `Pretendard-${n}.woff2`)).toString("base64");
      return `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
    })
    .join("\n");
}

const BGS = fs.existsSync(BG_DIR) ? fs.readdirSync(BG_DIR).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4)) : [];
// name = library background ("economy") or a photo file in the post folder ("bg1.jpg", e.g. Unsplash)
function bgLayer(name, dir) {
  if (!name) return "";
  const f = name.endsWith(".jpg") ? path.join(dir, name) : path.join(BG_DIR, `${name}.jpg`);
  if (!fs.existsSync(f)) throw new Error(`unknown bg "${name}". available: ${BGS.join(", ")}`);
  const b64 = fs.readFileSync(f).toString("base64");
  const stock = name.endsWith(".jpg") ? " stock" : "";
  return `<div class="bgimg${stock}" style="background-image:url(data:image/jpeg;base64,${b64})"></div><div class="shade${stock}"></div>`;
}

const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
body{width:${W}px;height:${H}px;font-family:P,sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:break-word}
.slide{width:${W}px;height:${H}px;position:relative;overflow:hidden;display:flex;flex-direction:column}
.light{background:#F5F2EC;color:#141414}
.dark{background:#121212;color:#F5F2EC}
.top{display:flex;justify-content:space-between;align-items:center;padding:64px 80px 0;font-weight:700;font-size:28px;letter-spacing:.02em}
.brand{display:flex;align-items:center;gap:14px}
.dot{width:18px;height:18px;border-radius:50%;background:#FF4B2B}
.muted{opacity:.6;font-weight:600}
.hl{color:#FF4B2B;font-weight:inherit}
.bottom{margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding:0 80px 60px;font-size:26px;font-weight:600}
.bar{position:absolute;left:0;top:0;height:10px;background:#FF4B2B;z-index:2}

/* cover */
.kicker{margin:120px 80px 0;font-size:34px;font-weight:700;color:#FF4B2B;letter-spacing:.04em}
.cover h1{margin:28px 80px 0;font-size:112px;line-height:1.12;font-weight:900;letter-spacing:-.035em}
.cover .sub{margin:36px 80px 0;font-size:36px;line-height:1.45;font-weight:500;opacity:.85}
.toc{margin:64px 80px 0;border-top:2px solid rgba(245,242,236,.2)}
.toc li{list-style:none;display:flex;gap:28px;align-items:baseline;padding:24px 0;border-bottom:2px solid rgba(245,242,236,.2);font-size:36px;font-weight:600;letter-spacing:-.01em}
.toc .n{color:#FF4B2B;font-weight:800;font-size:28px;min-width:44px}

/* news card */
.tag{display:inline-block;margin:110px 80px 0;align-self:flex-start;background:#141414;color:#F5F2EC;font-size:28px;font-weight:700;padding:12px 24px;border-radius:999px}
.news h2{margin:40px 80px 0;font-size:92px;line-height:1.16;font-weight:900;letter-spacing:-.035em}
.news ul{margin:64px 80px 0;display:flex;flex-direction:column;gap:34px}
.news li{list-style:none;position:relative;padding-left:44px;font-size:40px;line-height:1.48;font-weight:500;letter-spacing:-.015em}
.news li:before{content:"";position:absolute;left:0;top:26px;width:20px;height:6px;background:#FF4B2B;border-radius:3px}
.why{margin:64px 80px 0;padding:34px 40px;background:#fff;border-radius:24px;font-size:36px;line-height:1.45;font-weight:600;letter-spacing:-.015em;border-left:10px solid #FF4B2B}
.why .lbl{display:block;font-size:24px;letter-spacing:.06em;color:#FF4B2B;margin-bottom:10px;font-weight:800}

/* AI background cards: image on top, text sits on a dark fade at the bottom */
.imgcard{background:#080808;color:#F5F2EC}
.bgimg{position:absolute;inset:0;background-size:cover;background-position:center top}
.shade{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(8,8,8,.2) 0%,rgba(8,8,8,.3) 16%,rgba(8,8,8,.82) 38%,#080808 56%)}
.imgcard>.top,.imgcard>.body,.imgcard>.bottom{position:relative}
.imgcard>.bottom{margin-top:0}
.body{margin-top:auto;display:flex;flex-direction:column;padding-bottom:44px}
.body>*{margin-top:0}
.imgcard .kicker{margin-top:0;margin-bottom:22px}
.imgcard.cover .sub{margin-top:26px}
.imgcard .toc{margin-top:44px}
.imgcard .tag{margin-top:0;background:#FF4B2B;color:#fff}
.imgcard.news h2{margin-top:30px}
.imgcard.news ul{margin-top:46px}
.bgimg.photo{left:auto;right:0;top:0;bottom:auto;width:66%;height:66%;background-repeat:no-repeat;background-size:100% 100%,100% 100%,cover;background-position:center,center,center 15%}
.photo + .shade{background:linear-gradient(to bottom,rgba(8,8,8,.55) 0%,rgba(8,8,8,0) 14%)}
.credit{position:absolute;right:24px;top:118px;z-index:2;font-size:17px;font-weight:500;color:rgba(255,255,255,.75);background:rgba(0,0,0,.45);padding:5px 10px;border-radius:6px;max-width:60%;text-align:right}
.bgimg.stock{bottom:auto;height:60%;background-position:center 40%}
.shade.stock{background:linear-gradient(to bottom,rgba(8,8,8,.45) 0%,rgba(8,8,8,.05) 14%,rgba(8,8,8,.05) 32%,rgba(8,8,8,.85) 52%,#080808 60%)}
.imgcard .why{margin-top:46px;background:rgba(255,255,255,.09);color:#F5F2EC}
.imgcard .why .lbl{color:#FF6A4D}
.imgcard .hl{color:#FF5A3C}
.imgcard h1,.imgcard h2{text-shadow:0 4px 30px rgba(0,0,0,.6)}

/* ---- bright mood (post.mood = "light"): good news, benefits, tips ---- */
.mood-light.imgcard,.mood-light.outro,.mood-light.cover{background:#F7F4EE;color:#141414}
.mood-light .shade{background:linear-gradient(to bottom,rgba(247,244,238,.55) 0%,rgba(247,244,238,.1) 16%,rgba(247,244,238,.25) 34%,rgba(247,244,238,.92) 50%,#F7F4EE 58%)}
.mood-light .shade.stock{background:linear-gradient(to bottom,rgba(247,244,238,.6) 0%,rgba(247,244,238,0) 12%,rgba(247,244,238,0) 24%,rgba(247,244,238,.85) 36%,#F7F4EE 44%)}
.mood-light .bgimg.stock{height:46%}
.mood-light .photo + .shade{background:linear-gradient(to bottom,rgba(247,244,238,.6) 0%,rgba(247,244,238,0) 14%)}
.mood-light h1,.mood-light h2,.mood-light .kicker,.mood-light .tag{text-shadow:0 0 18px rgba(247,244,238,.95),0 0 6px rgba(247,244,238,.9)}
.mood-light .tag{text-shadow:none}
.mood-light .hl{color:#E8401E}
.mood-light .why{background:#fff;color:#141414;box-shadow:0 6px 24px rgba(0,0,0,.06)}
.mood-light .why .lbl,.mood-light .kicker{color:#E8401E}
.mood-light .toc,.mood-light .toc li{border-color:rgba(20,20,20,.14)}
.mood-light .cta span{border-color:rgba(20,20,20,.25)}
.mood-light .cta span.on{color:#fff}
.mood-light .credit{background:rgba(255,255,255,.7);color:rgba(20,20,20,.75)}
.mood-light .cover .sub,.mood-light.cover .sub{opacity:.75}

/* lookup table card ("내 경우 찾기", item.table) */
.tcard{background:#F7F4EE;color:#141414}
.tcard.mood-dark{background:#121212;color:#F5F2EC}
.tcard .tag{margin-top:96px;background:#FF4B2B;color:#fff}
.tcard h2{margin:30px 80px 0;font-size:68px;line-height:1.18;font-weight:900;letter-spacing:-.035em}
.tbl{margin:40px 80px 0;border-collapse:separate;border-spacing:0;width:calc(100% - 160px);font-size:34px;border-radius:20px;overflow:hidden}
.tbl th{background:#141414;color:#fff;font-weight:800;padding:20px 18px;text-align:center;font-size:30px}
.tcard.mood-dark .tbl th{background:#FF4B2B}
.tbl td{padding:var(--pad,18px) 18px;text-align:center;font-weight:600;border-bottom:2px solid rgba(20,20,20,.08);background:#fff}
.tcard.mood-dark .tbl td{background:#1d1d1d;border-color:rgba(255,255,255,.08)}
.tbl td:first-child{font-weight:800;text-align:left;padding-left:26px}
.tbl tr.on td{background:#FFE7DF;color:#141414}
.tcard.mood-dark .tbl tr.on td{background:#3a1d16;color:#F5F2EC}
.tcard.mood-dark .tbl td b{color:#FF6A4D}
.tbl td b{color:#E8401E;font-weight:900}
.tnote{margin:22px 80px 0;font-size:26px;line-height:1.45;opacity:.65;font-weight:500}
.savehint{margin:26px 80px 0;align-self:flex-start;font-size:28px;font-weight:800;color:#E8401E}
/* share badge on the cover, persona note on the outro */
.share{align-self:flex-start;margin:0 80px 26px;background:#FF4B2B;color:#fff;font-weight:800;font-size:30px;padding:14px 26px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.take{margin:56px 80px 0;padding:34px 40px;border-radius:24px;background:rgba(255,255,255,.08);font-size:36px;line-height:1.5;font-weight:600}
.mood-light .take{background:#fff;box-shadow:0 6px 24px rgba(0,0,0,.06)}
.take .who{display:block;font-size:28px;font-weight:900;color:#FF5A3C;margin-bottom:10px}
/* outro */
.outro{justify-content:center}
.outro .big{margin:0 80px;font-size:92px;line-height:1.15;font-weight:900;letter-spacing:-.035em}
.outro .small{margin:40px 80px 0;font-size:38px;line-height:1.5;font-weight:500;opacity:.75}
.cta{margin:72px 80px 0;display:flex;gap:20px;flex-wrap:wrap}
.cta span{border:2px solid rgba(245,242,236,.35);border-radius:999px;padding:18px 32px;font-size:30px;font-weight:700}
.cta span.on{background:#FF4B2B;border-color:#FF4B2B;color:#fff}
`;

// Licensed news photo (from scripts/fetch_photo.py) shown in the upper part of the card.
function photoLayer(dir, file, mood) {
  const b64 = fs.readFileSync(path.join(dir, file)).toString("base64");
  const c = mood === "light" ? "247,244,238" : "8,8,8";
  const fade = `linear-gradient(to right,rgb(${c}) 0%,rgba(${c},.6) 22%,rgba(${c},0) 50%),linear-gradient(to top,rgb(${c}) 0%,rgba(${c},.7) 25%,rgba(${c},0) 55%)`;
  return `<div class="bgimg photo" style="background-image:${fade},url(data:image/jpeg;base64,${b64})"></div><div class="shade"></div>`;
}
function creditTag(credit) {
  return credit ? `<div class="credit">${esc(credit)}</div>` : "";
}

function top(post) {
  return `<div class="top"><div class="brand"><span class="dot"></span>NEWS PICK</div><div class="muted">${esc(post.date_label)}</div></div>`;
}

function coverSlide(post, dir) {
  const lead = post.items[0];
  const photo = post.cover.photo || lead.photo;
  const credit = post.cover.photo ? post.cover.photo_credit : lead.photo_credit;
  const bg = photo || post.cover.bg || lead.bg;
  const toc = post.items.map((it, i) => `<li><span class="n">${String(i + 1).padStart(2, "0")}</span><span>${esc(it.short || it.headline)}</span></li>`).join("");
  const layer = photo ? photoLayer(dir, photo, post.mood) + creditTag(credit) : bgLayer(bg, dir) + creditTag(post.cover.bg ? post.cover.bg_credit : lead.bg_credit);
  const share = post.share_to ? `<div class="share">📤 ${esc(post.share_to)}께 보내 주세요</div>` : "";
  return `<div class="slide dark cover ${bg ? "imgcard" : ""} mood-${post.mood || "dark"}">${layer}${top(post)}
    <div class="${bg ? "body" : ""}">
      ${share}<div class="kicker">${esc(post.cover.kicker)}</div>
      <h1>${rich(post.cover.title)}</h1>
      ${post.cover.sub ? `<div class="sub">${rich(post.cover.sub)}</div>` : ""}
      <ul class="toc">${toc}</ul>
    </div>
    <div class="bottom"><span class="muted">${HANDLE}</span><span>넘겨서 보기 →</span></div></div>`;
}

function newsSlide(post, it, i, total, dir) {
  const pts = it.points.map((p) => `<li>${rich(p)}</li>`).join("");
  const layer = it.photo ? photoLayer(dir, it.photo, post.mood) + creditTag(it.photo_credit) : bgLayer(it.bg, dir) + creditTag(it.bg_credit);
  const img = it.photo || it.bg;
  return `<div class="slide news ${img ? "imgcard" : "light"} mood-${post.mood || "dark"}">${layer}<div class="bar" style="width:${((i + 1) / total) * 100}%"></div>${top(post)}
    <div class="${img ? "body" : ""}">
      <span class="tag">${esc(it.tag)}</span>
      <h2>${rich(it.headline)}</h2>
      <ul>${pts}</ul>
      ${it.why ? `<div class="why"><span class="lbl">${esc(it.why_label || "한 줄 포인트")}</span>${rich(it.why)}</div>` : ""}
    </div>
    <div class="bottom"><span class="muted">출처: ${esc(it.source)}</span><span class="muted">${i + 1} / ${total}</span></div></div>`;
}

function tableSlide(post, it, i, total) {
  const t = it.table;
  const head = t.cols.map((c) => `<th>${esc(c)}</th>`).join("");
  const rows = t.rows.map((r, k) => `<tr class="${(t.highlight || []).includes(k) ? "on" : ""}">${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("");
  return `<div class="slide tcard mood-${post.mood || "light"}"><div class="bar" style="width:${((i + 1) / total) * 100}%"></div>${top(post)}
    <span class="tag">${esc(it.tag || "내 경우 찾기")}</span>
    <h2>${rich(it.headline)}</h2>
    <table class="tbl" style="${t.rows.length <= 4 ? "font-size:42px;--pad:34px" : t.rows.length <= 6 ? "font-size:37px;--pad:24px" : "font-size:32px;--pad:16px"}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
    ${t.note ? `<div class="tnote">${rich(t.note)}</div>` : ""}
    <div class="savehint">💾 저장해 두고 내 경우 찾아보세요</div>
    <div class="bottom"><span class="muted">출처: ${esc(it.source)}</span><span class="muted">${i + 1} / ${total}</span></div></div>`;
}

function outroSlide(post) {
  const o = post.outro || {};
  return `<div class="slide dark outro mood-${post.mood || "dark"}"><div style="position:absolute;top:0;left:0;right:0">${top(post)}</div>
    <div class="big">${rich(o.title || "오늘 뉴스,\n여기까지 **딱 1분.**")}</div>
    <div class="small">${rich(o.sub || "월급쟁이 하루 대리가 매일 아침·저녁, 내 지갑에 닿는 뉴스만 골라 드려요.")}</div>
    ${post.take ? `<div class="take"><span class="who">${esc(PERSONA)} 한마디</span>${rich(post.take)}</div>` : ""}
    <div class="cta">${post.share_to ? `<span class="on">📤 ${esc(post.share_to)}께 공유</span><span>팔로우 ${HANDLE}</span>` : `<span class="on">팔로우 ${HANDLE}</span><span>저장하기</span><span>친구에게 공유</span>`}</div></div>`;
}

async function main() {
  const dir = path.resolve(process.argv[2] || "");
  const post = JSON.parse(fs.readFileSync(path.join(dir, "post.json"), "utf8"));
  const slides = [coverSlide(post, dir), ...post.items.map((it, i) => (it.table ? tableSlide : newsSlide)(post, it, i, post.items.length, dir)), outroSlide(post)];
  if (slides.length > 10) throw new Error("Instagram carousels allow at most 10 slides");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const head = `<meta charset="utf-8"><style>${fontFaces()}${CSS}</style>`;
  const files = [];
  for (let i = 0; i < slides.length; i++) {
    await page.setContent(`<!doctype html><html><head>${head}</head><body>${slides[i]}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    // shrink text that does not fit: headline first, then body text
    await page.evaluate(() => {
      const s = document.querySelector(".slide");
      const bottom = s.querySelector(".bottom");
      const body = s.querySelector(".body");
      const over = () => {
        // image cards: keep the top ~330px of the image visible and the footer on the slide
        if (body) return bottom.getBoundingClientRect().bottom > s.getBoundingClientRect().bottom + 1 || body.getBoundingClientRect().top < 330;
        const kids = [...s.children].filter((c) => c !== bottom && getComputedStyle(c).position !== "absolute");
        const last = kids[kids.length - 1];
        return last && bottom && last.getBoundingClientRect().bottom > bottom.getBoundingClientRect().top - 30;
      };
      const shrink = (sel, min) => {
        for (const el of s.querySelectorAll(sel)) {
          let fs = parseFloat(getComputedStyle(el).fontSize);
          while (over() && fs > min) { fs -= 2; el.style.fontSize = fs + "px"; }
        }
      };
      shrink("h2,h1", 60);
      shrink("li,.why,.sub", 28);
    });
    const name = `card${String(i + 1).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 90 });
    files.push(name);
  }
  // 9:16 story that teases the new post: blurred cover behind, the cover card in the middle,
  // "new post" label on top and a "see it on the profile" call to action below.
  // (The publishing API cannot add link stickers, so the CTA points to the profile.)
  const cover = fs.readFileSync(path.join(dir, files[0])).toString("base64");
  const SH = 1920;
  await page.setViewportSize({ width: W, height: SH });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces()}
    *{margin:0;padding:0;box-sizing:border-box}
    body{width:${W}px;height:${SH}px;font-family:P,sans-serif;background:#080808;color:#F5F2EC;overflow:hidden;word-break:keep-all}
    .blur{position:absolute;inset:-60px;background:url(data:image/jpeg;base64,${cover}) center/cover;filter:blur(40px) brightness(.35)}
    .wrap{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;padding-top:150px}
    .badge{display:flex;align-items:center;gap:14px;background:#FF4B2B;color:#fff;font-weight:800;font-size:40px;padding:18px 36px;border-radius:999px;letter-spacing:.02em}
    .badge i{width:16px;height:16px;border-radius:50%;background:#fff;display:block}
    .label{margin-top:26px;font-size:34px;font-weight:600;opacity:.85}
    .card{margin-top:56px;width:864px;height:1080px;border-radius:36px;background:url(data:image/jpeg;base64,${cover}) center/cover;box-shadow:0 30px 90px rgba(0,0,0,.7),0 0 0 3px rgba(255,255,255,.12)}
    .cta{margin-top:70px;font-size:46px;font-weight:800;text-align:center;line-height:1.35}
    .cta b{color:#FF5A3C}
    .handle{margin-top:20px;font-size:32px;font-weight:600;opacity:.75}
  </style></head><body><div class="blur"></div><div class="wrap">
    <div class="badge"><i></i>${post.format === "reel" ? "NEW 10초 요약" : "NEW 카드뉴스"}</div>
    <div class="label">${esc(post.date_label)}</div>
    <div class="card"></div>
    <div class="cta">${post.format === "reel" ? "👆 프로필에서<br><b>10초 요약 보기</b>" : "👆 프로필 눌러서<br><b>전체 카드 넘겨보기</b>"}</div>
    <div class="handle">${HANDLE}</div>
  </div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(dir, "story.jpg"), type: "jpeg", quality: 90 });

  await browser.close();
  if (post.reel) await motionReel(post, dir, files);
  else await slideReel(post, dir, files);
  fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify(files, null, 1));
  console.log(`rendered ${files.length} slides + story + reel → ${dir}`);
}


function pickMusic(post) {
  const MUSIC_DIR = path.join(ROOT, "assets/music");
  const pool = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")) : [];
  const moodKey = post.mood === "light" ? "light" : post.mood === "dark" ? "dark" : "neutral";
  let music = post.music ? `${post.music}.mp3` : null;
  if (!music) {
    const cands = pool.filter((f) => f.startsWith(moodKey)).sort();
    const h = [...(post.id || post.issue || "")].reduce((a, c) => a + c.charCodeAt(0), 0);
    music = cands.length ? cands[h % cands.length] : null;
  }
  return music && fs.existsSync(path.join(MUSIC_DIR, music)) ? path.join(MUSIC_DIR, music) : null;
}

// Motion reel (post.reel): ~10 s, 9:16, made for the first second.
//   0.0–3.2 s  hook: one huge number/word pops in over the cover photo (slow zoom)
//   3.2–7.2 s  three short beats slide in one by one
//   7.2–10  s  "💰 내 돈 포인트" takeaway + save/follow
// post.reel = { big, hook, beats[3], money, series? }. CSS animations are paused and
// stepped frame by frame (Web Animations currentTime), then ffmpeg encodes the frames.
async function motionReel(post, dir, files) {
  const r = post.reel;
  const SH = 1920, FPS = 30, T = 10;
  const light = post.mood === "light";
  const ink = light ? "#141414" : "#F5F2EC", acc = light ? "#E8401E" : "#FF5A3C";
  const veil = light ? "rgba(247,244,238," : "rgba(8,8,8,";
  const img = (f) => {
    const p = f && (f.endsWith(".jpg") ? path.join(dir, f) : path.join(BG_DIR, `${f}.jpg`));
    return p && fs.existsSync(p) ? `url(data:image/jpeg;base64,${fs.readFileSync(p).toString("base64")})` : "none";
  };
  const it = post.items || [];
  const bgA = img(post.cover.bg || post.cover.photo || (it[0] && it[0].bg));
  const bgB = img((it[0] && it[0].bg) || post.cover.bg);
  const bgC = img((it[it.length - 1] && it[it.length - 1].bg) || post.cover.bg);
  const rr = (x) => rich(x).replace(/class="hl"/g, `class="hl" style="color:${acc}"`);
  const series = r.series || "10초 요약";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces()}
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${W}px;height:${SH}px;font-family:P,sans-serif;background:${light ? "#F7F4EE" : "#080808"};color:${ink};overflow:hidden;word-break:keep-all}
  .sc{position:absolute;inset:0;opacity:0}
  .ph{position:absolute;inset:0;background-size:cover;background-position:center}
  .vl{position:absolute;inset:0}
  .wrap{position:absolute;left:90px;right:90px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
  .top{position:absolute;top:150px;left:90px;right:90px;display:flex;justify-content:space-between;align-items:center}
  .badge{background:#FF4B2B;color:#fff;font-weight:900;font-size:42px;padding:14px 30px;border-radius:16px}
  .brand{font-weight:800;font-size:34px;opacity:.8}
  .prog{position:absolute;left:0;top:0;height:14px;background:#FF4B2B;width:100%;transform-origin:left;z-index:5}
  .big{font-size:300px;font-weight:900;letter-spacing:-.05em;line-height:1;color:${acc};white-space:nowrap}
  .hook{margin-top:40px;font-size:76px;font-weight:900;line-height:1.22;letter-spacing:-.035em}
  .ttl{font-size:46px;font-weight:800;color:${acc};margin-bottom:56px;letter-spacing:.02em}
  .beat{display:flex;gap:30px;align-items:flex-start;margin-bottom:58px;font-size:66px;font-weight:800;line-height:1.3;letter-spacing:-.03em;opacity:0}
  .beat .n{flex:none;width:84px;height:84px;border-radius:50%;background:#FF4B2B;color:#fff;font-size:46px;font-weight:900;display:flex;align-items:center;justify-content:center;margin-top:4px}
  .mlbl{display:inline-block;align-self:flex-start;background:#FF4B2B;color:#fff;font-size:46px;font-weight:900;padding:14px 30px;border-radius:16px}
  .money{margin-top:44px;font-size:88px;font-weight:900;line-height:1.24;letter-spacing:-.04em}
  .rtake{margin-top:40px;font-size:44px;font-weight:700;line-height:1.4;opacity:.9}
  .rtake b{color:${acc};font-weight:900}
  .cta{position:absolute;bottom:260px;left:90px;right:90px;display:flex;gap:22px;opacity:0}
  .cta span{border:3px solid ${light ? "rgba(20,20,20,.3)" : "rgba(245,242,236,.4)"};border-radius:999px;padding:20px 34px;font-size:38px;font-weight:800}
  .cta span.on{background:#FF4B2B;border-color:#FF4B2B;color:#fff}
  @keyframes zoom{from{transform:scale(1)}to{transform:scale(1.14)}}
  ${[[0, 0, 3.0, 3.3], [3.0, 3.3, 7.0, 7.3], [7.0, 7.3, T, T]].map(([a, b, c, d], k) =>
    `@keyframes vis${k + 1}{0%{opacity:${a ? 0 : 1}}${a ? `${(a / T) * 100}%{opacity:0}${(b / T) * 100}%{opacity:1}` : ""}${c < T ? `${(c / T) * 100}%{opacity:1}${(d / T) * 100}%{opacity:0}` : ""}100%{opacity:${c < T ? 0 : 1}}}`).join("\n")}
  @keyframes pop{0%{opacity:0;transform:scale(1.6)}60%{opacity:1;transform:scale(.96)}100%{opacity:1;transform:scale(1)}}
  @keyframes up{0%{opacity:0;transform:translateY(60px)}100%{opacity:1;transform:none}}
  @keyframes left{0%{opacity:0;transform:translateX(-80px)}100%{opacity:1;transform:none}}
  @keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  .a{animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
  </style></head><body>
  <div class="prog a" style="animation:bar ${T}s linear both"></div>
  <div class="sc a" style="animation:vis1 ${T}s linear both">
    <div class="ph a" style="background-image:${bgA};animation:zoom 3.4s linear both"></div>
    <div class="vl" style="background:linear-gradient(to bottom,${veil}.55) 0%,${veil}.35) 30%,${veil}.88) 62%,${veil}.97) 100%)"></div>
    <div class="top"><span class="badge">${esc(series)}</span><span class="brand">NEWS PICK</span></div>
    <div class="wrap" style="justify-content:flex-end;padding-bottom:330px">
      <div class="big a" style="animation:pop .55s .1s both">${esc(r.big)}</div>
      <div class="hook a" style="animation:up .5s .55s both">${rr(r.hook)}</div>
    </div>
  </div>
  <div class="sc a" style="animation:vis2 ${T}s linear both">
    <div class="ph a" style="background-image:${bgB};filter:blur(6px);animation:zoom 4.5s 3s linear both"></div>
    <div class="vl" style="background:${veil}.86)"></div>
    <div class="top"><span class="badge">${esc(series)}</span><span class="brand">NEWS PICK</span></div>
    <div class="wrap">
      <div class="ttl a" style="animation:up .4s 3.1s both">핵심만 3줄</div>
      ${(r.beats || []).slice(0, 3).map((b, k) => `<div class="beat a" style="animation:left .45s ${(3.3 + k * 1.15).toFixed(2)}s both"><span class="n">${k + 1}</span><span>${rr(b)}</span></div>`).join("")}
    </div>
  </div>
  <div class="sc a" style="animation:vis3 ${T}s linear both">
    <div class="ph a" style="background-image:${bgC};filter:blur(6px);animation:zoom 3.5s 7s linear both"></div>
    <div class="vl" style="background:${veil}.86)"></div>
    <div class="top"><span class="badge">${esc(series)}</span><span class="brand">NEWS PICK</span></div>
    <div class="wrap">
      <span class="mlbl a" style="animation:pop .45s 7.15s both">💰 내 돈 포인트</span>
      <div class="money a" style="animation:up .5s 7.45s both">${rr(r.money)}</div>
      ${post.take_short ? `<div class="rtake a" style="animation:up .45s 7.9s both"><b>${esc(PERSONA)}</b> ${rr(post.take_short)}</div>` : ""}
    </div>
    <div class="cta a" style="animation:up .45s 8.3s both">${post.share_to ? `<span class="on">📤 ${esc(post.share_to)}께 보내기</span><span>팔로우</span>` : post.items.some((x) => x.table) ? `<span class="on">💾 저장하고 내 경우 찾기</span><span>팔로우</span>` : `<span class="on">팔로우 ${HANDLE}</span><span>저장 💾</span>`}</div>
  </div>
  </body></html>`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: SH }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  // shrink text that does not fit the width/height
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".big")) {
      let f = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.parentElement.clientWidth && f > 120) { f -= 8; el.style.fontSize = f + "px"; }
    }
    for (const w of document.querySelectorAll(".wrap")) {
      const kids = [...w.querySelectorAll(".hook,.beat,.money,.rtake")];
      const els = [...w.children];
      const used = () => {
        const r = els.map((e) => e.getBoundingClientRect());
        return Math.max(...r.map((x) => x.bottom)) - Math.min(...r.map((x) => x.top));
      };
      let guard = 0;
      while (used() > 1150 && guard++ < 20)
        for (const k of kids) k.style.fontSize = Math.max(40, parseFloat(getComputedStyle(k).fontSize) - 3) + "px";
    }
    document.getAnimations().forEach((a) => a.pause());
  });
  const frameDir = path.join(dir, ".reel");
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });
  const N = FPS * T;
  for (let f = 0; f < N; f++) {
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

// Legacy reel (posts without post.reel): every card on a 9:16 frame with crossfades.
async function slideReel(post, dir, files) {
  const SH = 1920;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: SH }, deviceScaleFactor: 1 });
  const frameDir = path.join(dir, ".reel");
  fs.mkdirSync(frameDir, { recursive: true });
  const hook = post.reel_hook || post.cover.kicker || "오늘의 이슈";
  for (let i = 0; i < files.length; i++) {
    const b64 = fs.readFileSync(path.join(dir, files[i])).toString("base64");
    const last = i === files.length - 1;
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces()}
      *{margin:0;padding:0;box-sizing:border-box}
      body{width:${W}px;height:${SH}px;font-family:P,sans-serif;background:#080808;color:#F5F2EC;overflow:hidden;word-break:keep-all}
      .blur{position:absolute;inset:-60px;background:url(data:image/jpeg;base64,${b64}) center/cover;filter:blur(40px) brightness(.3)}
      .top{position:absolute;top:120px;left:0;right:0;text-align:center}
      .hook{display:inline-block;background:#FF4B2B;color:#fff;font-weight:900;font-size:44px;padding:16px 34px;border-radius:18px}
      .card{position:absolute;left:0;top:${(SH - H) / 2 + 40}px;width:${W}px;height:${H}px;background:url(data:image/jpeg;base64,${b64}) center/cover}
      .bot{position:absolute;bottom:130px;left:0;right:0;text-align:center;font-size:36px;font-weight:700;opacity:.9}
      .dots{position:absolute;bottom:90px;left:0;right:0;display:flex;justify-content:center;gap:12px}
      .dots i{width:14px;height:14px;border-radius:50%;background:rgba(255,255,255,.35);display:block}
      .dots i.on{background:#FF4B2B}
    </style></head><body><div class="blur"></div>
      <div class="top"><span class="hook">${esc(i === 0 ? hook : last ? "정리 끝 ✅" : `${i} / ${files.length - 2}`)}</span></div>
      <div class="card"></div>
      <div class="bot">${last ? `팔로우 ${HANDLE} · 매일 아침·저녁 뉴스 1분 정리` : "끝까지 보면 정리 끝 👀"}</div>
      <div class="dots">${files.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>
    </body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(frameDir, `f${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 92 });
  }
  await browser.close();

  // seconds each card stays on screen: cover short, text cards long enough to read, outro short
  const dur = files.map((_, i) => (i === 0 ? 3 : i === files.length - 1 ? 2.5 : 5));
  const X = 0.4; // crossfade
  const args = ["-y", "-loglevel", "error"];
  dur.forEach((d, i) => args.push("-loop", "1", "-t", String(d), "-i", path.join(frameDir, `f${String(i).padStart(2, "0")}.jpg`)));
  // Background music: post.music ("light_1" …) or picked by mood from assets/music (made by make_music.py).
  const total = dur.reduce((a, b) => a + b, 0) - X * (dur.length - 1);
  const MUSIC_DIR = path.join(ROOT, "assets/music");
  const pool = fs.existsSync(MUSIC_DIR) ? fs.readdirSync(MUSIC_DIR).filter((f) => f.endsWith(".mp3")) : [];
  const moodKey = post.mood === "light" ? "light" : post.mood === "dark" ? "dark" : "neutral";
  let music = post.music ? `${post.music}.mp3` : null;
  if (!music) {
    const cands = pool.filter((f) => f.startsWith(moodKey)).sort();
    const h = [...(post.id || "")].reduce((a, c) => a + c.charCodeAt(0), 0);
    music = cands.length ? cands[h % cands.length] : null;
  }
  if (music && fs.existsSync(path.join(MUSIC_DIR, music))) {
    args.push("-stream_loop", "-1", "-i", path.join(MUSIC_DIR, music));
    console.log(`reel music: ${music}`);
  } else {
    args.push("-f", "lavfi", "-t", String(total), "-i", "anullsrc=r=44100:cl=stereo");
  }
  let chain = "", prev = "[0:v]", offset = 0;
  for (let i = 1; i < dur.length; i++) {
    offset += dur[i - 1] - X;
    const out = i === dur.length - 1 ? "[v]" : `[x${i}]`;
    chain += `${prev}[${i}:v]xfade=transition=fade:duration=${X}:offset=${offset.toFixed(2)}${out};`;
    prev = out;
  }
  chain += `[${dur.length}:a]atrim=0:${total.toFixed(2)},afade=t=in:d=0.8,afade=t=out:st=${(total - 2).toFixed(2)}:d=2,volume=0.85[a];`;
  args.push("-filter_complex", chain.slice(0, -1), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-preset", "medium", "-crf", "21",
    "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", path.join(dir, "reel.mp4"));
  require("child_process").execFileSync("ffmpeg", args, { stdio: "inherit" });
  fs.rmSync(frameDir, { recursive: true, force: true });

}

main().catch((e) => { console.error(e); process.exit(1); });
