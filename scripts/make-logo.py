#!/usr/bin/env python3
"""Shelvish's logo variants, derived from the S-monogram logo.

The source of truth is renderer/brand/shelvish-logo-{light,dark}.svg (navy S over a rust
shelf line on a cream tile; dark variant swaps tile and S colours). This writes the icon-only and wordmark-only variants next to them:

    python3 scripts/make-logo.py renderer/brand

Then the PNGs (app icon, Android launcher and splash images) are rendered from these SVGs
(see scripts/make-icons.sh).
"""
import os
import re
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "renderer/brand"


def main():
    for theme in ("light", "dark"):
        with open(os.path.join(OUT, f"shelvish-logo-{theme}.svg"), encoding="utf-8") as fh:
            logo = fh.read()
        icon = logo.split("<!-- wordmark -->")[0]
        icon = re.sub(r'viewBox="0 0 680 160" width="680" height="160"',
                      'viewBox="0 0 160 160" width="512" height="512"', icon) + "</svg>\n"
        if theme == "light":
            for name in ("shelvish-icon.svg", "shelvish-icon-small.svg"):
                with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
                    fh.write(icon)
            fg = re.sub(r'\s*<rect x="6" y="6" width="148" height="148" rx="30" fill="#[0-9a-f]+"/>', "", icon)
            fg = fg.replace("  <path ", '  <g transform="translate(80 80) scale(0.82) translate(-80 -80)">\n  <path ', 1)
            fg = fg.replace("</svg>", "  </g>\n</svg>")
            with open(os.path.join(OUT, "shelvish-icon-foreground.svg"), "w", encoding="utf-8") as fh:
                fh.write(fg)
        texts = "\n".join(re.findall(r"  <text .*?</text>", logo))
        wordmark = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="172 32 500 108" width="500" height="108" '
                    f'role="img" aria-label="SHELVISH">\n{texts}\n</svg>\n')
        with open(os.path.join(OUT, f"shelvish-wordmark-{theme}.svg"), "w", encoding="utf-8") as fh:
            fh.write(wordmark)
    print("wrote shelvish icon/wordmark variants to", OUT)


if __name__ == "__main__":
    main()
