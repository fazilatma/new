#!/usr/bin/env python3
"""Extract the preserved scraper4 admin UI from the legacy PHP monolith.

The legacy app (``scraper4.php`` on branch ``arena/5492d2fa-new``,
APP_VERSION 10.778) emits its whole admin page from one literal HTML
template that follows the last ``?>`` before ``<!DOCTYPE html>``
(line ~106356 of 142628).  Everything except a small, enumerated set of
PHP placeholders is literal HTML/CSS/JavaScript.

This tool converts that template into a static ``public/index.html``
for the Node port, replacing only:

* ``app_font_boot()`` / ``app_theme_boot()`` / ``app_fx_boot()`` with the
  exact client-side boot scripts those PHP functions generate for the
  default (no ``connections.json``) configuration;
* the font/theme ``foreach`` loops with the options/cards rendered from
  the same registries parsed out of the PHP source;
* ``selagentPromptEditorHtml('list'|'detail')`` with its default-state
  markup (mode ``append``, empty text, badge «پیش‌فرض»);
* scalar ``<?= ... ?>`` placeholders (APP_VERSION, DEFAULT_URL,
  VAPID_PUBLIC_KEY_B64URL, DEDUP_DEL_MAX, RETIRE_LOG_KEEP,
  APP_VERSION_DATE, nonces, GitHub defaults, initial profiles ``[]``,
  disk sha ``''``, cron pulse cursor ``0``) and the optional Najva
  script block (empty unless configured on the server).

It fails loudly if any ``<?`` remains in the output, so no PHP can leak
into the static file unnoticed.  It can also emit ``src/theme-data.mjs``
(the theme registry + base-color list parsed from the PHP source) which
``src/theme.mjs`` uses to reproduce the server-side colour mapping.

Usage (from the repository root, with the legacy file checked out or
extracted next to it)::

    git show origin/arena/5492d2fa-new:scraper4.php > /tmp/scraper4.php
    python3 scraper4-node/tools/extract-legacy-ui.py /tmp/scraper4.php
"""

from __future__ import annotations

import argparse
import html as html_mod
import json
import math
import re
import sys
from pathlib import Path


# --------------------------------------------------------------------------
# small PHP-source parsing helpers
# --------------------------------------------------------------------------

def const_string(src: str, name: str) -> str:
    m = re.search(rf"const\s+{re.escape(name)}\s*=\s*'([^']*)'", src)
    if not m:
        raise SystemExit(f"constant {name} not found in PHP source")
    return m.group(1)


def const_int(src: str, name: str) -> int:
    m = re.search(rf"const\s+{re.escape(name)}\s*=\s*(\d+)", src)
    if not m:
        raise SystemExit(f"constant {name} not found in PHP source")
    return int(m.group(1))


def function_body(src: str, name: str) -> str:
    """Return the brace-matched body of `function name(...) { ... }`."""
    m = re.search(rf"function\s+{re.escape(name)}\s*\(", src)
    if not m:
        raise SystemExit(f"function {name} not found in PHP source")
    start = src.index("{", m.end())
    depth = 0
    i = start
    in_single = in_double = False
    while i < len(src):
        ch = src[i]
        if in_single:
            if ch == "\\":
                i += 1
            elif ch == "'":
                in_single = False
        elif in_double:
            if ch == "\\":
                i += 1
            elif ch == '"':
                in_double = False
        else:
            if ch == "'":
                in_single = True
            elif ch == '"':
                in_double = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return src[start + 1 : i]
        i += 1
    raise SystemExit(f"unterminated function {name}")


def php_single_quoted(expr: str) -> str:
    m = re.search(r"'((?:\\.|[^'\\])*)'", expr, re.S)
    if not m:
        raise SystemExit(f"expected single-quoted string in: {expr[:120]!r}")
    return m.group(1).replace("\\'", "'").replace("\\\\", "\\")


