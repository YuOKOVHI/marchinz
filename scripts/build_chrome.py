#!/usr/bin/env python3
"""/shows/ のヘッダーとフッターを、本体(index.html)と同じ物にする。
index.html の該当部分と、styles.css / marchinz-brushup.css のうち該当するきまりだけを抜き出して、
shows/index.html の印の間と shows/chrome.css に書く。本体のヘッダー・フッター・版番を変えたら作り直す。
実行: python3 scripts/build_chrome.py
"""
import json, os, re

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/"
rd = lambda p: open(R + p, encoding="utf-8").read()
WANT = re.compile(r"\.(site-(brand|logo|nav|mobile|db-entry|footer)|mz-footer|footer-|x-logo|mz-tabbar|mz-ui-icon)|mz-mobile-drawer-open")
SKIP = re.compile(r"mz-inapp|mz-admin|--ugc|--admin|data-page=|mz-footer-version-legacy")


def block(html, start, end):
    i = html.index(start)
    return html[i:html.index(end, i) + len(end)]


def rules(css):
    """一番外側の「前置き{中身}」を順に返す。"""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    i = 0
    while True:
        j = css.find("{", i)
        if j < 0:
            return
        head = css[i:j].strip()
        head = head.split(";")[-1].strip()  # @import などの行を除く
        d, k = 1, j + 1
        while d:
            d += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        yield head, css[j + 1:k - 1]
        i = k


def pick(css):
    out = []
    for head, body in rules(css):
        if head.startswith("@media") or head.startswith("@supports"):
            inner = pick(body)
            if inner:
                out.append("%s{%s}" % (head, inner))
        elif head.startswith("@"):
            continue
        elif head == ":root":
            # 本体の色などの変数は、このページの同じ名前の変数とぶつかるので、枠の中だけに置く
            out.append(".mzc{%s}" % " ".join(body.split()))
        else:
            sel = [s.strip() for s in head.split(",") if WANT.search(s) and not SKIP.search(s)]
            if sel:
                out.append("%s{%s}" % (",".join(sel), " ".join(body.split())))
    return "".join(out)


def order(h):
    """メニューの並び。本体は marchinz-usertype-ui.js が表示の時に並べ替えるので、その初期値(fan)の順で書き出す"""
    want = json.loads(re.search(r"NAV_ORDER = \{\s*fan:\s*(\[.*?\])", rd("marchinz-usertype-ui.js"))[1])
    pat = r'<div class="site-mobile-drawer-nav-sub".*?</div>|<a\b.*?</a\s*>'
    page = lambda s: (re.search(r'data-page="([^"]+)"', s) or ["", ""])[1]
    i = h.index('<nav class="site-mobile-drawer-nav"') if "site-mobile-drawer-nav" in h else 0
    links = [m[0] for m in re.finditer(pat, h[i:], flags=re.S) if page(m[0])]
    it = iter(sorted(links, key=lambda s: want.index(page(s)) if page(s) in want else 99))
    return h[:i] + re.sub(pat, lambda m: next(it) if page(m[0]) else m[0], h[i:], flags=re.S)


def local(h):
    h = h.replace('href="#', 'href="/#').replace('src="logo/', 'src="/logo/').replace('src="images/', 'src="/images/')
    return re.sub(r"<!--.*?-->", "", h, flags=re.S)


