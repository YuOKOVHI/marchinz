#!/usr/bin/env python3
"""5大会の公式ページから開催日・会場を読み、前回から変わった分だけを知らせる(2027-01-01 優さん指示)。

    高崎マーチングフェスティバル / DCJ / マーチング祭・スリークロス / M協(全国・支部別10ページ) / マーチング・イン・オカヤマ

流れ:
    check  公式ページを読む → schedule/events.json と比べる → 違いを Issue にする(何も書き換えない)
    apply  優さんが Issue に「承認」と書いた分だけ schedule/events.json に入れる

決まり:
  ・使うのは主催者の公式ページと岡山市のページだけ。二次情報サイトは照合にも使わない(優さん決定 2027-01-01)
  ・有料のAPI・AIは使わない。標準ライブラリだけで動く
  ・ページから消えた・読めないだけでは「中止」にしない。前の値も消さない
  ・承認の時はページを読み直し、Issueに出した内容と同じ時だけ入れる(Issueの文面の値は使わない)

終了コード: 0=調べられた(弾かれた日も含む) / 2=ページの作りが変わって読めない
"""
import argparse
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
STORE = os.path.join(ROOT, "schedule", "events.json")
BODY = os.path.join(ROOT, "schedule-update-issue.md")
UA = "Mozilla/5.0 (compatible; schedule-check/1.0)"
WEEK = "月火水木金土日"
JST = dt.timezone(dt.timedelta(hours=9))
FIELDS = ("大会名", "開始日", "終了日", "会場", "状態")
JMBA = "https://www.japan-mba.org/"
BRANCH = {6: "北海道", 7: "東北", 8: "関東", 9: "北陸", 10: "東海", 11: "関西", 12: "中国", 13: "四国", 14: "九州", 15: "沖縄"}
PREFS = set("北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 山梨県 新潟県 長野県 岐阜県 静岡県 愛知県 三重県 富山県 石川県 福井県 京都府 滋賀県 大阪府 兵庫県 奈良県 和歌山県 岡山県 広島県 鳥取県 島根県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split())
NOT_EVENT = re.compile("打合会|総会|講習|検定|研修|ワークショップ|セミナー|キャンプ|クリニック|理事会|会議|説明会|合宿|練習会|体験会|レッスン|認定|打ち?合わせ|指導者")


class Blocked(Exception):
    """今日は届かなかった・断られただけ。明日また試すので赤くしない"""


class Broken(Exception):
    """ページは返ったのに日程を読めない = 作りが変わった。赤くする"""


# ── 読む ──
def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ja"})
    for i in range(2):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                time.sleep(1)
                return r.read(5_000_000).decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                raise Broken("ページが無い(HTTP %d) %s" % (e.code, url))
            if e.code in (401, 403, 429):  # 断られたら押し返さない
                raise Blocked("断られた(HTTP %d) %s" % (e.code, url))
            err = "HTTP %d" % e.code
        except (OSError, ValueError) as e:
            err = type(e).__name__
        time.sleep(5)
    raise Blocked("%s %s" % (err, url))


def lines(body):
    body = re.sub(r"<!--.*?-->|<(script|style)\b.*?</\1>", "", body, flags=re.S | re.I)
    body = re.sub(r"</?(br|p|div|li|h\d|td|tr|dd|dt|span|section|article|a)\b[^>]*>", "\n", body, flags=re.I)
    t = unicodedata.normalize("NFKC", html.unescape(re.sub(r"<[^>]+>", "", body)))
    t = re.sub("[​-‏‪-‮⁦-⁩﻿]", "", t)
    return [q for q in (re.sub(r"\s+", " ", l).strip() for l in t.split("\n")) if q]


def day(y, m, d):
    try:
        return dt.date(int(y), int(m), int(d))
    except ValueError:
        return None


def fiscal(d):
    return d.year if d.month >= 4 else d.year - 1


def norm(name):
    s = unicodedata.normalize("NFKC", name).lower()
    return re.sub(r"第\d+回|(?:19|20)\d\d年?度?|令和\d+年度?|[^\wぁ-んァ-ヶ一-龠]", "", s)


def event(src, name, days, venue, url, region="", status="予定", weekdays=(), year=None):
    """1開催。keyは日付や会場が変わっても変わらない(系列+地域+年度+回次を抜いた名前)"""
    days = sorted(days)
    warn = ["%sは公式の表記が「%s」、暦では「%s」" % (d, w, WEEK[d.weekday()]) for d, w in weekdays if w != WEEK[d.weekday()]]
    name = re.sub(r"\s+", " ", name).strip()[:120]
    v = "" if venue in ("未定", "調整中") else re.sub(r"\s+", " ", venue).strip()[:120]
    return {"key": "|".join((src, region, str(year or fiscal(days[0])), norm(name))), "系列": src, "地域": region,
            "大会名": name, "開始日": days[0].isoformat(), "終了日": days[-1].isoformat(), "会場": v, "状態": status,
            "出典": url, "注意": " / ".join(warn)}


def jp_days(text, year):
    """「2026年12月19日(土)・20日(日)」「8月21日(金)~23日」→ 日付と(日付,曜日)"""
    m = re.search(r"(?:(20\d\d)年)?\s*(\d{1,2})月(\d{1,2})日", text)
    if not m:
        return [], []
    y, mo, end = int(m[1] or year), int(m[2]), m.end()
    first = day(y, mo, m[3])
    if not first:
        return [], []
    out, wk = [first], []
    w = re.match(r"\s*\((?:祝・)?([%s])" % WEEK, text[end:])
    if w:
        wk.append((first, w[1]))
    for r in re.finditer(r"[・~〜\-]\s*(?:(\d{1,2})月)?(\d{1,2})日(?:\s*\(([%s]))?" % WEEK, text[end:end + 30]):
        d = day(y, r[1] or mo, r[2])
        if d and 0 < (d - first).days < 60:
            out.append(d)
            if r[3]:
                wk.append((d, r[3]))
    return out, wk


# ── 大会ごとの読み取り(本文の行 → 開催の一覧) ──
def parse_takasaki(L, today):
    """トップの「10.17 SAT・18 SUN 高崎アリーナ／…」。年が書かれていないので曜日が合う年を採る"""
    en = dict(zip("MON TUE WED THU FRI SAT SUN".split(), range(7)))
    for l in L:
        m = re.match(r"(\d{1,2})\.(\d{1,2})\s*(%s)\s*[・,]\s*(\d{1,2})\s*(%s)\s*(.*)" % (("|".join(en),) * 2), l)
        if not m:
            continue
        for y in (today.year, today.year + 1, today.year - 1):
            a, b = day(y, m[1], m[2]), day(y, m[1], m[4])
            if a and b and a.weekday() == en[m[3]] and b.weekday() == en[m[5]]:
                return [event("高崎マーチングフェスティバル", "高崎マーチングフェスティバル", [a, b], m[6], TK, year=y)]
    return []


def parse_dcj(L, today):
    out, y = [], 0
    for i, l in enumerate(L):
        m = re.search(r"(20\d\d)年度\s*スケジュール", l)
        if m:
            y = int(m[1])
            continue
        m = re.match(r"((?:20\d\d年)?\d{1,2}月\d{1,2}日.*?\)?)\s*([A-Z&][A-Z&/ ]{3,}?)\s*会場\s*[::]\s*(.+)", l)
        if y and m:
            ds, wk = jp_days(m[1], y)
            if ds:
                st = "中止" if "中止" in m[3] else "延期" if "延期" in m[3] else "予定"
                out.append(event("DCJ", m[2], ds, re.sub(r"[((【].*?(中止|延期).*", "", m[3]), DCJ, status=st, weekdays=wk, year=y))
    return out


CARD = re.compile(r"(\d\d)\.(\d\d)(?:\s*[–\-~〜]\s*(\d\d))?\s*([%s])" % WEEK)
AREA = r"(?:北海道|東北|関東|北陸|甲信越|中部|東海|関西|近畿|中国|四国|九州|沖縄)"


def parse_matsuri(L, today, src, url, final_next_year):
    """祭AJCSは「日付/大会名/会場/地区/県/市」、スリークロスは地区の行の1つ前が会場"""
    y = next((int(m[1]) for m in (re.search(r"(20\d\d) Season", l) for l in L) if m), 0)
    out = {}
    for i, l in enumerate(L):
        m = CARD.match(l)
        if not (y and m) or i + 2 >= len(L):
            continue
        yy = y + (1 if final_next_year and int(m[1]) < 4 else 0)
        a = day(yy, m[1], m[2])
        b = day(yy, m[1], m[3]) if m[3] else a
        if not a or not b:
            continue
        name, box = L[i + 1], []
        for q in L[i + 2:i + 9]:
            if CARD.match(q):
                break
            box.append(q)
        hit = next((k for k, q in enumerate(box) if re.match(r"(?:.*/)?%s(?:/|$)" % AREA, q)), None)
        if hit is None:
            continue
        ven = re.split(r"/%s(?:/|$)" % AREA, box[hit])[0] if not re.match(AREA + "(/|$)", box[hit]) else (box[hit - 1] if hit else "")
        name = re.sub(r"(?<=[^\s])Div\.[\d\-]+$", "", name).strip()
        name = re.sub(r"\b(FINAL) \1$", r"\1", name)
        near = " ".join([l, name] + box[:hit + 2])
        st = "中止" if "中止" in near else "延期" if "延期" in near else "予定"
        e = event(src, name, [a, b], ven, url, status=st, weekdays=[(a, m[4])], year=y)
        out.setdefault(e["key"], e)
    return list(out.values())


def parse_jmba_nat(L, today):
    y = next((int(m[1]) for m in (re.match(r"(20\d\d)年度.*事業予定", l) for l in L) if m), 0)
    out = []
    for i, l in enumerate(L):
        if not (y and i and l.startswith("開催日")):
            continue
        name = L[i - 1]
        if NOT_EVENT.search(name) or "大会" not in name:
            continue
        ds, wk = jp_days(l, y)
        ven = next((re.sub(r"^会場\s*:\s*", "", q) for q in L[i + 1:i + 3] if q.startswith("会場")), "")
        if ds:
            out.append(event("M協 全国", name, ds, ven, JNAT, status="中止" if "中止" in name + l else "延期" if "延期" in name + l else "予定", weekdays=wk, year=y))
    return out


def parse_branch(L, today, branch, url):
    """「大会名 → 日付 → 会場」の並び。日付が「－」「9月中旬」の予定は、日が決まるまで候補にしない"""
    is_day = re.compile(r"\d+月\d+日").match
    vague = re.compile(r"[-―ー－]|\d+月[上中下]旬|未定|調整中")
    M, k = [], 0
    while k < len(L):
        if k + 1 < len(L) and vague.fullmatch(L[k + 1]) and not is_day(L[k]):
            k += 3
            continue
        M.append(L[k])
        k += 1
    L, reg, y, out, i = M, branch + "支部", 0, [], 0
    head = lambda q: q in PREFS or re.match(r"【20\d\d年】", q) or re.fullmatch(r".{2,4}支部", q) or q.startswith("京都府(滋賀県")
    while i < len(L):
        l = L[i]
        if y and l == "協会について":
            break
        m = re.match(r"【(20\d\d)年】", l)
        if m:
            y, i = int(m[1]), i + 1
            continue
        if head(l):
            reg, i = ("京都府" if l.startswith("京都府") else l), i + 1
            continue
        if not y or is_day(l):
            i += 1
            continue
        j, names = i + 1, [l]
        while j < len(L) and not is_day(L[j]) and j - i < 4 and not head(L[j]):
            names.append(L[j])
            j += 1
        if j >= len(L) or not is_day(L[j]):
            i += 1
            continue
        ds, wk = [], []
        while j < len(L) and is_day(L[j]):
            a, b = jp_days(L[j], y)
            ds, wk, j = ds + a, wk + b, j + 1
        ven = L[j] if j < len(L) and not head(L[j]) and not (j + 1 < len(L) and is_day(L[j + 1])) else ""
        name = " ".join(names)
        if ds and not NOT_EVENT.search(name):
            st = "中止" if "中止" in name + ven else "延期" if "延期" in name + ven else "予定"
            out.append(event("M協 地方・都道府県", name, ds, ven, url, region=reg, status=st, weekdays=wk))
        i = j + (1 if ven else 0)
    return out


def parse_okayama(L, today, url):
    """「マーチング」と同じ行にある日付か、日付だけの行だけを採る。前年度より古い概要は捨てる"""
    ds, wk = [], []
    for l in L:
        l = re.sub(r"令和(\d{1,2})年", lambda m: "%d年" % (2018 + int(m[1])), l)
        m = re.search(r"20\d\d年\s*\d{1,2}月\d{1,2}日", l)
        if not m or not ("マーチング" in l or re.fullmatch(r"20\d\d年\d{1,2}月\d{1,2}日\s*\([%s]曜日\)" % WEEK, l)):
            continue
        a, b = jp_days(l[m.start():].replace("及び", "・"), 0)
        if a and fiscal(a[0]) >= fiscal(today):
            ds, wk = ds + a, wk + b
    out = []
    for y in sorted({fiscal(d) for d in ds}):
        out.append(event("マーチング・イン・オカヤマ", "マーチング・イン・オカヤマ", [d for d in ds if fiscal(d) == y], "", url, weekdays=[w for w in wk if fiscal(w[0]) == y], year=y))
    return out


TK = "https://takasakimarching.com/"
DCJ = "https://dcjpn.org/ja/schedule/"
AJCS, MIX3 = "https://marching-matsuri.com/ajcs/", "https://marching-matsuri.com/mix3/"
JNAT = JMBA + "page237258.html"
OKA = ("https://www.marching-in-okayama.org/", "https://www.city.okayama.jp/kyoudou/0000085402.html")


def pages():
    """(系列, URL, 読み方, 0件でも異常としないか)"""
    P = [("高崎マーチングフェスティバル", TK, parse_takasaki, False),
         ("DCJ", DCJ, parse_dcj, False),
         ("マーチング祭", AJCS, lambda L, t: parse_matsuri(L, t, "マーチング祭", AJCS, True), False),
         ("スリークロス", MIX3, lambda L, t: parse_matsuri(L, t, "スリークロス", MIX3, False), False),
         ("M協 全国", JNAT, parse_jmba_nat, False)]
    for n, b in BRANCH.items():
        u = JMBA + "page2845%02d.html" % n
        P.append(("M協 地方・都道府県", u, lambda L, t, b=b, u=u: parse_branch(L, t, b, u), False))
    # 岡山は、次の回の発表前だと今年度以降の日付が無いのがふつう
    P += [("マーチング・イン・オカヤマ", u, lambda L, t, u=u: parse_okayama(L, t, u), True) for u in OKA]
    return P


def due(series, known, today):
    """月曜は全部。ほかの日は、開催の30日前〜翌日の大会がある系列だけ"""
    if today.weekday() == 0:
        return True
    return any(e["系列"] == series and dt.date.fromisoformat(e["開始日"]) - dt.timedelta(30) <= today <= dt.date.fromisoformat(e["終了日"]) + dt.timedelta(1) for e in known.values())


def collect(today, known, everything=True, get=fetch):
    found, blocked, broken, done = {}, [], [], []
    for series, url, parse, empty_ok in pages():
        if not everything and not due(series, known, today):
            continue
        try:
            L = lines(get(url))
            ev = parse(L, today)
            before = [e for e in known.values() if e["出典"] == url and e["終了日"] >= today.isoformat()]
            if not ev and not empty_ok:
                raise Broken("日程を1件も読めない")
            if len(before) >= 4 and len(ev) * 2 < len(before):
                raise Broken("前回%d件に対し%d件しか読めない" % (len(before), len(ev)))
            names = {}
            for e in ev:  # 同じページに同じ名前の別の日があれば、消さずに2件目として残す
                n = names[e["key"]] = names.get(e["key"], 0) + 1
                if n > 1:
                    e["key"] += "|%d" % n
                found.setdefault(e["key"], e)
            done.append((series, url, len(ev)))
        except Blocked as e:
            blocked.append((series, url, str(e)))
        except Broken as e:
            broken.append((series, url, str(e)))
    return found, blocked, broken, done


def uid(kind, e):
    return hashlib.sha256(json.dumps([kind, e["key"]] + [e[f] for f in FIELDS], ensure_ascii=False).encode()).hexdigest()[:10]


def diff(known, found, rejected=()):
    out = []
    for k, e in found.items():
        old = known.get(k)
        if not old:
            c = {"種類": "追加", "前": None, "後": e}
        else:
            ch = [f for f in FIELDS if old[f] != e[f] and (e[f] or f != "会場")]  # 会場が空になっただけなら前の値を残す
            if not ch:
                continue
            e = dict(e, 会場=e["会場"] or old["会場"])
            c = {"種類": "中止" if "状態" in ch and e["状態"] == "中止" else "変更", "前": old, "後": e, "項目": ch}
        c["id"] = uid(c["種類"], e)
        if c["id"] not in rejected:
            out.append(c)
    return sorted(out, key=lambda c: (c["後"]["系列"], c["後"]["開始日"], c["後"]["key"]))


# ── 知らせる ──
def md(s):
    """公式ページの文字をIssueに書くための無害化(通知・リンク・表の崩れを防ぐ)"""
    return re.sub(r"([\\`*_{}\[\]<>|#!~])", r"\\\1", str(s)).replace("@", "@​").replace("://", ":​//")


def span(e):
    return e["開始日"] if e["開始日"] == e["終了日"] else e["開始日"] + "〜" + e["終了日"]


def issue_body(cs):
    L = ["公式ページの日程が、記録と違っていました。**まだ何も書き換えていません。**", "",
         "このIssueに、次のどれかをコメントしてください。", "",
         "- `承認` … 全部入れる", "- `承認 1 3` … 1番と3番だけ入れる", "- `見送り 2` … 2番は入れず、同じ内容では二度と知らせない", ""]
    for n, c in enumerate(cs, 1):
        e, o = c["後"], c["前"]
        L.append("### No.%d %s|%s %s" % (n, c["種類"], md(e["地域"] or e["系列"]), md(e["大会名"])))
        if o:
            L += ["- %s: %s → **%s**" % (f, md(o[f] or "未定"), md(e[f] or "未定")) for f in c["項目"]]
        else:
            L += ["- 日付: **%s**" % span(e), "- 会場: %s" % md(e["会場"] or "未定")] + (["- 状態: **%s**" % md(e["状態"])] if e["状態"] != "予定" else [])
        if e["注意"]:
            L.append("- ⚠ 曜日が合いません: %s" % md(e["注意"]))
        L += ["- 出典: %s" % e["出典"], "<!-- id:%d:%s -->" % (n, c["id"]), ""]
    return "\n".join(L)


def ids_in(body):
    return {int(n): i for n, i in re.findall(r"<!-- id:(\d+):([0-9a-f]{10}) -->", body or "")}


def command(comment):
    """「承認」「承認 1 3」「見送り 2」だけを受け付ける。ほかの文は None"""
    t = unicodedata.normalize("NFKC", comment or "").strip()
    m = re.fullmatch(r"(承認|見送り)((?:[\s,、]*(?:No\.)?\d{1,3})*)\s*", t)
    return (m[1], [int(n) for n in re.findall(r"\d+", m[2])]) if m else None


# ── 保存 ──
def load():
    with open(STORE, encoding="utf-8") as f:
        d = json.load(f)
    return {e["key"]: e for e in d["events"]}, d.get("見送り", []), d


def save(known, rejected, today):
    d = {"説明": "公式ページから読み、承認された大会日程。check_schedule_updates.py が管理する(手で直さない)",
         "更新日": today.isoformat(), "見送り": sorted(set(rejected)),
         "events": sorted(known.values(), key=lambda e: (e["系列"], e["開始日"], e["key"]))}
    tmp = STORE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, STORE)


