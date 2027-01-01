#!/usr/bin/env python3
"""共有リンクのカードの表(cards/0〜63.json)を作る。値は [タイトル, 説明, 絵(動画ID か 画像のURL)]。
動画・団体・大会の言葉と絵は、サイトを実際に開いて同じ部品(MZShow)から取る。動画やショウDBを足したら作り直す。
実行: ~/.ai-runtime/venvs/marchinz-ci-check/bin/python scripts/build_cards.py
"""
import functools, http.server, json, os, re, threading
from playwright.sync_api import sync_playwright

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


def shard(key):
    h, b = 0, key.encode("utf-16-le")
    for i in range(0, len(b), 2):
        h = (h * 31 + int.from_bytes(b[i:i + 2], "little")) & 0xFFFFFFFF
    return h % 64


JS = """async () => {
  const S = MZShow, MZ = S.build(), E = S.evs(), out = {};
  const day = d => d ? d.replace(/-/g, ".") : "";
  const ms = new Set();
  MZ.rows.forEach(r => { ms.add(S.mid(r)); ms.add(r.vid); });
  for (const m of ms) {
    const c = S.cardOf(m);
    if (c) out["m:" + m] = [c.name, [c.ev || "マーチング動画", day(c.date)].filter(Boolean).join(" ・ "), c.vid];
  }
  for (const id in MZ.teams) {
    const t = MZ.teams[id], h = S.hero(t.rows), n = t.rows.slice().sort((a, b) => a.date < b.date ? 1 : -1);
    out["o:" + id] = [t.name, t.name + "のショウ動画 " + t.rows.length + "本", h ? h.big : n[0].vid];
  }
  for (const name in E) {
    const rs = E[name].rows; if (!rs.length) continue;
    const live = rs.filter(r => r.k !== "v")[0], h = live ? null : S.hero(rs);
    out["v:" + name] = [name, name + "のショウ動画 " + rs.length + "本", live ? live.vid : h ? h.big : rs[0].vid];
  }
  /* 前に配った、分かれた団体IDのリンク */
  const byKey = {}; MZ.rows.forEach(r => byKey[r.vid + "@" + r.t] = r.tid);
  return { out, byKey };
}"""


def about(e):
    """大会の説明。実際にある物だけを書く"""
    has = ["動画 %d本" % e["m"]] if e["m"] else []
    has += ["%d演技の記録" % e["k"]] if e["k"] else [e["x"] or "開催の記録"]
    return " ・ ".join([e["d"].replace("-", ".") or e["y"] + "年度"] + has)


def main():
    srv = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=R))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        c = b.new_context()
        # 手元の一覧だけを使う(裏の更新で古い一覧に戻さない)
        c.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda r: r.abort())
        pg = c.new_page()
        pg.goto("http://127.0.0.1:%d/?m=zPrYC0efNLk#videos" % srv.server_port)
        pg.wait_for_function("window.MZShow && MZShow.ready() && MZShow.cardOf && MZShow.hero && window.SHOW_READY !== false", timeout=120000)
        pg.wait_for_selector("#mz-team .al-i h2", timeout=120000)
        pg.wait_for_timeout(1500)
        res = pg.evaluate(JS)
        b.close()
    srv.shutdown()
    cards = res["out"]
    for r in json.load(open(R + "/data.json", encoding="utf-8"))["rows"]:
        m = re.search(r"(?:[?&]v=|youtu\.be/|/live/|/embed/|/shorts/)([\w-]{11})", r.get("URL", ""))
        if not m or not r.get("団体ID") or "o:" + r["団体ID"] in cards:
            continue
        t = re.search(r"[?&]t=(\d+)", r["URL"])
        main_id = res["byKey"].get("%s@%d" % (m[1], int(t[1]) if t else 0))
        if "o:%s" % main_id in cards:
            cards["o:" + r["団体ID"]] = cards["o:%s" % main_id]

    # ショウのデータベース(/shows/ の共有ボタンと同じ言葉)
    db = json.loads(re.search(r"window\.DB=(.*);\n", open(R + "/shows/db.js", encoding="utf-8").read())[1])
    ev_pic = {}
    for y in db["yv"]:
        for s in json.load(open(R + "/shows/y/%s.json" % y, encoding="utf-8")):
            e, vid = db["e"][s["e"]], s["l"][0][0] if s.get("l") else ""
            if vid:
                ev_pic.setdefault(s["e"], vid)
            title = s["t"] + ("「%s」" % s["w"] if s.get("w") else "") + " " + e["n"]
            cards["s:%s-%s" % (s["e"], s["id"])] = [title, " ・ ".join(x for x in (s.get("d", "").replace("-", ".") or e["y"] + "年度", "・".join(w for w, x in (("動画", vid), ("得点", s.get("s")), ("使用曲", s.get("m"))) if x)) if x), vid]
    for eid, e in db["e"].items():
        cards["e:" + eid] = [e["n"], about(e), ev_pic.get(eid, "")]

    os.makedirs(R + "/cards", exist_ok=True)
    parts = [{} for _ in range(64)]
    for k in sorted(cards):
        parts[shard(k)][k] = cards[k]
    for i, d in enumerate(parts):
        with open(R + "/cards/%d.json" % i, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    n = {}
    for k in cards:
        n[k[0]] = n.get(k[0], 0) + 1
    assert n["m"] > 2000 and n["o"] > 300 and n["v"] > 50 and n["s"] > 8000 and n["e"] > 200, n
    print("カード", n, "絵なし", sum(not v[2] for v in cards.values()))


if __name__ == "__main__":
    main()
