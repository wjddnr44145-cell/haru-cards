#!/usr/bin/env python3
"""Draw the 하루카드 mascot "하루" (original character, code-drawn SVG) in four poses.

usage: python3 scripts/mascot.py   -> assets/mascot/{normal,surprise,warn,thumbs}.svg

12/27 v2 (user request: animal, cuter, more refined): a chibi ginger cat with a cream muzzle,
forehead stripes and a brand-blue neckerchief. Same body in every pose so the account has
one face; only eyes, brows, mouth, arms and the held sign change. Used by scripts/render.cjs.
Poses: normal (points), surprise (paws up), warn (holds a red "!" sign), thumbs (holds a green check).
"""
import os

FUR, FUR2, CREAM, PINK, INK = "#F5A65B", "#E58A3E", "#FFF4E6", "#FF9EB0", "#1F2430"
BLUE, DEEP, RED, GREEN = "#2F6BFF", "#1D4FD8", "#FF3B4E", "#1DB954"
L, R = (126, 252), (234, 252)  # shoulders


def arm(sx, sy, ex, ey, cx=None, cy=None):
    cx = (sx + ex) / 2 if cx is None else cx
    cy = (sy + ey) / 2 if cy is None else cy
    return (f'<path d="M{sx} {sy} Q{cx} {cy} {ex} {ey}" stroke="{FUR}" stroke-width="24" fill="none" stroke-linecap="round"/>'
            f'<circle cx="{ex}" cy="{ey}" r="14" fill="{CREAM}"/>')


def figure(arms_back, arms_front, held=""):
    return f'''
  <ellipse cx="180" cy="328" rx="96" ry="11" fill="#000" opacity=".10"/>
  <path d="M236 292 Q296 300 292 236 Q290 214 274 220" stroke="{FUR}" stroke-width="20" fill="none" stroke-linecap="round"/>
  <path d="M286 232 Q291 222 278 220" stroke="{FUR2}" stroke-width="20" fill="none" stroke-linecap="round"/>
  {arms_back}
  <ellipse cx="180" cy="268" rx="68" ry="56" fill="{FUR}"/>
  <ellipse cx="180" cy="280" rx="40" ry="34" fill="{CREAM}"/>
  <ellipse cx="152" cy="318" rx="22" ry="12" fill="{FUR2}"/>
  <ellipse cx="208" cy="318" rx="22" ry="12" fill="{FUR2}"/>
  <path d="M84 108 L92 30 Q96 22 104 28 L150 68 Z" fill="{FUR}"/>
  <path d="M276 108 L268 30 Q264 22 256 28 L210 68 Z" fill="{FUR}"/>
  <path d="M98 92 L103 46 L136 72 Z" fill="{PINK}" opacity=".8"/>
  <path d="M262 92 L257 46 L224 72 Z" fill="{PINK}" opacity=".8"/>
  <ellipse cx="180" cy="148" rx="110" ry="92" fill="{FUR}"/>
  <path d="M170 64 Q172 80 170 92" stroke="{FUR2}" stroke-width="8" fill="none" stroke-linecap="round"/>
  <path d="M152 70 Q156 82 155 92" stroke="{FUR2}" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M190 64 Q188 80 190 92" stroke="{FUR2}" stroke-width="8" fill="none" stroke-linecap="round"/>
  <path d="M208 70 Q204 82 205 92" stroke="{FUR2}" stroke-width="7" fill="none" stroke-linecap="round"/>
  <ellipse cx="180" cy="190" rx="46" ry="32" fill="{CREAM}"/>
  <ellipse cx="124" cy="186" rx="16" ry="10" fill="{PINK}" opacity=".45"/>
  <ellipse cx="236" cy="186" rx="16" ry="10" fill="{PINK}" opacity=".45"/>
  <g stroke="#C98446" stroke-width="3" stroke-linecap="round" opacity=".7">
    <path d="M138 188 L98 182"/><path d="M138 196 L100 200"/><path d="M222 188 L262 182"/><path d="M222 196 L260 200"/></g>
  <path d="M172 176 Q180 170 188 176 Q186 184 180 186 Q174 184 172 176 Z" fill="#FF7A8A"/>
  <path d="M110 232 Q180 262 250 232 L246 250 Q180 280 114 250 Z" fill="{BLUE}"/>
  <path d="M196 254 L232 258 L212 290 Z" fill="{DEEP}"/>
  <rect x="166" y="246" width="28" height="20" rx="5" fill="#fff"/><rect x="171" y="252" width="18" height="3" rx="1.5" fill="{BLUE}"/><rect x="171" y="258" width="11" height="3" rx="1.5" fill="{BLUE}"/>
  {arms_front}
  {held}'''