def out(k, v):
    p = os.environ.get("GITHUB_OUTPUT")
    if p:
        with open(p, "a", encoding="utf-8") as f:
            f.write("%s=%s\n" % (k, v))


def apply(body, comment, known, rejected, found, today):
    """承認された番号だけを反映する。読み直した内容がIssueの時と違う番号は入れない"""
    cmd = command(comment)
    if not cmd:
        return None
    act, nums = cmd
    table = ids_in(body)
    if act == "見送り" and not nums:
        nums = sorted(table)
    now = {c["id"]: c for c in diff(known, found)}
    msg, n = [], 0
    for k in nums or sorted(table):
        i = table.get(k)
        if not i:
            msg.append("No.%d: この番号はありません" % k)
        elif act == "見送り":
            rejected.append(i)
            n += 1
            msg.append("No.%d: 見送りました" % k)
        elif i in now:
            e = dict(now[i]["後"], 承認日=today.isoformat())
            if now[i]["前"]:
                p = now[i]["前"]
                e["前の値"] = p.get("前の値", []) + [{f: p[f] for f in FIELDS} | {"〜": today.isoformat()}]
            known[e["key"]] = e
            n += 1
            msg.append("No.%d: 入れました(%s %s)" % (k, md(e["大会名"]), span(e)))
        elif i in {uid(t, e) for e in known.values() for t in ("追加", "変更", "中止")}:
            msg.append("No.%d: すでに入っています" % k)
        else:
            msg.append("No.%d: 入れていません。公式ページの内容がIssueの時から変わったか、今は読めません。変わっていれば次の見回りで知らせます" % k)
    return n, "\n".join("- " + m for m in msg)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["check", "apply", "init"])
    p.add_argument("--auto", action="store_true", help="曜日と開催日から、今日読む大会を決める")
    a = p.parse_args()
    today = dt.datetime.now(JST).date()
    if a.mode == "init":
        if os.path.exists(STORE):
            sys.exit("すでに schedule/events.json があります")
        found, bl, br, done = collect(today, {})
        if bl or br:
            sys.exit("読めないページがあるため作りません: %s" % (bl + br))
        save(found, [], today)
        print(len(found), "件")
        return 0
    known, rejected, _ = load()
    found, blocked, broken, done = collect(today, known, everything=not a.auto)
    for s, u, n in done:
        print("読めた   %s %d件 %s" % (s, n, u))
    for s, u, m in blocked:
        print("::warning::今日は読めなかった %s: %s" % (s, m))
    for s, u, m in broken:
        print("::error::作りが変わった可能性 %s: %s %s" % (s, m, u))
    if a.mode == "apply":
        r = apply(os.environ.get("ISSUE_BODY", ""), os.environ.get("COMMENT", ""), known, rejected, found, today)
        if r is None:
            out("handled", "false")
            print("承認・見送りのコメントではありません")
            return 0
        n, msg = r
        if n:
            save(known, rejected, today)
        with open(BODY, "w", encoding="utf-8") as f:
            f.write(msg + "\n")
        out("handled", "true")
        out("changed", "true" if n else "false")
        # 番号なしで全部片付いた時だけ、Issueを閉じる
        out("close", "true" if n and n == len(ids_in(os.environ.get("ISSUE_BODY", ""))) else "false")
        print(msg)
        return 0
    # すでに開いているIssueに載っている分は重ねて知らせない
    seen = set(re.findall(r"<!-- id:\d+:([0-9a-f]{10}) -->", os.environ.get("OPEN_ISSUES", "")))
    cs = [c for c in diff(known, found, rejected) if c["id"] not in seen][:50]
    for k, e in known.items():
        if e["終了日"] >= today.isoformat() and k not in found and e["出典"] in {u for _, u, _ in done}:
            print("::notice::ページから消えた(記録はそのまま): %s %s" % (e["大会名"], e["開始日"]))
    print("新しい候補 %d件" % len(cs))
    if cs:
        with open(BODY, "w", encoding="utf-8") as f:
            f.write(issue_body(cs))
        out("title", "大会日程の変更候補 %d件(%s)" % (len(cs), today))
    out("found", "true" if cs else "false")
    return 2 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
