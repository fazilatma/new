#!/usr/bin/env python3
"""Extract the server-rendered access pages from legacy scraper4.php.

Stage-1 extracted the main admin template.  The access subsystem also
renders three small server pages from inside PHP functions
(s4AccessLoginPage, s4AccessMemberWorkspace with its supervisor tab
snippet, and the <?sw=1> service worker heredoc).  Those bodies are
almost entirely literal HTML/JS with a handful of PHP interpolations;
this tool tokenises the echo expressions and rewrites the variables
to {{PLACEHOLDER}} markers so the Node server can render them with
the same escaping the PHP code applies.

Outputs (src/templates/):
  login-page.tpl        {{ERROR}} {{FONT_BOOT}}
  member-workspace.tpl  {{NAME}} {{FONT_BOOT}} {{ATTENDANCE_TAB}}
                        {{VERSION}} {{SHA}}
  attendance-tab.tpl    supervisor-only tab button
  service-worker.tpl    __S4_VERSION__ (substituted at serve time)
  font-boot.tpl         the default app_font_boot() chunk, taken from
                        the already-extracted public/index.html

The vendor workspace (s4AccessVendorWorkspace) is NOT extracted: it
belongs to the Basalam vendor-outreach stage of the migration.

Usage: python3 tools/extract-access-templates.py [path-to-scraper4.php]
"""

import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent  # scraper4-node/
DEFAULT_SRC = Path('/tmp/scraper4.php')
OUT_DIR = HERE / 'src' / 'templates'
INDEX_HTML = HERE / 'public' / 'index.html'


def find_function_body(src: str, name: str) -> str:
    start = src.index(f'function {name}')
    # Body ends at the matching closing brace of the function.  These
    # functions are on (almost) one line / simple blocks; a brace count
    # that ignores braces inside strings is enough for locating the
    # echo expression, which is all we tokenise.
    brace = src.index('{', start)
    depth = 0
    i = brace
    in_s = in_d = esc = False
    while i < len(src):
        c = src[i]
        if esc:
            esc = False
        elif in_s:
            if c == '\\':
                esc = True
            elif c == "'":
                in_s = False
        elif in_d:
            if c == '\\':
                esc = True
            elif c == '"':
                in_d = False
        elif c == "'":
            in_s = True
        elif c == '"':
            in_d = True
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                return src[start:i + 1]
        i += 1
    raise ValueError(f'unterminated function {name}')


def parse_single_quoted(text: str, i: int):
    """Parse a PHP single-quoted string at text[i] == \"'\". Returns (value, next_i)."""
    assert text[i] == "'"
    i += 1
    out = []
    while i < len(text):
        c = text[i]
        if c == '\\' and i + 1 < len(text) and text[i + 1] in ("'", '\\'):
            out.append(text[i + 1])
            i += 2
        elif c == "'":
            return ''.join(out), i + 1
        else:
            out.append(c)
            i += 1
    raise ValueError('unterminated single-quoted string')


def parse_double_quoted(text: str, i: int, var_map: dict, unknowns: list):
    """Parse a PHP double-quoted string, resolving $var interpolations."""
    assert text[i] == '"'
    i += 1
    out = []
    escapes = {'n': '\n', 'r': '\r', 't': '\t', 'v': '\v', 'e': '\x1b', 'f': '\f',
               '\\': '\\', '"': '"', '$': '$'}
    while i < len(text):
        c = text[i]
        if c == '\\' and i + 1 < len(text):
            nxt = text[i + 1]
            if nxt in escapes:
                out.append(escapes[nxt])
                i += 2
            else:
                unknowns.append(f'double-quoted escape \\{nxt}')
                out.append('\\' + nxt)
                i += 2
        elif c == '"':
            return ''.join(out), i + 1
        elif c == '$' and i + 1 < len(text) and (text[i + 1].isalpha() or text[i + 1] == '_'):
            j = i + 1
            while j < len(text) and (text[j].isalnum() or text[j] == '_'):
                j += 1
            var = text[i + 1:j]
            out.append(var_map.get(var, f'{{{{UNKNOWN_VAR:{var}}}}}'))
            i = j
        else:
            out.append(c)
            i += 1
    raise ValueError('unterminated double-quoted string')