def parse_fonts(src: str, fallback: str) -> dict[str, dict[str, str]]:
    body = function_body(src, "app_fonts_registry")
    vars_ = {}
    for var in ("es", "iy"):
        m = re.search(rf"\${var}\s*=\s*'([^']*)'", body)
        vars_[var] = m.group(1) if m else ""
    chunks = re.split(r"(?m)^\s{8}'([a-z0-9_]+)'\s*=>\s*\[", body)
    # chunks: [pre, key1, chunk1, key2, chunk2, ...]
    fonts: dict[str, dict[str, str]] = {}
    for idx in range(1, len(chunks) - 1, 2):
        key, chunk = chunks[idx], chunks[idx + 1]
        label_m = re.search(r"'label'\s*=>\s*'([^']*)'", chunk)
        if not label_m:
            raise SystemExit(f"font label not parsed for {key}")
        label = label_m.group(1)
        stack_m = re.search(r"'stack'\s*=>\s*(.+?),\s*\n", chunk, re.S)
        if not stack_m:
            raise SystemExit(f"font stack not parsed for {key}")
        stack_expr = stack_m.group(1)
        stack_expr = re.sub(r"</\*.*?\*/", "", stack_expr, flags=re.S)
        if "$fb" in stack_expr:
            prefix = ""
            m = re.search(r"'([^']*)'\s*\.", stack_expr)
            if m:
                prefix = m.group(1)
            stack = prefix + fallback
        else:
            stack = php_single_quoted(stack_expr)
        css_m = re.search(r"'css'\s*=>\s*'([^']*)'", chunk)
        css = css_m.group(1) if css_m else ""
        face = ""
        face_m = re.search(r"'face'\s*=>\s*(.*?)(?=,\s*\n\s*\],)", chunk, re.S)
        if face_m:
            face = "".join(
                s.replace('\\" ', '"')
                for s in re.findall(r'"((?:\\.|[^"\\])*)"', face_m.group(1), re.S)
            )
            # undo {$var} interpolation and \" escapes from the captures
            face = face.replace("\\\"", '"')
            for var, val in vars_.items():
                face = face.replace("{$" + var + "}", val)
        fonts[key] = {"label": label, "stack": stack, "css": css, "face": face}
    if not fonts:
        raise SystemExit("no fonts parsed")
    return fonts


def parse_themes(src: str) -> dict[str, dict[str, object]]:
    body = function_body(src, "app_themes_registry")
    themes: dict[str, dict[str, object]] = {}
    for m in re.finditer(r"'([a-z0-9_]+)'\s*=>\s*\[(.*?)\]", body, re.S):
        key, chunk = m.group(1), m.group(2)
        label = php_single_quoted(chunk.split("'label'", 1)[1])
        entry: dict[str, object] = {"label": label}
        for field in ("nHue", "aRot"):
            fm = re.search(rf"'{field}'\s*=>\s*(-?\d+)", chunk)
            entry[field] = int(fm.group(1)) if fm else 0
        for field in ("nSat", "nLift", "aSat"):
            fm = re.search(rf"'{field}'\s*=>\s*(-?[\d.]+)", chunk)
            entry[field] = float(fm.group(1)) if fm else 0.0
        skin_m = re.search(r"'skin'\s*=>\s*'([^']*)'", chunk)
        if skin_m:
            entry["skin"] = skin_m.group(1)
        themes[key] = entry
    if not themes:
        raise SystemExit("no themes parsed")
    return themes


def parse_base_colors(src: str) -> list[str]:
    body = function_body(src, "app_theme_base_colors")
    colors = re.findall(r"'#([0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?)'", body)
    if not colors:
        raise SystemExit("no base colors parsed")
    return ["#" + c.lower() for c in colors]


# --------------------------------------------------------------------------
# HSL helpers — byte-faithful ports of app_theme_hex2hsl / _hsl2hex /
# _is_neutral / _swatches from the PHP source (incl. PHP round-half-up).
# --------------------------------------------------------------------------

def _round_half_up(x: float) -> int:
    return int(math.floor(x + 0.5))


def hex2hsl(hexcolor: str) -> tuple[float, float, float, str]:
    h = hexcolor.lstrip("#")
    alpha = h[6:] if len(h) == 8 else ""
    r = int(h[0:2], 16) / 255
    g = int(h[2:4], 16) / 255
    b = int(h[4:6], 16) / 255
    mx, mn = max(r, g, b), min(r, g, b)
    lum = (mx + mn) / 2
    if mx - mn < 1e-9:
        return (0.0, 0.0, lum, alpha)
    sat = (mx - mn) / (2 - mx - mn) if lum > 0.5 else (mx - mn) / (mx + mn)
    if mx == r:
        hh = ((g - b) / (mx - mn)) % 6
    elif mx == g:
        hh = (b - r) / (mx - mn) + 2
    else:
        hh = (r - g) / (mx - mn) + 4
    return (hh * 60.0, sat, lum, alpha)


