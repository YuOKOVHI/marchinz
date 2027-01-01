/* 動画のページ「/?m=動画#videos」と、団体ページ。団体ページは「/?o=団体ID#videos」(今と同じURL)で開く。ほかの条件が付いたURLと「一覧で絞り込む」では、従来の一覧を出す */
(function () {
  "use strict";
  var S = window.MZShow, X = window.__MZ_SHOWS_EXTRA, box = document.getElementById("mz-team"), videos = document.getElementById("page-videos");
  if (!S || !X || !box || !videos) return;
  var esc = S.esc, SHOW = X.show, EV = X.ev, shown = "", baseTitle = "", teamTitle = "";
  var OTHER = ["t", "team", "e", "event", "f", "free", "part", "y", "year", "src", "ex", "p", "page", "s", "sort", "d", "dir"];

  function q(s, k) { return SHOW.q[k] ? '<span class="qq">' + esc(s) + "</span>" : esc(s); }
  /* カードの大会名。正式なDBにある動画は、DBの大会名 */
  function place(r, p) {
    if (p) return p.part || "POV";
    var i = EV.v[r.vid + (r.t ? "@" + r.t : "")], x = r.title.normalize("NFKC"), n = i != null ? EV.e[i][0].replace(/^20\d\d /, "") : "";
    if (!n) n = r.c === "j" && r.src !== "団体公式" ? "マーチングバンド全国大会" : x;
    if (r.src === "DrumcorpsfunTV" && !/DCJ/.test(n)) n = "DCJ " + n;
    if (/YOKOHAMA FINAL/i.test(x)) n += /予選/.test(x) ? " 予選" : /決勝/.test(x) ? " 決勝" : "";
    var y = x + r.disp;
    return n === x ? n : n + (/winner'?s'?\s*show/i.test(y) ? " Winners' Show" : /encore|アンコール/i.test(y) ? " アンコール" : /director/i.test(x) ? " Director's cut" : "");
  }
  function card(r, T, key) {
    var p = r.c === "p" ? S.pov(r) : null, vk = r.vid + "@" + r.t, own = SHOW.v[vk] || (/「([^」]+)」/.exec(r.title) || [])[1];
    var t = p ? p.show || T : r.c === "x" ? own || "" : T, k = p && p.show ? "" : r.c === "x" ? vk : key;
    return '<div class="pc"><a class="pl" data-v href="' + esc(S.vurl(S.mid(r), "o")) + '"><img loading="lazy" alt="" src="' + S.thumb(r.vid) + '"><span class="tx">' +
      (t ? "<em>" + q(t, k) + "</em>" : "") + "<b>" + esc(place(r, p)) + "</b><i>" + esc(S.fmt(r.date)) + "</i></span></a>" + S.saveBtn(r, (r.team ? r.team + " " : "") + (t || r.title)) + "</div>";
  }
  /* 団体のSNS。団体のページなどからのリンクを確かめた、公式の物だけ */
  var SN = [["Instagram", "instagram"], ["YouTube", "youtube"], ["X", "x-twitter"], ["Facebook", "facebook-f"], ["TikTok", "tiktok"]];
  function sns(id) {
    var a = (X.sns || {})[id];
    return '<div class="sns"><span>公式SNS</span>' + (a ? SN.filter(function (s) { return a[s[0]]; }).map(function (s) { return '<a class="s-' + s[1] + '" target="_blank" rel="noopener" href="' + esc(a[s[0]]) + '" aria-label="' + s[0] + '"><i class="fa-brands fa-' + s[1] + '" aria-hidden="true"></i></a>'; }).join("") : "<em>未確認</em>") + "</div>";
  }
  /* ショウのボタンの右側に敷く絵 */
  function pic(rows) {
    var h = S.hero(rows), r = rows.filter(function (r) { return r.k === "v" && !r.t; })[0] || rows[0];
    return '<img alt="" loading="lazy" src="' + (h ? h.small + '" style="object-position:' + h.pos : S.thumb(r.vid)) + '">';
  }
  function html(t) {
    var G = {};
    /* 年度(シーズン)ごと。1月の決勝は題名の年度に入れる */
    t.rows.forEach(function (r) {
      var i = EV.v[r.vid + (r.t ? "@" + r.t : "")], y = r.src === "団体公式" ? r.y : i != null ? EV.e[i][1] : (/20[12]\d/.exec(r.title.normalize("NFKC")) || [r.y])[0];
      (G[y] = G[y] || []).push(r);
    });
    var ys = Object.keys(G).sort().reverse(), T = {};
    ys.forEach(function (y) {
      var v = SHOW.y[t.id + "|" + y], c = {};
      if (!v) { G[y].forEach(function (r) { var s = r.c === "p" && S.pov(r).show; if (!s) s = S.own(r); if (s) c[s] = (c[s] || 0) + 1; }); v = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0] || ""; }
      T[y] = v;
    });
    var named = ys.filter(function (y) { return T[y]; }), yy = Object.keys(t.years).sort(), one = t.rows.filter(function (r) { return r.k === "v"; }), hv = S.hero(t.rows);
    var h = '<section class="banner' + (hv ? " hv" : "") + '"><img alt="" src="' + (hv ? hv.big + '" data-f="' + S.thumb(hv.vid, "hqdefault") + '" style="object-position:' + hv.pos : S.thumb(t.rows[0].vid, "hqdefault")) + '"><div><button type="button" class="bk" data-act="back">‹ 戻る</button><p class="k">TEAM</p><h2 id="mz-team-h" tabindex="-1">' + esc(t.name) + "</h2><p>" + t.rows.length.toLocaleString() + "本 ・ " + yy[0] + (yy.length > 1 ? "–" + yy[yy.length - 1] : "") + " ・ " +
      Object.keys(t.cats).map(function (c) { return S.CATN[c]; }).join("・") + '</p><div class="act">' +
      '<a class="btn is-main" data-v' + (one.length > 1 ? " data-cont" : "") + ' href="' + esc(S.vurl(S.mid(one[0] || t.rows[0]), "o")) + '"><i class="fa-solid fa-play" aria-hidden="true"></i>' + (one.length > 1 ? "この団体を続けて観る" : "観る") + "</a>" +
      '<button type="button" class="btn" data-act="share"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>共有</button></div>' + sns(t.id) + '</div></section><div class="in">' + (S.build().povs[t.id] ? S.pvBox(S.build().povs[t.id].length) : "");
    if (named.length > 1) h += '<nav class="shs" aria-label="歴代のショウ">' + named.map(function (y) { return '<button type="button" data-y="' + y + '">' + pic(G[y]) + '<em>' + y + "</em><b>" + q(T[y], t.id + "|" + y) + "</b></button>"; }).join("") + (named.length > 6 ? '<button type="button" class="shm" data-act="years">すべての年度(' + named.length + ")</button>" : "") + "</nav>";
    ys.forEach(function (y) {
      h += '<div class="sh" id="mz-team-' + y + '"><span class="y">' + y + "</span><h3>" + (T[y] ? q(T[y], t.id + "|" + y) : "ショウ動画") + "</h3><p>" + G[y].length + "本" + (SHOW.f[t.id + "|" + y] && SHOW.y[t.id + "|" + y] === T[y] ? " ・ 題名の出典: " + esc(SHOW.f[t.id + "|" + y]) : "") + '</p></div><div class="grid">' + G[y].map(function (r) { return card(r, T[y], t.id + "|" + y); }).join("") + "</div>";
    });
    return h + (/class="qq"/.test(h) ? '<p class="qn"><span class="qq">点線のショウタイトル</span>は確認中です。</p>' : "") + S.ASK + "</div>";
  }

  /* ---------- 動画のページ ---------- */
  /* 上に再生と「団体名・ショウ・大会名」、下に同じ大会・同じ団体の動画。動画はこのページの中で再生し、YouTube へは移らない */
  var A = null, PL = null, live = false, auto = false, cont = false, nav = false;
  function label(r) { return r.team || r.disp || r.title; }
  function theme(r) {
    if (r.c === "p") return S.pov(r).show;
    var k = r.vid + "@" + r.t;
    return r.c === "x" ? SHOW.v[k] || "" : SHOW.y[r.tid + "|" + (r.ey || r.y)] || S.own(r) || "";
  }
  function themeQ(r) { return r.c === "p" ? esc(theme(r)) : q(theme(r), r.c === "x" ? r.vid + "@" + r.t : r.tid + "|" + (r.ey || r.y)); }
  function find(m) {
    var MZ = S.build(), E = S.evs(), x = /^([\w-]{11})(?:\.(\d+))?$/.exec(m), rs = x ? MZ.rows.filter(function (r) { return r.vid === x[1]; }) : [];
    if (!rs.length) return { m: m, none: true };
    var e = MZ.events[x[1]], whole = x[2] == null && e && e.ch.length > 1, r = x[2] == null ? rs[0] : rs.filter(function (r) { return r.t === +x[2]; })[0] || rs.filter(function (r) { return r.t <= +x[2]; }).sort(function (a, b) { return b.t - a.t; })[0] || rs[0], L = [];
    if (x[2] != null && r.t !== +x[2]) m = S.mid(r);
    if (r.ev && E[r.ev]) L.push({ k: "e", n: r.ev, t: "この大会", rows: E[r.ev].rows, u: E[r.ev].u });
    else if (e && e.ch.length > 1) L.push({ k: "e", n: e.title, t: "この配信", rows: e.ch, no: true });
    if (r.c === "p" && MZ.povs[r.tid] && !S.pv) L.push({ k: "p", n: label(r) + "のPOV", t: "POV", rows: MZ.povs[r.tid], no: true });
    if (!whole && r.tid && MZ.teams[r.tid]) L.push({ k: "o", n: MZ.teams[r.tid].name, t: "この団体", rows: MZ.teams[r.tid].rows, id: r.tid });
    return { m: m, r: r, whole: whole ? e.title.split(/[｜|]|\/後援/)[0].trim() : "", lists: L };
  }
  function shareOf(v) {
    var r = v.r, t = v.whole || label(r), w = v.whole ? "" : theme(r), ev = r.ev || "";
    return { name: t + (w ? "「" + w + "」" : ""), text: [t + (w ? "「" + w + "」" : ""), v.whole ? "" : ev].filter(Boolean).join(" ") + "｜MarchinZ", url: "https://marchinz.netlify.app" + S.vurl(v.m) };
  }
  /* 共有リンクのカード(scripts/build_cards.py)が、共有ボタンと同じ言葉を使う */
  S.cardOf = function (m) { var v = find(m); return v.none ? null : { name: shareOf(v).name, ev: v.whole ? "" : v.r.ev || "", date: v.r.date, vid: v.r.vid }; };
  function cur() { return A.lists.filter(function (x) { return x.k === A.l; })[0] || A.lists[0]; }
  function info() {
    var r = A.r, w = A.whole ? "" : theme(r), p = r.c === "p" ? S.pov(r) : null, ev = A.lists.filter(function (x) { return x.k === "e" && !x.no; })[0], t = A.lists.filter(function (x) { return x.k === "o"; })[0], sid = !A.whole && EV.s[r.vid + (r.t ? "@" + r.t : "")];
    var sub = ev ? '<a class="al-ev" data-ev="' + esc(ev.n) + '" href="/?ev=' + encodeURIComponent(ev.n) + '#top">' + esc(ev.n) + "&nbsp;›</a>" : '<span class="al-ev">' + esc(p ? ["POV", p.part].filter(Boolean).join(" ・ ") : A.whole ? "" : r.title) + "</span>";
    return (A.whole ? "" : t ? '<a class="al-tm" data-o href="/?o=' + encodeURIComponent(t.id) + '#videos">' + esc(t.n) + "&nbsp;›</a>" : '<span class="al-tm">' + esc(label(r)) + "</span>") +
      '<h2 id="mz-team-h" tabindex="-1">' + (A.whole ? esc(A.whole) : w ? themeQ(r) : ev ? sub.replace('class="al-ev" ', "") : esc(label(r))) + "</h2>" + (!w && !A.whole && ev ? "" : sub) +
      "<p>" + [S.fmt(r.date), r.src].filter(Boolean).map(esc).join(" ・ ") + '</p><div class="act"><button type="button" class="btn is-main" data-act="share"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>共有</button>' +
      S.saveBtn(r, A.whole || label(r), A.whole ? S.build().events[r.vid].title : "") + (sid ? '<a class="btn al-db" href="/shows/#s=' + esc(sid) + '">順位・得点・使用曲&nbsp;›</a>' : "") + "</div>";
  }
  function line(r, k) {
    var on = !A.whole && r.vid === A.r.vid && r.t === A.r.t, w = themeQ(r);
    return '<li class="al-r' + (on ? " on" : "") + '"><a data-v href="' + esc(S.vurl(S.mid(r), k)) + '"' + (on ? ' aria-current="true"' : "") + '><span class="im"><img loading="lazy" alt="" src="' + S.thumb(r.vid) + '">' + (on ? "<u>表示中</u>" : "") + '</span><span class="x">' + (w ? "<em>" + w + "</em>" : "") + "<b>" + esc(k !== "e" ? (r.c !== "p" && r.ev) || place(r, r.c === "p" ? S.pov(r) : null) : label(r)) + "</b><i>" + esc(S.fmt(r.date)) + '</i></span></a><button type="button" class="al-s" data-sv-m="' + esc(S.mid(r)) + '" aria-label="' + esc(label(r)) + 'の動画を共有"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i></button></li>';
  }
  function list() {
    var c = cur(); if (!c) return "";
    var i = -1; c.rows.forEach(function (r, k) { if (i < 0 && r.vid === A.r.vid && (A.whole || r.t === A.r.t)) i = k; });
    var a = A.all || i < 8 ? 0 : i - 2, b = A.all ? c.rows.length : a + 12;
    return '<div class="al-tabs" role="group" aria-label="並べる動画">' + A.lists.map(function (x) { return '<button type="button" data-l="' + x.k + '" aria-pressed="' + (x === c) + '">' + x.t + "の動画 <small>" + x.rows.length.toLocaleString() + "</small></button>"; }).join("") + "</div>" +
      '<div class="al-h"><h3>' + (c.no ? esc(c.n) : "<a " + (c.k === "e" ? 'data-ev="' + esc(c.n) + '" href="/?ev=' + encodeURIComponent(c.n) + '#top"' : 'data-o href="/?o=' + encodeURIComponent(c.id) + '#videos"') + ">" + esc(c.n) + "&nbsp;›</a>") + '</h3><div><button type="button" class="al-c" data-act="cont" aria-pressed="' + cont + '">続けて再生</button>' + (c.no ? "" : '<button type="button" class="al-c" data-act="lshare"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>' + (c.k === "e" ? "大会" : "団体") + "を共有</button>") + (c.u ? '<a class="al-c" target="_blank" rel="noopener" href="' + esc(c.u) + '">大会元<span>のページ</span><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>' : "") + "</div></div>" +
      (a ? '<button type="button" class="al-m" data-act="all">前の' + a + "本も見る</button>" : "") + "<ol>" + c.rows.slice(a, b).map(function (r) { return line(r, c.k); }).join("") + "</ol>" +
      (b < c.rows.length ? '<button type="button" class="al-m" data-act="all">すべて見る(' + c.rows.length.toLocaleString() + "本)</button>" : "");
  }
  /* 続けて再生の時だけ、配信の中の演技は次の演技の頭で終える */
  function endOf(r) {
    if (!cont || A.whole || r.k === "v") return 0;
    return S.build().events[r.vid].ch.reduce(function (m, x) { return x.t > r.t && (!m || x.t < m) ? x.t : m; }, 0);
  }
  function say(f, a) { PL.contentWindow.postMessage(JSON.stringify(f === "listening" ? { event: f, id: 1 } : { event: "command", func: f, args: a || [] }), "https://www.youtube.com"); }
  function play() {
    var r = A.r, t = A.whole ? 0 : r.t, e = endOf(r), P = box.querySelector(".al-p");
    if (PL && live) { var o = { videoId: r.vid, startSeconds: t }; if (e) o.endSeconds = e; PL.title = A.whole || label(r); return say("loadVideoById", [o]); }
    P.innerHTML = '<iframe title="' + esc(A.whole || label(r)) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube.com/embed/' + r.vid + "?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=" + encodeURIComponent(location.origin) + (t ? "&start=" + t : "") + (e ? "&end=" + e : "") + '"></iframe>';
    PL = P.firstChild; live = false; PL.onload = function () { say("listening"); };
  }
  var ended = false;
  window.addEventListener("message", function (e) {
    if (!PL || e.source !== PL.contentWindow || e.origin !== "https://www.youtube.com") return;
    var d; try { d = JSON.parse(e.data); } catch (x) { return; }
    live = true;
    if (d.event === "initialDelivery" || d.event === "onReady") say("addEventListener", ["onError"]);
    /* 投稿者がほかのサイトでの再生を止めている動画(大会の配信に多い)。この時だけ YouTube への道を出す */
    if (d.event === "onError") { var n = d.info && d.info.errorCode || d.info; return cont && A && next(A.r.vid) ? 0 : blocked(n); }
    var s = d.event === "onStateChange" ? d.info : d.info && d.info.playerState;
    if (s === 1) ended = false;
    if (s === 0 && !ended) { ended = true; if (cont && A) next(); }
  });
  function blocked(n) {
    PL = null; live = false; if (!A || A.none) return;
    box.querySelector(".al-p").innerHTML = '<img alt="" src="' + S.thumb(A.r.vid, "hqdefault") + '"><div class="al-x"><p>' + (n === 101 || n === 150 ? "投稿者の設定により、この動画はYouTubeでだけ観られます" : "この動画を再生できませんでした") + '</p><a class="btn is-main" target="_blank" rel="noopener" href="' + esc(A.whole ? "https://www.youtube.com/watch?v=" + A.r.vid : S.yt(A.r)) + '">YouTubeで観る</a></div>';
  }
  /* 次の動画へ。skip の動画は飛ばす */
  function next(skip) {
    var c = cur(), i = -1; if (!c) return false;
    c.rows.forEach(function (r, k) { if (r.vid === A.r.vid && r.t === A.r.t) i = k; });
    if (i < 0) return false;
    var n = c.rows.slice(i + 1).filter(function (r) { return r.vid !== skip; })[0]; if (n) go(S.vurl(S.mid(n), c.k), true, true);
    return !!n;
  }
  function still() {
    PL = null; live = false;
    box.querySelector(".al-p").innerHTML = '<button type="button" data-act="play" aria-label="再生する"><img alt="" src="' + S.thumb(A.r.vid, "hqdefault") + '"><u><i class="fa-solid fa-play" aria-hidden="true"></i></u></button>';
  }
  function album(v, l) {
    var same = A && !A.none && shown.indexOf("m:") === 0 && box.querySelector(".al-p");
    v.l = l || (v.lists && v.lists[0] ? v.lists[0].k : ""); v.all = !!(same && A.all && A.l === v.l && cur() && v.lists.some(function (x) { return x.k === v.l && x.n === cur().n; }));
    A = v;
    if (v.none) { PL = null; box.innerHTML = '<div class="in al"><button type="button" class="bk" data-act="prev">‹ 戻る</button><h2 id="mz-team-h" tabindex="-1">動画が見つかりませんでした</h2><p>削除または非公開になった可能性があります。</p></div>'; return; }
    if (!same) { PL = null; live = false; box.innerHTML = '<div class="in al"><button type="button" class="bk" data-act="prev">‹ 戻る</button><div class="al-t"><div class="al-p"></div><div class="al-i"></div></div><div class="al-l"></div></div>'; }
    box.querySelector(".al-i").innerHTML = info(); box.querySelector(".al-l").innerHTML = list();
    if (auto) play(); else still();
    auto = false;
  }
  /* サイトの中で、動画・団体のページへ移る */
  function go(u, yes, rep) {
    auto = !!yes; nav = true;
    history[rep ? "replaceState" : "pushState"](rep ? history.state : { mzIn: 1 }, "", u);
    window.dispatchEvent(new PopStateEvent("popstate")); window.dispatchEvent(new HashChangeEvent("hashchange"));
    nav = false;
  }
  S.open = function (e, u, yes) { if (e && S.plain(e)) return; if (e) e.preventDefault(); go(u, yes); };
  window.addEventListener("popstate", function (e) { if (!e.isTrusted) return;
    auto = false; nav = true; setTimeout(function () { nav = false; }, 80);
    /* ?以降も変わる「戻る」では、ブラウザは hashchange を出さない。ページの切り替えはそれを待っているので、代わりに出す */
    /* トップの中だけの「戻る」(一覧 ⇔ 開いた団体・大会)はページが変わらないので出さない。出すと画面の先頭へ動いてしまう */
    var n = hc, tp = document.getElementById("page-mll"); if (tp && !tp.hidden && (!location.hash || location.hash === "#top")) return;
    setTimeout(function () { if (n === hc) window.dispatchEvent(new HashChangeEvent("hashchange")); }, 0);
  });
  var hc = 0; window.addEventListener("hashchange", function () { hc++; });

  /* ---------- 出す・しまう ---------- */
  /* 団体ページになるのは、URL(リンク・共有・戻る)で開いた時だけ。一覧の中で団体を絞り込んだ時は、一覧のまま。
     app.js は URL の o を団体名に直して扱うので、一覧にまだ無い団体の o は消え、同じ名前の団体の o は入れ替わる。
     だから開いた時の o(kept)を控えておき、団体ページの間はそれを正とする */
  var kept = "", km = "", kl = "";
  function keep() { var p = new URLSearchParams(/^#videos/.test(location.hash) ? location.search : ""); kept = p.get("o") || ""; km = p.get("m") || ""; kl = p.get("l") || ""; }
  window.addEventListener("popstate", keep); /* app.js より先に読み込むので、先に受け取れる */
  window.addEventListener("hashchange", function () { if (!/^#videos/.test(location.hash)) kept = km = ""; });
  /* トップのショウ動画へ */
  function leave(quiet) { kept = km = ""; history[quiet === true ? "replaceState" : "pushState"](null, "", "/#top"); window.dispatchEvent(new PopStateEvent("popstate")); window.dispatchEvent(new HashChangeEvent("hashchange")); window.scrollTo(0, 0); }
  /* 大会動画ページは休止中。条件の付いていない #videos は、どこから来てもトップのショウ動画へ */
  function guard() { if (document.documentElement.dataset.mzVideos === "off" && location.hash === "#videos" && !location.search && !kept && !km) leave(true); }
  window.addEventListener("hashchange", guard);
  function wanted() {
    var p = new URLSearchParams(location.search), o = p.get("o") || "";
    if (km) {
      if (videos.hidden || !S.ready() || !S.evs) return null;
      if (p.get("m") !== km) history.replaceState(history.state, "", S.vurl(km, kl));
      var v = find(km);
      if (v.m !== km) { km = v.m; history.replaceState(history.state, "", S.vurl(km, kl)); }
      return v;
    }
    if (!kept || videos.hidden || OTHER.some(function (k) { return p.has(k); }) || !S.ready()) return null;
    if (!Object.prototype.hasOwnProperty.call(S.build().teams, kept)) return { none: true, o: kept, pov: S.build().povs[kept] };
    if (o !== kept) history.replaceState(history.state, "", "?o=" + encodeURIComponent(kept) + "#videos");
    return S.build().teams[kept];
  }
  function sync() {
    var t = wanted();
    if (!t) {
      if (!shown) return;
      shown = ""; A = PL = null; box.hidden = true; box.innerHTML = ""; document.documentElement.classList.remove("mz-team-on");
      if (!videos.hidden && baseTitle) document.title = baseTitle;
      return;
    }
    if (t.o) {
      if (shown === "o0:" + t.o) return;
      if (!shown) baseTitle = document.title;
      A = PL = null; teamTitle = t.pov ? tidy(t.pov[0].team + "｜MarchinZ") : "団体が見つかりません｜MarchinZ"; shown = "o0:" + t.o;
      box.innerHTML = '<div class="in al"><button type="button" class="bk" data-act="prev">‹ 戻る</button><h2 id="mz-team-h" tabindex="-1">' + (t.pov ? esc(t.pov[0].team) + "</h2><p>POV(奏者視点)の動画だけがあります。</p>" + S.pvBox(t.pov.length) + "</div>" : "団体が見つかりませんでした</h2><p>アドレスが変わったか、まだ登録されていない可能性があります。</p></div>");
      box.hidden = false; document.documentElement.classList.add("mz-team-on"); document.title = teamTitle; window.scrollTo(0, 0);
      return;
    }
    if (t.m) {
      var mk = "m:" + t.m + "|" + kl + (t.none ? "0" : "");
      if (shown === mk) return;
      if (!shown) baseTitle = document.title;
      album(t, kl); teamTitle = t.none ? "動画が見つかりません｜MarchinZ" : tidy(shareOf(t).text);
      shown = mk; S.syncSaves(); box.hidden = false; document.documentElement.classList.add("mz-team-on");
      document.title = teamTitle; window.scrollTo(0, 0); seat();
      return;
    }
    A = PL = null; auto = false;
    var key = t.id + "/" + t.rows.length;
    if (shown === key) return;
    var first = !shown || shown.split("/")[0] !== t.id;
    if (!shown) baseTitle = document.title;
    teamTitle = tidy(t.name + "のショウ動画｜MarchinZ");
    shown = key; box.innerHTML = html(t); S.syncSaves(); box.hidden = false; document.documentElement.classList.add("mz-team-on");
    document.title = teamTitle;
    if (first) { window.scrollTo(0, 0); seat(); }
  }
  /* リンクや「戻る」でページが替わった時は、読み上げと Tab の位置を見出しへ移す */
  /* 大きい絵が無い動画では、YouTube は幅120pxの仮の絵を返す。その時は小さい方の絵に替える */
  function soft(e) { var i = e.target; if (i.tagName === "IMG" && i.dataset.f && (e.type === "error" || i.naturalWidth <= 120)) { i.src = i.dataset.f; i.removeAttribute("data-f"); } }
  box.addEventListener("load", soft, true); box.addEventListener("error", soft, true);
  function seat() { var h = nav && box.querySelector("#mz-team-h"); if (h) h.focus({ preventScroll: true }); }
  document.addEventListener("mz:videos-render", sync);
  document.addEventListener("mz:data-refreshed", sync);
  /* 「POVを含む」を押した: 同じ位置のまま並べ直す */
  document.addEventListener("mz:pov", function () {
    if (!shown || shown.indexOf("m:") === 0) return;
    var y = window.scrollY; sync(); window.scrollTo(0, y);
    var b = box.querySelector(".mz-pv input"); if (b) b.focus({ preventScroll: true });
  });
  window.addEventListener("hashchange", sync);
  new MutationObserver(sync).observe(videos, { attributes: true, attributeFilter: ["hidden"] });

  /* site-nav.js があとから付けるページ名を、団体名に戻す。
     ブラウザは題名の続いた空白を1つにまとめて返す。まとめる前の文字と比べると「違う」が終わらず、書き換えが止まらなくなってタブが固まる */
  function tidy(s) { return s.replace(/[ \t\n\f\r]+/g, " ").trim(); }
  new MutationObserver(function () { if (shown && document.title !== tidy(teamTitle)) { baseTitle = document.title; document.title = teamTitle; } })
    .observe(document.querySelector("title"), { childList: true });

  /* ---------- 共有 ---------- */
  var D = null;
  function url(t) { return "https://marchinz.netlify.app/?o=" + encodeURIComponent(t.id) + "#videos"; }
  function copy(s) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(s);
    return new Promise(function (ok, ng) {
      var a = document.createElement("textarea"); a.value = s; a.style.cssText = "position:fixed;opacity:0"; D.appendChild(a); a.select();
      var r = document.execCommand("copy"); a.remove(); r ? ok() : ng();
    });
  }
  function nice(u) { try { return decodeURI(u); } catch (x) { return u; } }
  function panel(t) {
    if (!D) {
      D = document.createElement("dialog"); D.className = "mz-shr"; D.setAttribute("aria-labelledby", "mz-shr-h"); document.body.appendChild(D);
      D.addEventListener("click", function (e) { if (e.target === D || e.target.closest(".x")) D.close(); });
    }
    var u = t.url || url(t), tx = t.text || t.name + "のショウ動画｜MarchinZ", eu = encodeURIComponent(u);
    D.innerHTML = '<button type="button" class="x" aria-label="閉じる">×</button><h2 id="mz-shr-h">' + esc(t.name) + "を共有</h2><p>" + esc(nice(u)) + '</p><div class="go"><button type="button" class="btn is-main" aria-live="polite">リンクをコピー</button><a class="btn" target="_blank" rel="noopener" href="https://social-plugins.line.me/lineit/share?url=' + eu + "&text=" + encodeURIComponent(tx) + '">LINE</a><a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(tx) + "&url=" + eu + '">X</a><a class="btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=' + eu + '">Facebook</a><a class="btn" href="mailto:?subject=' + encodeURIComponent(tx) + "&body=" + encodeURIComponent(tx + "\n" + u) + '">メール</a></div>';
    var b = D.querySelector(".is-main");
    b.onclick = function () { copy(u).then(function () { b.textContent = "コピーしました"; }, function () { b.textContent = "上のリンクを長押しでコピー"; }); };
    D.showModal();
  }
  function share(t) {
    if (!navigator.share || !matchMedia("(pointer:coarse)").matches) return panel(t);
    navigator.share({ title: t.name + "｜MarchinZ", text: t.text || t.name + "のショウ動画｜MarchinZ", url: t.url || url(t) }).catch(function (x) { if (x.name !== "AbortError") panel(t); });
  }

  /* トップのショウ動画からも使う。{id,name} か {name,url} を渡す */
  S.share = share;
  box.addEventListener("click", function (e) {
    var b = e.target.closest("button,a"); if (!b) return;
    var act = b.dataset.act, c;
    if (b.matches("a") && S.plain(e)) return;
    if (b.dataset.ev) { e.preventDefault(); go(b.getAttribute("href")); S.openEv(b.dataset.ev); window.scrollTo(0, 0); return; }
    if (b.matches("a[data-o]")) return S.open(e, b.getAttribute("href"));
    if (b.matches("a[data-v]")) { if (b.hasAttribute("data-cont")) cont = true; if (A && b.getAttribute("aria-current")) { e.preventDefault(); play(); window.scrollTo(0, 0); return; } return S.open(e, b.getAttribute("href"), 1); }
    if (act === "prev" || act === "back") { if (history.state && history.state.mzIn) history.back(); else leave(); return; }
    if (A) {
      c = cur();
      if (act === "play") play();
      else if (act === "share") share(shareOf(A));
      else if (act === "lshare") share(c.k === "o" ? { id: c.id, name: c.n } : { name: c.n, url: "https://marchinz.netlify.app/?ev=" + encodeURIComponent(c.n) + "#top" });
      else if (act === "cont") { cont = !cont; b.setAttribute("aria-pressed", cont); }
      else if (act === "all") { A.all = true; var y = window.scrollY, from = b.nextElementSibling ? box.scrollHeight : 0; box.querySelector(".al-l").innerHTML = list(); window.scrollTo(0, y + (from ? box.scrollHeight - from : 0) * (b.textContent.indexOf("前の") === 0 ? 1 : 0)); }
      else if (b.dataset.svM) share(shareOf(find(b.dataset.svM)));
      else if (b.dataset.l) { A.l = kl = b.dataset.l; A.all = false; history.replaceState(history.state, "", S.vurl(km, kl)); shown = "m:" + A.m + "|" + kl; box.querySelector(".al-l").innerHTML = list(); }
      return;
    }
    var t = S.build().teams[shown.split("/")[0]];
    if (b.dataset.y) {
      var h = document.getElementById("mz-team-" + b.dataset.y);
      window.scrollTo({ top: h.getBoundingClientRect().top + window.scrollY - 76, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    } else if (act === "share" && t) share(t);
    else if (act === "years") b.parentNode.classList.add("all");
  });
  if (!history.state && window.top === window && history.length > 1 && document.referrer.indexOf(location.origin + "/") === 0) history.replaceState({ mzIn: 1 }, "");
  keep();
  sync();
})();
