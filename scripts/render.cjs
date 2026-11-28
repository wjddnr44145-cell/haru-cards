#!/usr/bin/env node
// Render a post folder (posts/<id>/post.json) into 1080x1350 JPEG card slides.
// usage: node scripts/render.cjs posts/20261129-0600
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const FONT_DIR = path.join(ROOT, "node_modules/pretendard/dist/web/static/woff2");
const W = 1080, H = 1350;
const HANDLE = "@news___pick";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// **bold** → highlighted span
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b class="hl">$1</b>').replace(/\n/g, "<br>");

function fontFaces() {
  return ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700", "ExtraBold:800", "Black:900"]
    .map((x) => {
      const [n, w] = x.split(":");
      const file = path.join(FONT_DIR, `Pretendard-${n}.woff2`);
      const b64 = fs.readFileSync(file).toString("base64");
      return `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
    })
    .join("\n");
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
.muted{opacity:.55;font-weight:600}
.hl{color:#FF4B2B;font-weight:inherit}
.bottom{margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding:0 80px 60px;font-size:26px;font-weight:600}
.bar{position:absolute;left:0;top:0;height:10px;background:#FF4B2B}

/* cover */
.cover .kicker{margin:120px 80px 0;font-size:34px;font-weight:700;color:#FF4B2B;letter-spacing:.04em}
.cover h1{margin:28px 80px 0;font-size:112px;line-height:1.12;font-weight:900;letter-spacing:-.035em}
.cover .sub{margin:36px 80px 0;font-size:36px;line-height:1.45;font-weight:500;opacity:.8}
.toc{margin:64px 80px 0;border-top:2px solid rgba(245,242,236,.18)}
.toc li{list-style:none;display:flex;gap:28px;align-items:baseline;padding:26px 0;border-bottom:2px solid rgba(245,242,236,.18);font-size:36px;font-weight:600;letter-spacing:-.01em}
.toc .n{color:#FF4B2B;font-weight:800;font-size:28px;min-width:44px}

/* news card */
.news .num{position:absolute;right:56px;bottom:90px;font-size:280px;font-weight:900;line-height:1;color:#141414;opacity:.06;letter-spacing:-.05em}
.news .tag{display:inline-block;margin:110px 80px 0;align-self:flex-start;background:#141414;color:#F5F2EC;font-size:28px;font-weight:700;padding:12px 24px;border-radius:999px}
.news h2{margin:40px 80px 0;font-size:92px;line-height:1.16;font-weight:900;letter-spacing:-.035em}
.news ul{margin:64px 80px 0;display:flex;flex-direction:column;gap:36px}
.news li{list-style:none;position:relative;padding-left:44px;font-size:40px;line-height:1.48;font-weight:500;letter-spacing:-.015em}
.news li:before{content:"";position:absolute;left:0;top:26px;width:20px;height:6px;background:#FF4B2B;border-radius:3px}
.why{margin:64px 80px 0;padding:36px 40px;background:#fff;border-radius:24px;font-size:36px;position:relative;z-index:1;line-height:1.45;font-weight:600;letter-spacing:-.015em;border-left:10px solid #FF4B2B}
.why .lbl{display:block;font-size:24px;letter-spacing:.06em;color:#FF4B2B;margin-bottom:10px;font-weight:800}

/* outro */
.outro{justify-content:center}
.outro .big{margin:0 80px;font-size:92px;line-height:1.15;font-weight:900;letter-spacing:-.035em}
.outro .small{margin:40px 80px 0;font-size:38px;line-height:1.5;font-weight:500;opacity:.75}
.cta{margin:72px 80px 0;display:flex;gap:20px;flex-wrap:wrap}
.cta span{border:2px solid rgba(245,242,236,.35);border-radius:999px;padding:18px 32px;font-size:30px;font-weight:700}
.cta span.on{background:#FF4B2B;border-color:#FF4B2B;color:#fff}
`;

function top(post, dark) {
  return `<div class="top"><div class="brand"><span class="dot"></span>NEWS PICK</div><div class="muted">${esc(post.date_label)}</div></div>`;
}

function coverSlide(post) {
  const toc = post.items.map((it, i) => `<li><span class="n">${String(i + 1).padStart(2, "0")}</span><span>${esc(it.short || it.headline)}</span></li>`).join("");
  return `<div class="slide dark cover">${top(post, true)}
    <div class="kicker">${esc(post.cover.kicker)}</div>
    <h1>${rich(post.cover.title)}</h1>
    ${post.cover.sub ? `<div class="sub">${rich(post.cover.sub)}</div>` : ""}
    <ul class="toc">${toc}</ul>
    <div class="bottom"><span class="muted">${HANDLE}</span><span>넘겨서 보기 →</span></div></div>`;
}

function newsSlide(post, it, i, total) {
  const pts = it.points.map((p) => `<li>${rich(p)}</li>`).join("");
  return `<div class="slide light news"><div class="bar" style="width:${((i + 1) / total) * 100}%"></div>${top(post)}
    <span class="tag">${esc(it.tag)}</span>
    <h2 class="fit">${rich(it.headline)}</h2>
    <ul>${pts}</ul>
    ${it.why ? `<div class="why"><span class="lbl">${esc(it.why_label || "한 줄 포인트")}</span>${rich(it.why)}</div>` : ""}
    <div class="bottom"><span class="muted">출처: ${esc(it.source)}</span><span class="muted">${i + 1} / ${total}</span></div></div>`;
}

function outroSlide(post) {
  const o = post.outro || {};
  return `<div class="slide dark outro"><div style="position:absolute;top:0;left:0;right:0">${top(post, true)}</div>
    <div class="big">${rich(o.title || "오늘 뉴스,\n여기까지 **딱 1분.**").replace(/\n/g, "<br>")}</div>
    <div class="small">${rich(o.sub || "매일 아침·저녁, 꼭 알아야 할 뉴스만 골라 카드로 정리해 드려요.")}</div>
    <div class="cta"><span class="on">팔로우 ${HANDLE}</span><span>저장하기</span><span>친구에게 공유</span></div></div>`;
}

async function main() {
  const dir = path.resolve(process.argv[2] || "");
  const post = JSON.parse(fs.readFileSync(path.join(dir, "post.json"), "utf8"));
  const slides = [coverSlide(post), ...post.items.map((it, i) => newsSlide(post, it, i, post.items.length)), outroSlide(post)];
  if (slides.length > 10) throw new Error("Instagram carousels allow at most 10 slides");

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const head = `<meta charset="utf-8"><style>${fontFaces()}${CSS}</style>`;
  const files = [];
  for (let i = 0; i < slides.length; i++) {
    await page.setContent(`<!doctype html><html><head>${head}</head><body>${slides[i]}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    // shrink anything that overflows the slide: headline first, then body text
    await page.evaluate(() => {
      const s = document.querySelector(".slide");
      const bottom = s.querySelector(".bottom");
      const over = () => {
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
    await page.screenshot({ path: path.join(dir, name), type: "jpeg", quality: 92 });
    files.push(name);
  }
  await browser.close();
  fs.writeFileSync(path.join(dir, "slides.json"), JSON.stringify(files, null, 1));
  console.log(`rendered ${files.length} slides → ${dir}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