def hsl2hex(hue: float, sat: float, lum: float, alpha: str = "") -> str:
    hue = hue % 360
    sat = max(0.0, min(1.0, sat))
    lum = max(0.0, min(1.0, lum))
    c = (1 - abs(2 * lum - 1)) * sat
    x = c * (1 - abs((hue / 60) % 2 - 1))
    m = lum - c / 2
    if hue < 60:
        rgb = (c, x, 0)
    elif hue < 120:
        rgb = (x, c, 0)
    elif hue < 180:
        rgb = (0, c, x)
    elif hue < 240:
        rgb = (0, x, c)
    elif hue < 300:
        rgb = (x, 0, c)
    else:
        rgb = (c, 0, x)
    return "#%02x%02x%02x%s" % tuple(
        [_round_half_up((v + m) * 255) for v in rgb] + [alpha]
    )


def is_neutral(hue: float, sat: float) -> bool:
    return sat < 0.10 or (200 <= hue <= 240 and sat <= 0.55)


def theme_color(theme: dict[str, object], hexcolor: str, default_key: str, key: str) -> str:
    if key == default_key:
        return hexcolor
    hue, sat, lum, alpha = hex2hsl(hexcolor)
    if is_neutral(hue, sat):
        new_hue, new_sat = float(theme["nHue"]), sat * float(theme["nSat"])
    else:
        new_hue, new_sat = hue + float(theme["aRot"]), sat * float(theme["aSat"])
    new_lum = lum
    if is_neutral(hue, sat) and lum <= 0.45:
        new_lum = max(0.02, lum + float(theme["nLift"]))
    return hsl2hex(new_hue, new_sat, new_lum, alpha)


def theme_swatches(themes, key, default_key="ocean"):
    out = []
    for color in ("#0f172a", "#1e293b", "#3b82f6"):
        mapped = theme_color(themes[key], color, default_key, key)
        out.append(
            "rgb(%d,%d,%d)"
            % (int(mapped[1:3], 16), int(mapped[3:5], 16), int(mapped[5:7], 16))
        )
    return out


# --------------------------------------------------------------------------
# generated fragments (mirrors of the PHP boot/helper functions)
# --------------------------------------------------------------------------

def js_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def font_boot(fonts, fallback) -> str:
    server_key = "vazirmatn" if "vazirmatn" in fonts else "system"
    server = fonts[server_key]
    early = '<style id="appFontVars">:root{--app-font:%s}</style>\n' % html_mod.escape(
        server["stack"], quote=True
    )
    if server["css"]:
        early += '<link id="appFontLink_%s" rel="stylesheet" href="%s">\n' % (
            server_key,
            html_mod.escape(server["css"], quote=True),
        )
    if server["face"]:
        early += '<style id="appFontFace_%s">%s</style>\n' % (server_key, server["face"])
    script = (
        "<script>(function(){\n"
        "var F=%s;\n" % js_json(fonts)
        + 'var KEY="scraper_font",FB=%s;\n' % js_json(fallback)
        + 'var SERVER_FONT=%s;\n' % js_json(server_key)
        + "window.APP_FONTS=F;window.APP_FONT_KEY=KEY;window.APP_FONT_FALLBACK=FB;window.APP_FONT_SERVER=SERVER_FONT;\n"
        + 'function head(){return document.head||document.getElementsByTagName("head")[0]||document.documentElement;}\n'
        + 'function readFont(){if(SERVER_FONT&&F[SERVER_FONT])return SERVER_FONT;try{var v=localStorage.getItem(KEY);return (v&&F[v])?v:(F.vazirmatn?"vazirmatn":"system");}catch(e){return F.vazirmatn?"vazirmatn":"system";}}\n'
        + "function applyFont(k,save){\n"
        + '  if(!F[k])k=(F.vazirmatn?"vazirmatn":"system");var f=F[k];\n'
        + '  if(save){try{localStorage.setItem(KEY,k);}catch(e){}}\n'
        + '  try{document.documentElement.style.setProperty("--app-font",f.stack);if(document.body)document.body.style.fontFamily=f.stack;}catch(e){}\n'
        + '  if(f.css){var lid="appFontLink_"+k;if(!document.getElementById(lid)){var l=document.createElement("link");l.id=lid;l.rel="stylesheet";l.href=f.css;head().appendChild(l);}}\n'
        + '  if(f.face){var sid="appFontFace_"+k;if(!document.getElementById(sid)){var s=document.createElement("style");s.id=sid;s.appendChild(document.createTextNode(f.face));head().appendChild(s);}}\n'
        + "  window.APP_FONT_CURRENT=k;return k;}\n"
        + "window.appFontApply=applyFont;window.appFontCurrent=readFont;\n"
        + "applyFont(readFont(),false);\n"
        + 'try{window.addEventListener("storage",function(e){if(e&&e.key===KEY&&!SERVER_FONT)applyFont(readFont(),false);});}catch(e){}\n'
        + "})();</script>"
    )
    return early + script