def echo_template(function_text: str, var_map: dict, unknowns: list) -> str:
    """Tokenise the first top-level `echo <expr>;` in a function body."""
    m = re.search(r'\becho\s+', function_text)
    if not m:
        raise ValueError('no echo found')
    i = m.end()
    parts = []
    while i < len(function_text):
        c = function_text[i]
        if c in ' \t\r\n.':
            i += 1
        elif c == ';':
            break
        elif c == "'":
            value, i = parse_single_quoted(function_text, i)
            parts.append(value)
        elif c == '"':
            value, i = parse_double_quoted(function_text, i, var_map, unknowns)
            parts.append(value)
        elif c == '$':
            j = i + 1
            while j < len(function_text) and (function_text[j].isalnum() or function_text[j] == '_'):
                j += 1
            var = function_text[i + 1:j]
            parts.append(var_map.get(var, f'{{{{UNKNOWN_VAR:{var}}}}}'))
            i = j
        else:
            unknowns.append(f'unexpected token {c!r} at {i}: ...{function_text[i:i+40]!r}')
            i += 1
    return ''.join(parts)


def heredoc(src: str, marker: str) -> str:
    start = src.index(f"<<<'{marker}'")
    body_start = src.index('\n', start) + 1
    end = src.index(f'\n{marker};', body_start)
    return src[body_start:end] + '\n'


def main() -> int:
    src_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    src = src_path.read_text(encoding='utf-8')
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    unknowns = []

    login_fn = find_function_body(src, 's4AccessLoginPage')
    login_tpl = echo_template(login_fn, {
        'err': '{{ERROR}}',
        'fontBoot': '{{FONT_BOOT}}',
    }, unknowns)

    member_fn = find_function_body(src, 's4AccessMemberWorkspace')
    member_tpl = echo_template(member_fn, {
        'name': '{{NAME}}',
        'fontBoot': '{{FONT_BOOT}}',
        'attendanceTab': '{{ATTENDANCE_TAB}}',
        'loadedVer': '{{VERSION}}',
        'loadedSha': '{{SHA}}',
    }, unknowns)

    # Supervisor attendance-tab snippet: the true branch of the ternary.
    tab_match = re.search(r"\$attendanceTab\s*=.*?===\s*'supervisor'\)\s*\?\s*", member_fn, re.S)
    if not tab_match:
        raise ValueError('attendance tab ternary not found')
    tab_text, _ = parse_single_quoted(member_fn, tab_match.end())

    sw_tpl = heredoc(src, 'SWJS')

    index_html = INDEX_HTML.read_text(encoding='utf-8')
    style_at = index_html.index('<style id="appFontVars">')
    fonts_at = index_html.index('window.APP_FONTS')
    script_end = index_html.index('</script>', fonts_at) + len('</script>')
    font_boot = index_html[style_at:script_end]

    outputs = {
        'login-page.tpl': login_tpl,
        'member-workspace.tpl': member_tpl,
        'attendance-tab.tpl': tab_text,
        'service-worker.tpl': sw_tpl,
        'font-boot.tpl': font_boot,
    }
    for name, content in outputs.items():
        (OUT_DIR / name).write_text(content, encoding='utf-8')
        print(f'{name}: {len(content.encode("utf-8"))} bytes')

    php_vars = ['$fontBoot', '$loadedVer', '$loadedSha', '$attendanceTab', '$err', '$name']
    for name, content in outputs.items():
        leftovers = [v for v in php_vars if re.search(re.escape(v) + r'(?![A-Za-z0-9_])', content)]
        unknown_placeholders = re.findall(r'\{\{UNKNOWN_VAR:[^}]+\}\}', content)
        if leftovers or unknown_placeholders:
            print(f'WARNING {name}: leftover PHP vars {leftovers}, unknown placeholders {unknown_placeholders}')
        if '<?' in content:
            print(f'WARNING {name}: contains <?')
        placeholders = sorted(set(re.findall(r'\{\{[A-Z_]+\}\}', content)))
        print(f'  placeholders: {placeholders}')
    if unknowns:
        print('UNKNOWNS:')
        for u in unknowns:
            print(' -', u)
    # sanity: member workspace must start with doctype and login too
    assert login_tpl.startswith('<!doctype html>'), 'login tpl start'
    assert member_tpl.startswith('<!doctype html>'), 'member tpl start'
    assert '<title>ورود به سامانه</title>' in login_tpl
    assert 'S4_LOADED_VERSION="{{VERSION}}"' in member_tpl
    assert 'S4_LOADED_SHA="{{SHA}}"' in member_tpl
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
