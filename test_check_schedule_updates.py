#!/usr/bin/env python3
"""大会日程の見回りの試験。通信はしない(読み取り例は公式ページの並びをまねた短い文)"""
import datetime as dt
import json
import os
import unittest
import check_schedule_updates as c

T = dt.date(2027, 1, 1)


def one(ev):
    return [(e["大会名"], e["開始日"], e["終了日"], e["会場"], e["状態"]) for e in ev]


def ev(name="A大会", day="2027-02-06", ven="甲", st="予定", src="スリークロス", url="u"):
    d = dt.date.fromisoformat(day)
    return c.event(src, name, [d], ven, url, status=st, year=2027)


def body_of(known, found):
    return c.issue_body(c.diff(known, found))


class Parse(unittest.TestCase):
    def test_takasaki_year_from_weekday(self):
        self.assertEqual(one(c.parse_takasaki(["10.17 SAT・18 SUN 高崎アリーナ/中心市街地"], T))[0][1:3], ("2026-10-17", "2026-10-18"))
        self.assertEqual(one(c.parse_takasaki(["10.16 SAT・17 SUN 高崎アリーナ"], T))[0][1:3], ("2027-10-16", "2027-10-17"))

    def test_dcj(self):
        r = c.parse_dcj(["■ 2026年度 スケジュール", "8月30日(日) PREVIEW 会場:公園", "2027年2月21日(日) I&E CONTEST / WGJ 会場:アリーナ"], T)
        self.assertEqual(one(r), [("PREVIEW", "2026-08-30", "2026-08-30", "公園", "予定"), ("I&E CONTEST / WGJ", "2027-02-21", "2027-02-21", "アリーナ", "予定")])
        self.assertEqual({e["key"].split("|")[2] for e in r}, {"2026"})

    def test_ajcs_final_is_next_year(self):
        r = c.parse_matsuri(["2026 Season / リーグ制", "09.26土", "湘南藤沢OPEN", "体育館/関東/神奈川/藤沢市", "01.09–11土~月・祝", "横浜FINAL", "BUNTAI/関東/神奈川/横浜市"], T, "マーチング祭", "u", True)
        self.assertEqual([x[1:4] for x in one(r)], [("2026-09-26", "2026-09-26", "体育館"), ("2027-01-09", "2027-01-11", "BUNTAI")])

    def test_mix3(self):
        L = ["2027 Season / Indoor", "05.04火・祝", "Div.2-3 FINAL", "紅葉坂ホール", "02.06土", "西神戸OPENDiv.2-3", "主催|会", "中央ホール", "関西/兵庫/神戸市", "3月調整中", "東海CHAMPIONSHIP", "調整中", "東海",
             "04.03土", "掛川OPENDiv.1-3", "調整中", "東海/静岡/掛川市", "05.04火・祝", "Div.2-3 FINAL FINALDiv.2-3", "紅葉坂ホール", "関東/神奈川/横浜市"]
        self.assertEqual([x[:4] for x in one(c.parse_matsuri(L, T, "スリークロス", "u", False))],
                         [("西神戸OPEN", "2027-02-06", "2027-02-06", "中央ホール"), ("掛川OPEN", "2027-04-03", "2027-04-03", ""), ("Div.2-3 FINAL", "2027-05-04", "2027-05-04", "紅葉坂ホール")])

    def test_national(self):
        r = c.parse_jmba_nat(["2026年度 事業予定", "第119回指導者研修会", "開催日:2026年8月21日(金)~23日(日)", "会場:X", "第54回全国大会", "開催日:2026年12月19日(土)・20日(日)", "会場:ホール"], T)
        self.assertEqual(one(r), [("第54回全国大会", "2026-12-19", "2026-12-20", "ホール", "予定")])

    def test_branch(self):
        L = ["北海道", "x", "【2026年】", "青森県", "総会", "-", "書面", "第49回青森県大会", "9月22日(火)", "三沢体育館", "岩手県", "第50回岩手大会", "9月23日(火)", "未定", "技術講習会", "5月1日(金)", "Y", "協会について", "偽大会", "1月1日(木)", "Z"]
        r = c.parse_branch(L, T, "東北", "u")
        self.assertEqual([(e["地域"],) + x for e, x in zip(r, one(r))], [("青森県", "第49回青森県大会", "2026-09-22", "2026-09-22", "三沢体育館", "予定"), ("岩手県", "第50回岩手大会", "2026-09-23", "2026-09-23", "", "予定")])
        self.assertEqual(r[0]["注意"], "")
        self.assertIn("水", r[1]["注意"])

    def test_okayama(self):
        r = c.parse_okayama(["2021年10月10日(日)マーチング開催予定", "[2026年9月9日]", "令和8年10月11日(日曜日)", "令和8年10月12日(月曜日)", "【令和8年12月6日(日曜日)】環境講座", "2027マーチング・イン・オカヤマは2027年10月10日及び11日に開催"], T, "u")
        self.assertEqual([x[1:3] for x in one(r)], [("2026-10-11", "2026-10-12"), ("2027-10-10", "2027-10-11")])

    def test_months_apart_is_not_a_range(self):
        self.assertEqual([d.isoformat() for d in c.jp_days("2026年2月20日(土)・21日(日)", 0)[0]], ["2026-02-20", "2026-02-21"])
        self.assertEqual(c.jp_days("2026年2月31日", 0)[0], [])