def theme_boot(themes) -> str:
    reg = {
        k: {"label": v["label"], "skin": str(v.get("skin", ""))}
        for k, v in themes.items()
    }
    return (
        "<script>(function(){\n"
        + "var T=%s,KEY=%s,DEF=%s;\n"
        % (js_json(reg), js_json("scraper_theme"), js_json("ocean"))
        + "window.APP_THEMES=T;window.APP_THEME_KEY=KEY;window.APP_THEME_DEFAULT=DEF;\n"
        + 'function readTheme(){try{var v=localStorage.getItem(KEY);return (v&&T[v])?v:DEF;}catch(e){return DEF;}}\n'
        + 'function cookieTheme(){var m=(document.cookie||"").match(new RegExp("(?:^|; )"+KEY+"=([^;]*)"));return m?decodeURIComponent(m[1]):"";}\n'
        + 'function writeCookie(k){try{document.cookie=KEY+"="+encodeURIComponent(k)+";path=/;max-age=31536000;samesite=Lax";}catch(e){}}\n'
        + "function applyTheme(k,save){\n"
        + "  if(!T[k])k=DEF;\n"
        + "  if(save){try{localStorage.setItem(KEY,k);}catch(e){}}\n"
        + "  writeCookie(k);\n"
        + '  try{document.documentElement.setAttribute("data-theme",k);\n'
        + '      var sk=(T[k]&&T[k].skin)?T[k].skin:"";\n'
        + '      if(sk)document.documentElement.setAttribute("data-skin",sk);\n'
        + '      else document.documentElement.removeAttribute("data-skin");\n'
        + '      document.documentElement.style.colorScheme="dark";}catch(e){}\n'
        + "  window.APP_THEME_CURRENT=k;return k;}\n"
        + "window.appThemeApply=applyTheme;window.appThemeCurrent=readTheme;\n"
        + "var want=readTheme(),have=cookieTheme();\n"
        + "applyTheme(want,false);\n"
        + 'if(want!==have){var G="__thm_reload";try{if(!sessionStorage.getItem(G)){sessionStorage.setItem(G,"1");location.reload();return;}}catch(e){}}\n'
        + 'else{try{sessionStorage.removeItem("__thm_reload");}catch(e){}}\n'
        + 'try{window.addEventListener("storage",function(e){if(e&&e.key===KEY){applyTheme(readTheme(),false);location.reload();}});}catch(e){}\n'
        + "})();</script>"
    )


def fx_boot() -> str:
    return (
        "<script>(function(){\n"
        + 'var KEY="scraper_fx";window.APP_FX_KEY=KEY;\n'
        + 'function read(){try{var v=localStorage.getItem(KEY);return v==="off"?"off":"on";}catch(e){return "on";}}\n'
        + 'function apply(v,save){\n'
        + '  v=(v==="off")?"off":"on";\n'
        + '  if(save){try{localStorage.setItem(KEY,v);}catch(e){}}\n'
        + '  try{document.documentElement.setAttribute("data-fx",v);}catch(e){}\n'
        + "  window.APP_FX_CURRENT=v;return v;}\n"
        + "window.appFxApply=apply;window.appFxCurrent=read;\n"
        + "apply(read(),false);\n"
        + 'try{window.addEventListener("storage",function(e){if(e&&e.key===KEY)apply(read(),false);});}catch(e){}\n'
        + "})();</script>"
    )