def eyes(kind):
    if kind == "wide":
        return (f'<circle cx="134" cy="146" r="24" fill="#fff"/><circle cx="226" cy="146" r="24" fill="#fff"/>'
                f'<circle cx="134" cy="148" r="11" fill="{INK}"/><circle cx="226" cy="148" r="11" fill="{INK}"/>'
                f'<circle cx="138" cy="143" r="4" fill="#fff"/><circle cx="230" cy="143" r="4" fill="#fff"/>')
    if kind == "wink":
        return (f'<ellipse cx="134" cy="148" rx="14" ry="17" fill="{INK}"/><circle cx="139" cy="141" r="5" fill="#fff"/>'
                f'<path d="M210 150 Q226 134 242 150" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>')
    return (f'<ellipse cx="134" cy="148" rx="14" ry="17" fill="{INK}"/><ellipse cx="226" cy="148" rx="14" ry="17" fill="{INK}"/>'
            f'<circle cx="139" cy="141" r="5" fill="#fff"/><circle cx="231" cy="141" r="5" fill="#fff"/>'
            f'<circle cx="130" cy="155" r="2.5" fill="#fff"/><circle cx="222" cy="155" r="2.5" fill="#fff"/>')


CAT_MOUTH = f'<path d="M166 194 Q173 203 180 194 Q187 203 194 194" stroke="{INK}" stroke-width="4.5" fill="none" stroke-linecap="round"/>'

POSES = {
    "normal": (figure(arm(*L, 104, 294, 104, 270), arm(*R, 300, 206, 286, 252)),
               eyes("open") + CAT_MOUTH),
    "surprise": (figure(arm(*L, 78, 214, 84, 252) + arm(*R, 282, 214, 276, 252), ""),
                 eyes("wide") + f'<path d="M110 112 Q132 100 152 110" stroke="{INK}" stroke-width="6" fill="none" stroke-linecap="round"/>'
                 f'<path d="M208 110 Q228 100 250 112" stroke="{INK}" stroke-width="6" fill="none" stroke-linecap="round"/>'
                 f'<ellipse cx="180" cy="203" rx="9" ry="11" fill="{INK}"/>'),
    "warn": (figure(arm(*L, 104, 294, 104, 270), arm(*R, 306, 178, 296, 236),
                    f'<g transform="rotate(8 312 120)"><rect x="278" y="76" width="68" height="84" rx="18" fill="{RED}"/>'
                    f'<rect x="306" y="90" width="12" height="36" rx="6" fill="#fff"/><circle cx="312" cy="140" r="7" fill="#fff"/></g>'),
             eyes("open") + f'<path d="M112 120 L152 130" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
             f'<path d="M248 120 L208 130" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
             f'<path d="M168 204 Q180 196 192 204" stroke="{INK}" stroke-width="4.5" fill="none" stroke-linecap="round"/>'),
    "thumbs": (figure(arm(*L, 104, 294, 104, 270), arm(*R, 304, 186, 294, 240),
                      f'<circle cx="312" cy="138" r="40" fill="{GREEN}"/><path d="M292 138 L306 152 L332 124" stroke="#fff" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
               eyes("wink") + f'<path d="M164 194 Q180 218 196 194 Z" fill="{INK}"/><path d="M172 204 Q180 214 188 204 Z" fill="#FF7A8A"/>'),
}


def main():
    out = os.path.join(os.path.dirname(__file__), "..", "assets", "mascot")
    os.makedirs(out, exist_ok=True)
    for name, (b, face) in POSES.items():
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 0 340 340" width="340" height="340">{b}\n  {face}\n</svg>\n'
        open(os.path.join(out, f"{name}.svg"), "w").write(svg)
        print("wrote", name)


if __name__ == "__main__":
    main()
