#!/usr/bin/env python3
"""Draw the 하루카드 mascot "하루" (original character, code-drawn SVG) in four poses.

usage: python3 scripts/mascot.py   -> assets/mascot/{normal,surprise,warn,thumbs}.svg (thumbs = check badge)

A blue rounded card with a folded corner (the brand: 하루카드 = a daily card), big eyes,
pink cheeks and stubby arms. Same body in every pose so the account has one face;
only eyes, brows, mouth and arms change. Reused by scripts/render.cjs in every reel.
"""
import os

BLUE, DEEP, INK, PINK, RED, YEL = "#2F6BFF", "#1D4FD8", "#14171F", "#FF8FA3", "#FF3B4E", "#FFC83D"

def body(extra_arms=""):
    return f'''
  <ellipse cx="150" cy="322" rx="92" ry="12" fill="#000" opacity=".12"/>
  <rect x="96" y="286" width="40" height="30" rx="14" fill="{DEEP}"/>
  <rect x="164" y="286" width="40" height="30" rx="14" fill="{DEEP}"/>
  {extra_arms}
  <rect x="38" y="46" width="224" height="250" rx="70" fill="{BLUE}"/>
  <path d="M206 46 h-16 a0 0 0 0 0 0 0 L262 118 v-2 a70 70 0 0 0 -56 -70z" fill="{DEEP}" opacity=".0"/>
  <path d="M212 46 Q262 50 262 104 L262 112 L212 62 Z" fill="#fff" opacity=".9"/>
  <path d="M212 46 L212 62 L262 112 L246 112 Q212 112 212 78 Z" fill="#9DB8FF"/>
  <circle cx="82" cy="196" r="17" fill="{PINK}" opacity=".85"/>
  <circle cx="218" cy="196" r="17" fill="{PINK}" opacity=".85"/>'''

def eyes(kind):
    if kind == "wide":
        return f'''<ellipse cx="108" cy="150" rx="30" ry="36" fill="#fff"/><ellipse cx="192" cy="150" rx="30" ry="36" fill="#fff"/>
  <circle cx="108" cy="152" r="15" fill="{INK}"/><circle cx="192" cy="152" r="15" fill="{INK}"/>
  <circle cx="114" cy="144" r="5" fill="#fff"/><circle cx="198" cy="144" r="5" fill="#fff"/>'''
    if kind == "wink":
        return f'''<ellipse cx="108" cy="152" rx="27" ry="31" fill="#fff"/><circle cx="110" cy="156" r="15" fill="{INK}"/><circle cx="116" cy="148" r="5" fill="#fff"/>
  <path d="M168 156 Q192 138 216 156" stroke="{INK}" stroke-width="9" fill="none" stroke-linecap="round"/>'''
    return f'''<ellipse cx="108" cy="152" rx="27" ry="31" fill="#fff"/><ellipse cx="192" cy="152" rx="27" ry="31" fill="#fff"/>
  <circle cx="111" cy="157" r="15" fill="{INK}"/><circle cx="195" cy="157" r="15" fill="{INK}"/>
  <circle cx="117" cy="149" r="5" fill="#fff"/><circle cx="201" cy="149" r="5" fill="#fff"/>'''

ARM_L_DOWN = f'<path d="M48 200 Q18 222 26 254" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'
ARM_R_DOWN = f'<path d="M252 200 Q282 222 274 254" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'

POSES = {
    # pointing to the side (explaining)
    "normal": (body(ARM_L_DOWN + f'<path d="M252 196 Q286 186 296 160" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'),
               eyes("open") + f'<path d="M124 214 Q150 240 176 214" stroke="{INK}" stroke-width="9" fill="none" stroke-linecap="round"/>'),
    # both arms up, round mouth
    "surprise": (body(f'<path d="M48 180 Q14 150 22 112" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/><path d="M252 180 Q286 150 278 112" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'),
                 eyes("wide") + f'<path d="M84 104 Q108 88 130 100" stroke="{INK}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M170 100 Q192 88 216 104" stroke="{INK}" stroke-width="8" fill="none" stroke-linecap="round"/><ellipse cx="150" cy="228" rx="17" ry="21" fill="{INK}"/><ellipse cx="150" cy="236" rx="10" ry="8" fill="{RED}"/>'),
    # raised arm holding a red "!" sign
    "warn": (body(ARM_L_DOWN + f'<path d="M252 190 Q282 170 280 120" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'
                  f'<g transform="rotate(10 282 70)"><rect x="248" y="30" width="68" height="82" rx="18" fill="{RED}"/><rect x="276" y="44" width="12" height="36" rx="6" fill="#fff"/><circle cx="282" cy="94" r="7" fill="#fff"/></g>'),
             eyes("open") + f'<path d="M80 112 L130 124" stroke="{INK}" stroke-width="9" stroke-linecap="round"/><path d="M220 112 L170 124" stroke="{INK}" stroke-width="9" stroke-linecap="round"/><path d="M126 228 Q150 212 174 228" stroke="{INK}" stroke-width="9" fill="none" stroke-linecap="round"/>'),
    # holding a green check badge + wink (the "do this" pose)
    "thumbs": (body(ARM_L_DOWN + f'<path d="M252 196 Q284 190 286 150" stroke="{BLUE}" stroke-width="24" fill="none" stroke-linecap="round"/>'
                    f'<circle cx="288" cy="104" r="40" fill="#1DB954"/><path d="M268 104 L282 118 L308 90" stroke="#fff" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
               eyes("wink") + f'<path d="M118 208 Q150 250 182 208 Z" fill="{INK}"/><path d="M134 226 Q150 240 166 226 Z" fill="{RED}"/>'),
}

def main():
    out = os.path.join(os.path.dirname(__file__), "..", "assets", "mascot")
    os.makedirs(out, exist_ok=True)
    for name, (b, face) in POSES.items():
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 0 360 340" width="360" height="340">{b}\n  {face}\n</svg>\n'
        open(os.path.join(out, f"{name}.svg"), "w").write(svg)
        print("wrote", name)

if __name__ == "__main__":
    main()