def selagent_editor(kind: str) -> str:
    """Default-state markup of selagentPromptEditorHtml($kind)."""
    fa = "جزئیاتِ محصول" if kind == "detail" else "فهرستِ محصولات"
    checked = lambda v: " checked" if v == "append" else ""  # noqa: E731 - default mode
    return (
        f'<details class="sprompt" id="sprompt-{kind}">'
        f"<summary>🧠 پرامپتِ ایجنتِ کشفِ سلکتورِ {fa} "
        f'<span class="sprompt-badge" id="spromptBadge-{kind}">پیش‌فرض</span></summary>'
        f'<div class="sprompt-bd">'
        f'<div class="sprompt-note">دستورالعملِ اختصاصیِ خودت را برای این ایجنت بنویس؛ مثلاً «قیمتِ نهایی همیشه عنصرِ دوم است، اولی قیمتِ خط‌خورده است» یا «برچسبِ تخفیف را به‌عنوانِ قیمت انتخاب نکن».</div>'
        f'<div class="sprompt-modes">'
        f'<label><input type="radio" name="spmode-{kind}" value="append" onchange="spromptDirty(\'{kind}\')"{checked("append")}> افزودن به پرامپتِ استاندارد (امن)</label>'
        f'<label><input type="radio" name="spmode-{kind}" value="replace" onchange="spromptDirty(\'{kind}\')"> جایگزینیِ کاملِ پرامپت</label>'
        f'<label><input type="radio" name="spmode-{kind}" value="off" onchange="spromptDirty(\'{kind}\')"> غیرفعال (فقط پیش‌فرض)</label>'
        f"</div>"
        f'<textarea id="spromptText-{kind}" oninput="spromptDirty(\'{kind}\')" placeholder="مثال: در این سایت عنوانِ محصول داخلِ h1 با ویژگیِ data-testid است. قیمت را از عنصری بگیر که کلمهٔ «تومان» کنارش باشد."></textarea>'
        f'<div class="sprompt-ph">جانگهدارها (کلیک = درج): '
        + "".join(
            f'<code onclick="spromptIns(\'{kind}\',\'{{{{{ph}}}}}\')">{{{{{ph}}}}}</code> '
            for ph in ("url", "kind", "fields", "default")
        )
        + f'— <b>{{{{default}}}}</b> کلِ پرامپتِ استاندارد را همان‌جا می‌گذارد (به‌دردِ حالتِ جایگزینی می‌خورد).</div>'
        f'<div style="display:flex;gap:8px;flex-wrap:wrap">'
        f'<button class="btn" style="font-size:11.5px;padding:6px 12px" onclick="spromptSave(\'{kind}\')">💾 ذخیرهٔ پرامپت</button>'
        f'<button class="btn btn-secondary" style="font-size:11.5px;padding:6px 12px" onclick="spromptPreview(\'{kind}\')">👁 پیش‌نمایشِ پرامپتِ نهایی</button>'
        f'<button class="btn btn-secondary" style="font-size:11.5px;padding:6px 12px" onclick="spromptShowDefault(\'{kind}\')">📄 دیدنِ پرامپتِ پیش‌فرض</button>'
        f'<button class="btn btn-secondary" style="font-size:11.5px;padding:6px 12px" onclick="spromptReset(\'{kind}\')">↩️ خالی‌کردن</button>'
        f'<span id="spromptMsg-{kind}" style="font-size:11px;color:#94a3b8;align-self:center"></span>'
        f"</div>"
        f'<div class="sprompt-out hidden" id="spromptOut-{kind}"></div>'
        f'<div class="sprompt-note">⚠️ در حالتِ «جایگزینی» هم چند قاعدهٔ فنیِ ضروری (تأیید با probe_selector، صدا زدنِ submit_selectors، نحوِ سلکتورهای مجاز) به‌صورتِ خودکار ته پرامپت اضافه می‌شوند تا ایجنت خراب نشود.</div>'
        f"</div></details>"
    )


# --------------------------------------------------------------------------
# main conversion
# --------------------------------------------------------------------------