def main():
    html = rd("index.html")
    head = block(html, '<header class="site-brand"', "</header>")
    nav = block(html, '<nav class="site-nav"', "</nav>")
    drawer = block(html, '<div id="site-mobile-drawer"', '<div id="mz-profile-dialog"').rsplit('<div id="mz-profile-dialog"', 1)[0]
    foot = block(html, '<footer class="site-footer">', "</footer>")
    tabbar = block(html, '<nav class="mz-tabbar"', "</nav>")
    # ログイン中の表示・管理者用の項目は、このページでは使わない
    head = re.sub(r'\s*<div class="site-brand-user-area".*?(?=\s*<p id="site-brand-firebase-hint")', "", head, flags=re.S)
    head = re.sub(r'\s*<p id="site-brand-firebase-hint".*?</p>', "", head, flags=re.S)
    head = head.replace('<h1 class="site-logo-heading">', '<div class="site-logo-heading">').replace("</h1>", "</div>")
    nav = re.sub(r'\s*<a\b[^>]*data-admin-only="true".*?</a\s*>', "", nav, flags=re.S)
    nav = nav.replace(" site-nav-link-active", "")
    drawer = re.sub(r'\s*<a\b[^>]*data-admin-only="true".*?</a\s*>', "", drawer, flags=re.S)
    drawer = re.sub(r'\s*<div id="site-mobile-drawer-user".*?(?=\s*<div class="site-mobile-drawer-divider")', "", drawer, flags=re.S)
    ver = re.search(r'data-mz-version="([\d.]+)"', html)[1]
    beta = " (Beta)" if 'data-mz-channel="beta"' in html else ""
    foot = re.sub(r"\s*<script>.*?</script>", "", foot, flags=re.S)
    foot = foot.replace('<span class="footer-app-ver" id="mz-footer-version" lang="en"></span>', '<span class="footer-app-ver" id="mz-footer-version" lang="en">ver %s%s</span>' % (ver, beta))
    foot = foot.replace('<p class="footer-copy">', '<p class="footer-note">機械によるデータの取得を禁じます。</p>\n      <p class="footer-copy">')
    assert "footer-note" in foot and 'id="site-mobile-nav-toggle"' in head and "data-admin-only" not in nav + drawer

    part = [head, nav, drawer, foot, tabbar]
    if 'data-mz-videos="off"' in html:  # 本体で隠している「大会動画」への入口は、ここにも出さない
        part = [re.sub(r'\s*<a\b[^>]*href="#videos"[^>]*>.*?</a\s*>', "", h, flags=re.S) for h in part]
    head, nav, drawer, foot, tabbar = part
    nav, drawer = order(nav), order(drawer)
    here = lambda h: h.replace('<a href="/shows/"', '<a href="/shows/" aria-current="page"')
    head, drawer = here(head), here(drawer)
    page = rd("shows/index.html")
    for name, part in (("head", head + "\n" + nav + "\n" + drawer.rstrip()), ("foot", foot + "\n" + tabbar)):
        a, b = "<!--chrome:%s-->" % name, "<!--/chrome:%s-->" % name
        i, j = page.index(a) + len(a), page.index(b)
        page = page[:i] + '\n<div class="mzc">' + local(part) + "</div>\n" + page[j:]
    css = "".join(pick(rd(f)) for f in ("styles.css", "marchinz-brushup.css", "shows/team.css"))
    own = (# 本体の body が決めている文字の色と書体(このページの body は白い字なので、枠の中で戻す)
           ".mzc{display:contents;color:var(--text);font-size:16px;font-family:var(--mz-font);line-height:1.5;letter-spacing:.01em}"
           ".mzc .site-db-entry[aria-current]::before{box-shadow:inset 0 0 0 2px #0f2138}"
           ".mzc .footer-note{margin:18px 0 0;text-align:center;font-size:12px;color:rgba(255,255,255,.55)}"
           # 本体は下が明るい地なので半透明。このページは下が紺なので、透けて灰色にならないよう塗る
           ".mzc .site-brand{background:var(--logo-canvas)}.mzc .site-nav,.mzc .mz-tabbar{background:#fff}"
           "body.mz-mobile-drawer-open{overflow:hidden}@media(max-width:768px){body{padding-bottom:calc(var(--mz-tabbar-h,3.6rem) + env(safe-area-inset-bottom,0px))}}")
    with open(R + "shows/chrome.css", "w", encoding="utf-8") as f:
        f.write("/* scripts/build_chrome.py が作る。手で直さない */\n" + css + own + "\n")
    with open(R + "shows/index.html", "w", encoding="utf-8") as f:
        f.write(page)
    print("ヘッダーとフッター ver %s / chrome.css %d 文字" % (ver, len(css)))


if __name__ == "__main__":
    main()