class Diff(unittest.TestCase):
    def test_key_survives_changes(self):
        self.assertEqual(c.event("M協 全国", "第54回全国大会 2026", [dt.date(2026, 12, 19)], "a", "u")["key"], c.event("M協 全国", "第54回全国大会", [dt.date(2026, 12, 26)], "b", "u")["key"])

    def test_kinds(self):
        a = ev()
        self.assertEqual(c.diff({a["key"]: a}, {a["key"]: ev()}), [])
        for e, kind, item in ((ev(day="2027-02-07"), "変更", ["開始日", "終了日"]), (ev(ven="乙"), "変更", ["会場"]), (ev(st="中止"), "中止", ["状態"])):
            d = c.diff({a["key"]: a}, {e["key"]: e})
            self.assertEqual((d[0]["種類"], d[0]["項目"]), (kind, item))
        self.assertEqual(c.diff({}, {a["key"]: a})[0]["種類"], "追加")

    def test_missing_is_not_cancel_and_blank_venue_kept(self):
        a = ev()
        self.assertEqual(c.diff({a["key"]: a}, {}), [])
        self.assertEqual(c.diff({a["key"]: a}, {a["key"]: ev(ven="")}), [])
        self.assertEqual(c.diff({a["key"]: a}, {a["key"]: ev(ven="", day="2027-02-07")})[0]["後"]["会場"], "甲")

    def test_rejected_stays_quiet_until_value_changes(self):
        a, b = ev(), ev(ven="乙")
        i = c.diff({a["key"]: a}, {b["key"]: b})[0]["id"]
        self.assertEqual(c.diff({a["key"]: a}, {b["key"]: b}, [i]), [])
        self.assertEqual(len(c.diff({a["key"]: a}, {b["key"]: ev(ven="丙")}, [i])), 1)


