/* ショウ動画エリア・団体ページの共通部品。サイトの一覧(window.__MARCHINZ_DATA)を読むだけで、書き換えない */
(function () {
  "use strict";
  var S = (window.MZShow = {});
  var CAT = { "マーチング団体等": "m", "スリークロスチーム": "x", "海外": "o", POV: "p" };
  var norm = (S.norm = function (s) {
    return String(s || "").normalize("NFKC").toLowerCase().replace(/[\s　・･\-‐－"“”'’]/g, "");
  });
  S.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; });
  };
  S.CATN = { m: "マーチング等", x: "MIX3", o: "海外", p: "POV", j: "日本マーチングバンド協会", t: "団体公式" };
  /* 大会元(主催者)のサイト */
  S.ORG = { j: "https://www.japan-mba.org/", m: "https://marching-matsuri.com/", x: "https://marching-matsuri.com/", d: "https://dcjpn.org/ja/", o: "https://www.dci.org/" };
  S.PARTS = ["Color Guard", "Brass", "Percussion", "Trumpet", "Trombone", "Euphonium", "Tuba", "Contra", "Mellophone", "Baritone", "French Horn", "Flugel", "Snare", "Tenor", "Quad", "Bass Drum", "Cymbal", "Marimba", "Vibraphone", "Xylophone", "Timpani", "Drum Set", "Battery", "Drum Major", "Synth", "Rack"];
  S.ready = function () { var d = window.__MARCHINZ_DATA; return !!(d && Array.isArray(d.rows) && d.rows.length); };
  function newest(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.t - b.t || a.i - b.i; }

  var cache = null, from = null;
  S.build = function () {
    var D = window.__MARCHINZ_DATA;
    if (cache && from === D) return cache;
    var MZ = { CATN: S.CATN, norm: norm }, rows = (MZ.rows = []), have = {}, gone = {};
    (window.__MZ_SHOWS_EXTRA.gone || []).forEach(function (v) { gone[v] = 1; });
    (D.rows || []).forEach(function (r) {
      var u = String(r.URL || ""), m = /(?:[?&]v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})/.exec(u), c = CAT[r["分類"]], k = String(r["種別"] || "");
      if (!m || !c || gone[m[1]]) return;
      have[m[1]] = 1;
      add([k.indexOf("チャプター）") >= 0 ? "c" : k.indexOf("ライブ") >= 0 ? "l" : "v", c, r["団体/チーム名"], r["団体ID"], r["配信日"], r["大会名"] || r["元動画タイトル"], m[1], +((/[?&]t=(\d+)/.exec(u) || [])[1] || 0), r["動画配信元"], r["動画での表示名"]], r);
    });
    /* サイトの一覧に入ったら、追加分は自動で使わなくなる */
    window.__MZ_SHOWS_EXTRA.rows.forEach(function (r) { if (!have[r[6]]) add(r, null); });
    /* 公開日を確かめられていない動画は、配信日が年だけ(並び順はその年のいちばん前) */
    function add(r, raw) {
      var team = String(r[2] || "").trim(), d = /^\d{4}(-\d{2}-\d{2})?$/.test(r[4]) ? r[4] : "", t = String(r[5] || "");
      rows.push({ i: rows.length, k: r[0], c: r[1], team: team, tid: String(r[3] || ""), date: d, y: r[10] || d.slice(0, 4), title: t, vid: r[6], t: r[7], src: r[8] || "", disp: r[9] || team, n: norm(team + " " + t), raw: raw });
    }
    var teams = (MZ.teams = {}), povs = (MZ.povs = Object.create(null)), events = (MZ.events = {});
    /* 同じ名前なのに団体IDが分かれている団体は、いちばん動画の多いIDにまとめる。ほかのIDのURLでも同じ団体ページを開く */
    var count = {}, top = {}, ids = {};
    function key(r) { return r.team.normalize("NFKC"); }
    rows.forEach(function (r) { if (r.team && r.tid) { var c = count[r.tid] || (count[r.tid] = {}); c[key(r)] = (c[key(r)] || 0) + 1; } });
    Object.keys(count).forEach(function (id) {
      var c = count[id], n = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
      ids[id] = n; if (!top[n] || count[top[n]][n] < c[n]) top[n] = id;
    });
    function main(r) { return top[key(r)] || r.tid; }
    rows.forEach(function (r) {
      if (r.team && r.tid) {
        r.tid = main(r);
        /* 団体のページと大会には POV を入れない。「POVを含む」を押した時だけ入れる */
        if (r.c === "p") { (povs[r.tid] = povs[r.tid] || []).push(r); if (!S.pv) return; }
        var t = teams[r.tid] || (teams[r.tid] = { id: r.tid, name: r.team, n: norm(r.team), rows: [], cats: {}, years: {} });
        t.rows.push(r); t.cats[r.c] = (t.cats[r.c] || 0) + 1; t.years[r.y] = (t.years[r.y] || 0) + 1;
      }
      if (r.k !== "v") {
        var e = events[r.vid] || (events[r.vid] = { ch: [], titles: {} });
        e.ch.push(r); e.titles[r.title] = (e.titles[r.title] || 0) + 1;
      }
    });
    Object.keys(povs).forEach(function (k) { povs[k].sort(newest); });
    /* 存在しない・非公開になった動画を除いた結果、動画が無くなった団体は出ない */
    MZ.teamList = Object.keys(teams).map(function (k) { teams[k].rows.sort(newest); return teams[k]; })
      .sort(function (a, b) { return b.rows.length - a.rows.length || (a.name < b.name ? -1 : 1); });
    Object.keys(events).forEach(function (k) {
      var e = events[k]; e.title = Object.keys(e.titles).sort(function (a, b) { return e.titles[b] - e.titles[a]; })[0];
    });
    Object.keys(ids).forEach(function (id) { if (!teams[id] && teams[top[ids[id]]]) teams[id] = teams[top[ids[id]]]; });
    MZ.pov = S.pov; MZ.thumb = S.thumb; MZ.fmt = S.fmt; MZ.yt = S.yt;
    MZ.hasPart = function (r, part) { return !part || r.title.toLowerCase().indexOf(part.toLowerCase()) >= 0; };
    cache = MZ; from = D;
    return MZ;
  };
  /* 「POVを含む」。開いた時は、いつも含まない */
  S.pv = false;
  S.pvBox = function (n) { return '<label class="mz-pv"><input type="checkbox" data-pv' + (S.pv ? " checked" : "") + "><span>POVを含む" + (n ? " <small>" + n.toLocaleString() + "本</small>" : "") + "</span></label>"; };
  document.addEventListener("change", function (e) {
    if (!e.target.matches || !e.target.matches(".mz-pv input[data-pv]")) return;
    S.pv = e.target.checked; cache = null;
    document.dispatchEvent(new CustomEvent("mz:pov"));
  });
  /* POV の題名「【POV/2026】Bluecoats「Gravity & Grace」【Lead Trumpet／Victory Run】」を分ける */
  S.pov = function (r) {
    var m = /【POV\/(\d{4})】/.exec(r.title), s = /「([^」]+)」/.exec(r.title), p = /【([^【】]+)】\s*$/.exec(r.title);
    return { year: m ? m[1] : r.y, show: s ? s[1] : "", part: p && !/^POV/.test(p[1]) ? p[1] : "" };
  };
  /* 団体公式の動画の題名に入っているショウタイトル */
  S.own = function (r) {
    if (r.src !== "団体公式") return "";
    var t = r.title.replace(/colors\s+"(\w+)"/, '"colors $1"').replace(/¿/g, ""), m = /『([^』]+)』|「([^」]+)」|[“"〝]\s*([^”"〟]+?)\s*[”"〟]/.exec(t), s = m ? (m[1] || m[2] || m[3]).trim() : "";
    return /大会|オープン|フェスティバル/.test(s) ? "" : s;
  };
  S.thumb = function (v, q) { return "https://i.ytimg.com/vi/" + v + "/" + (q || "mqdefault") + ".jpg"; };
  /* 団体ページの絵。人が大きく写っている絵の点が高い(scripts/pick_heroes.py)。その団体だけを撮った動画が無ければ null */
  S.hero = function (rows) {
    var H = window.__MZ_SHOWS_EXTRA.hero || {}, b = null, v = "";
    rows.forEach(function (r) { var h = r.c !== "p" && !r.t && H[r.vid]; if (h && (!b || h[3] > b[3])) { b = h; v = r.vid; } });
    return b && { vid: v, big: S.thumb(v, b[0] ? "maxres" + b[0] : "maxresdefault"), small: S.thumb(v, b[0] ? "mq" + b[0] : "mqdefault"), pos: b[1] + "% " + b[2] + "%" };
  };
  /* ショウタイトルの情報を寄せてもらうお願い。団体と大会のいちばん下に出す */
  S.ASK = '<p class="mz-ask">ショウタイトルがわかる方は、<a target="_blank" rel="noopener" href="https://forms.gle/3BaxdMpTJ4YkHW3y9">連絡フォーム</a>または<a target="_blank" rel="noopener" href="https://x.com/marchinz2026">XのDM</a>よりご連絡いただけると嬉しいです。</p>';
  S.fmt = function (d) { return String(d || "").replace(/-/g, "."); };
  S.yt = function (r) { return "https://www.youtube.com/watch?v=" + r.vid + (r.t ? "&t=" + r.t + "s" : ""); };

  function plain(e) { return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0; }
  S.plain = plain;
  /* 動画のページ「/?m=動画#videos」。配信の中の1演技は「動画.秒」。l は並べる一覧(e=大会 o=団体) */
  S.mid = function (r) { return r.vid + (r.k !== "v" || r.t ? "." + r.t : ""); };
  S.vurl = function (m, l) { return "/?m=" + m + (l ? "&l=" + l : "") + "#videos"; };
  /* マイリストへの保存。一覧にある動画は、従来の一覧と同じ行(同じURL)で保存する */
  var KEEP = {}, CATJ = { m: "マーチング団体等", j: "マーチング団体等", t: "マーチング団体等", x: "スリークロスチーム", o: "海外", p: "POV" }, chs = null, chD = null;
  function channel(name) {
    var D = window.__MARCHINZ_DATA;
    if (chD !== D) { chs = {}; chD = D; D.rows.forEach(function (r) { var n = r["動画配信元"]; if (n && !chs[n]) chs[n] = r["動画配信元URL"]; }); }
    return chs[name];
  }
  function rowOf(r, live) {
    if (r.raw && !live) return r.raw;
    var u = live ? "https://www.youtube.com/watch?v=" + r.vid : S.yt(r);
    return { "分類": CATJ[r.c], "団体/チーム名": live ? "" : r.team, "動画での表示名": live ? "" : r.disp, "配信日": r.date, "大会名": live || r.title, URL: u, "動画配信元": r.src, "動画配信元URL": channel(r.src) || u };
  }
  function paint(b) {
    var on = !!(window.MarchinZVideoMylist && window.MarchinZVideoMylist.hasUrl(b.dataset.sv));
    b.classList.toggle("on", on);
    b.setAttribute("aria-label", b.dataset.n + (on ? "は保存済み。別のマイリストにも追加" : "をマイリストに保存"));
    b.lastChild.textContent = on ? "保存済み" : "保存";
  }
  S.saveBtn = function (r, name, live) {
    var w = rowOf(r, live); KEEP[w.URL] = w;
    return '<button type="button" class="mz-sv" data-sv="' + S.esc(w.URL) + '" data-n="' + S.esc(name) + '" aria-label="' + S.esc(name) + 'をマイリストに保存"><i class="fa-solid fa-bookmark" aria-hidden="true"></i><span>保存</span></button>';
  };
  S.syncSaves = function () { document.querySelectorAll(".mz-sv").forEach(paint); };
  window.addEventListener("marchinz-mylist-updated", S.syncSaves);
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".mz-sv"), M = window.MarchinZVideoMylist;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (M && KEEP[b.dataset.sv]) M.openAddDialog(KEEP[b.dataset.sv]);
  }, true);
  /* 「/?条件#videos」を、読み込み直さずに開く(app.js は popstate、site-nav.js は hashchange で受け取る) */
  S.go = function (e) {
    var a = e.currentTarget;
    if (plain(e)) return;
    e.preventDefault();
    history.pushState(null, "", a.href);
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    window.scrollTo(0, 0);
  };
})();