def main() -> int:
    here = Path(__file__).resolve().parent.parent  # scraper4-node/
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source", nargs="?", default=str(here.parent / "scraper4.php"))
    ap.add_argument("--out", default=str(here / "public" / "index.html"))
    ap.add_argument("--theme-data", default=str(here / "src" / "theme-data.mjs"))
    ap.add_argument("--gh-branch", default="arena/5c1ba61d-new")
    args = ap.parse_args()

    src = Path(args.source).read_text(encoding="utf-8")
    # The main template is the one literal HTML block that follows a PHP
    # close tag: "?>\n<!DOCTYPE html>".  (There are earlier `echo
    # '<!DOCTYPE html>...'` string templates — e.g. the self-test page —
    # which must NOT be mistaken for the start of the main template.)
    m = re.search(r"\?>\s*(<!DOCTYPE html>)", src)
    if not m:
        raise SystemExit("main HTML template start (?>\n<!DOCTYPE html>) not found")
    seg = src[m.start(1):]
    if '<html lang="fa" dir="rtl">' not in seg[:2000] or "اسکرپر ووکامرس" not in seg[:2000]:
        raise SystemExit("segment after ?> does not look like the main admin template")

    version = const_string(src, "APP_VERSION")
    version_date = const_string(src, "APP_VERSION_DATE")
    default_url = const_string(src, "DEFAULT_URL")
    vapid = const_string(src, "VAPID_PUBLIC_KEY_B64URL")
    fallback = const_string(src, "APP_FONT_FALLBACK")
    dedup_max = const_int(src, "DEDUP_DEL_MAX")
    retire_keep = const_int(src, "RETIRE_LOG_KEEP")

    fonts = parse_fonts(src, fallback)
    themes = parse_themes(src)
    base_colors = parse_base_colors(src)

    def esc(s: str) -> str:
        return html_mod.escape(s, quote=True)

    # --- boot scripts -------------------------------------------------------
    for tag, replacement in (
        ("<?= app_font_boot() ?>", font_boot(fonts, fallback)),
        ("<?= app_theme_boot() ?>", theme_boot(themes)),
        ("<?= app_fx_boot() ?>", fx_boot()),
    ):
        if tag not in seg:
            raise SystemExit(f"boot placeholder not found: {tag}")
        seg = seg.replace(tag, replacement)

    # --- Najva optional script (empty unless configured server-side) -------
    seg, n = re.subn(r"<\?php /\* v10\.78.*?najva.*?\?>", "", seg, count=1, flags=re.S)
    if n != 1:
        raise SystemExit("najva block not found")

    # --- scalar placeholders -------------------------------------------------
    scalars = {
        "<?= (int)cronVisualPulseRead()['latest_id'] ?>": "0",
        "<?=APP_VERSION?>": version,
        "<?=h(DEFAULT_URL)?>": esc(default_url),
        "<?= (int)RETIRE_LOG_KEEP ?>": str(retire_keep),
        "<?php echo json_encode(function_exists('wp_create_nonce')?wp_create_nonce('s4_code_update'):''); ?>": '""',
        "<?php echo json_encode(s4ThirdPartyExplorerBrowserNonce()); ?>": '""',
        "<?=json_encode($initialProfiles, JSON_UNESCAPED_UNICODE)?>": "[]",
        "<?=json_encode(s4GithubDefaultRepo(), JSON_UNESCAPED_UNICODE)?>": '"fazilatma/new"',
        "<?=json_encode(s4GithubDefaultBranch(), JSON_UNESCAPED_UNICODE)?>": js_json(args.gh_branch),
        "<?=s4DiskCodeMeta()['sha']?>": "",
        "<?= VAPID_PUBLIC_KEY_B64URL ?>": vapid,
        "<?=APP_VERSION_DATE?>": version_date,
        "<?= (int)DEDUP_DEL_MAX ?>": str(dedup_max),
        "<?= selagentPromptEditorHtml('list') ?>": selagent_editor("list"),
        "<?= selagentPromptEditorHtml('detail') ?>": selagent_editor("detail"),
    }
    for tag, replacement in scalars.items():
        if tag not in seg:
            raise SystemExit(f"placeholder not found: {tag}")
        seg = seg.replace(tag, replacement)

    # --- font options loop ---------------------------------------------------
    font_options = "\n".join(
        '<option value="%s" style="font-family:%s">%s</option>'
        % (esc(k), esc(v["stack"]), esc(v["label"]))
        for k, v in fonts.items()
    )
    seg, n = re.subn(
        r"<\?php foreach \(app_fonts_registry\(\) as \$fk => \$fv\): \?>"
        r".*?"
        r"<\?php endforeach; \?>",
        lambda _m: font_options,
        seg,
        count=1,
        flags=re.S,
    )
    if n != 1:
        raise SystemExit("fonts foreach not replaced")

    # --- theme options loop --------------------------------------------------
    theme_options = "\n".join(
        '<option value="%s">%s</option>' % (esc(k), esc(str(v["label"])))
        for k, v in themes.items()
    )
    seg, n = re.subn(
        r"<\?php foreach \(app_themes_registry\(\) as \$tk => \$tv\): \?>"
        r".*?"
        r"<\?php endforeach; \?>",
        lambda _m: theme_options,
        seg,
        count=1,
        flags=re.S,
    )
    if n != 1:
        raise SystemExit("themes foreach not replaced")

    # --- theme cards loop ------------------------------------------------------
    cards = []
    for key, theme in themes.items():
        sw = theme_swatches(themes, key)
        cards.append(
            '<div class="thm-card" data-theme-card="%s"\n'
            '     onclick="setAppTheme(\'%s\')"\n'
            '     title="%s"\n'
            '     style="border:1px solid #334155;border-radius:8px;padding:6px;cursor:pointer;background:#0f172a">\n'
            '  <div style="display:flex;gap:3px;margin-bottom:4px">\n'
            '    <span style="flex:1;height:16px;border-radius:3px;background:%s"></span>\n'
            '    <span style="flex:1;height:16px;border-radius:3px;background:%s"></span>\n'
            '    <span style="flex:1;height:16px;border-radius:3px;background:%s"></span>\n'
            "  </div>\n"
            '  <div style="font-size:9.5px;color:#94a3b8;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">%s</div>\n'
            "</div>"
            % (esc(key), key, esc(str(theme["label"])), sw[0], sw[1], sw[2], esc(str(theme["label"])))
        )
    seg, n = re.subn(
        r"<\?php foreach \(app_themes_registry\(\) as \$tk => \$tv\): \$sw = app_theme_swatches\(\$tk\); \?>"
        r".*?"
        r"<\?php endforeach; \?>",
        lambda _m: "\n".join(cards),
        seg,
        count=1,
        flags=re.S,
    )
    if n != 1:
        raise SystemExit("theme cards foreach not replaced")

    # Fail if any *known placeholder signature* survived.  A blanket
    # "<?" check is wrong here: the preserved JS legitimately contains
    # "<?php" inside string literals (the legacy self-updater writes a
    # small PHP snippet at runtime), including inside strings that
    # contain "</script>", which also makes regex-based script stripping
    # unreliable.  So we match the enumerated placeholder signatures.
    leftover = re.search(
        r"<\?(?:php\s+(?:foreach|endforeach|echo)|=\s*"
        r"(?:app_|selagentPromptEditorHtml|h\(|json_encode|APP_|VAPID|"
        r"DEDUP|RETIRE|cronVisual|s4DiskCodeMeta|htmlspecialchars|\$sw))",
        seg,
    )
    if leftover:
        idx = leftover.start()
        raise SystemExit(
            "unconverted PHP placeholder remains near: "
            f"{seg[max(0, idx-80):idx+120]!r}"
        )
    if not seg.rstrip().endswith("</html>"):
        raise SystemExit("template does not end with </html>")

    comment = (
        "<!-- Node port: HTML/CSS/JS preserved verbatim from scraper4.php "
        f"v{version} (branch arena/5492d2fa-new). PHP placeholders were "
        "replaced by tools/extract-legacy-ui.py; see MIGRATION.md. -->\n"
    )
    seg = seg.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + comment, 1)

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(seg, encoding="utf-8")

    theme_data = Path(args.theme_data)
    theme_data.parent.mkdir(parents=True, exist_ok=True)
    theme_data.write_text(
        "// Generated by tools/extract-legacy-ui.py from scraper4.php "
        f"v{version} — do not edit by hand.\n"
        "export const THEMES = "
        + json.dumps(themes, ensure_ascii=False, indent=2)
        + ";\n\nexport const BASE_COLORS = "
        + json.dumps(base_colors, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {out} ({len(seg.encode('utf-8'))} bytes, v{version})")
    print(f"wrote {theme_data} ({len(themes)} themes, {len(base_colors)} base colors)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