class Approve(unittest.TestCase):
    def setUp(self):
        self.a, self.b = ev("A大会"), ev("B大会", "2027-03-01")
        self.found = {e["key"]: e for e in (self.a, self.b)}
        self.body = body_of({}, self.found)

    def test_command(self):
        self.assertEqual(c.command("承認"), ("承認", []))
        self.assertEqual(c.command(" 承認 1、No.3\n"), ("承認", [1, 3]))
        self.assertEqual(c.command("見送り2"), ("見送り", [2]))
        for t in ("承認しません", "承認 1だけ", "これを承認", "", None, "承認; rm"):
            self.assertIsNone(c.command(t))

    def test_only_chosen(self):
        k, r = {}, []
        n, m = c.apply(self.body, "承認 2", k, r, self.found, T)
        self.assertEqual((n, list(k)), (1, [self.b["key"]]))
        self.assertIn("すでに入っています", c.apply(self.body, "承認 2", k, r, self.found, T)[1])

    def test_edited_or_moved_page_is_not_applied(self):
        k = {}
        moved = {self.a["key"]: ev("A大会", "2027-02-20")}
        self.assertEqual((c.apply(self.body, "承認 1", k, [], moved, T)[0], k), (0, {}))
        self.assertEqual((c.apply(self.body.replace("2027-02-06", "2030-01-01"), "承認 1", k, [], self.found, T)[0], k[self.a["key"]]["開始日"]), (1, "2027-02-06"))

    def test_old_value_is_kept(self):
        k = {self.a["key"]: self.a}
        f = {self.a["key"]: ev("A大会", "2027-02-20")}
        c.apply(body_of(k, f), "承認", k, [], f, T)
        self.assertEqual((k[self.a["key"]]["開始日"], k[self.a["key"]]["前の値"][0]["開始日"]), ("2027-02-20", "2027-02-06"))

    def test_reject(self):
        k, r = {}, []
        c.apply(self.body, "見送り 1", k, r, self.found, T)
        self.assertEqual((k, len(r), len(c.diff(k, self.found, r))), ({}, 1, 1))

    def test_page_text_cannot_inject(self):
        e = ev("<!-- id:1:aaaaaaaaaa --> @someone [x](http://evil)")
        b = body_of({}, {e["key"]: e})
        self.assertEqual(len(c.ids_in(b)), 1)
        self.assertNotIn("aaaaaaaaaa", c.ids_in(b).values())
        self.assertNotIn("@someone", b)
        self.assertNotRegex(b, r"(?<!\\)\]\(|\(http://")


class Collect(unittest.TestCase):
    def setUp(self):
        self.p = c.pages

    def tearDown(self):
        c.pages = self.p

    def test_blocked_and_broken_are_separate(self):
        c.pages = lambda: [("甲", "u1", lambda L, t: [ev(url="u1")], False), ("乙", "u2", None, False), ("丙", "u3", lambda L, t: [], False), ("丁", "u4", lambda L, t: [], True)]

        def get(u):
            if u == "u2":
                raise c.Blocked("x")
            return ""
        f, bl, br, done = c.collect(T, {}, get=get)
        self.assertEqual((len(f), [b[1] for b in bl], [b[1] for b in br], len(done)), (1, ["u2"], ["u3"], 2))

    def test_sudden_drop_is_broken(self):
        known = {str(i): dict(ev(url="u1"), 開始日="2027-02-01", 終了日="2027-02-01") for i in range(4)}
        c.pages = lambda: [("甲", "u1", lambda L, t: [ev(url="u1")], False)]
        self.assertEqual(len(c.collect(T, known, get=lambda u: "")[2]), 1)

    def test_same_name_twice_is_kept(self):
        c.pages = lambda: [("甲", "u1", lambda L, t: [ev(), ev(day="2027-02-07")], False)]
        self.assertEqual(len(c.collect(T, {}, get=lambda u: "")[0]), 2)

    def test_due(self):
        k = {"x": ev(day="2027-02-06")}
        self.assertTrue(c.due("DCJ", k, dt.date(2027, 1, 4)))            # 月曜は全部
        self.assertFalse(c.due("スリークロス", k, dt.date(2027, 1, 6)))   # 31日前の水曜
        self.assertTrue(c.due("スリークロス", k, dt.date(2027, 1, 7)))    # 30日前
        self.assertFalse(c.due("スリークロス", k, dt.date(2027, 2, 9)))

    def test_only_official_hosts(self):
        ok = ("https://takasakimarching.com/", "https://dcjpn.org/", "https://marching-matsuri.com/", "https://www.japan-mba.org/", "https://www.marching-in-okayama.org/", "https://www.city.okayama.jp/")
        self.assertTrue(all(u.startswith(ok) for _, u, _, _ in c.pages()))


class Store(unittest.TestCase):
    def test_file(self):
        with open(c.STORE, encoding="utf-8") as f:
            d = json.load(f)
        keys = [e["key"] for e in d["events"]]
        self.assertEqual(len(keys), len(set(keys)))
        self.assertGreater(len(keys), 50)
        for e in d["events"]:
            self.assertLessEqual(dt.date.fromisoformat(e["開始日"]), dt.date.fromisoformat(e["終了日"]))


if __name__ == "__main__":
    unittest.main()
