/* 団体ページ。「/?o=団体ID#videos」(今と同じURL)で開く。ほかの条件が付いたURLと「一覧で絞り込む」では、従来の一覧を出す */
(function () {
  "use strict";
  var S = window.MZShow, X = window.__MZ_SHOWS_EXTRA, box = document.getElementById("mz-team"), videos = document.getElementById("page-videos");
  if (!S || !X || !box || !videos) return;
  var esc = S.esc, SHOW = X.show, EV = X.ev, asList = false, shown = "", baseTitle = "", teamTitle = "";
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
    return '<a class="pc" href="' + esc(S.yt(r)) + '" target="_blank" rel="noopener" data-title="' + esc((r.team ? r.team + " " : "") + (t || r.title)) + '"><img loading="lazy" alt="" src="' + S.thumb(r.vid) + '"><span class="tx">' +
      (t ? "<em>" + q(t, k) + "</em>" : "") + "<b>" + esc(place(r, p)) + "</b><i>" + esc(S.fmt(r.date)) + "</i></span></a>";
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
    var named = ys.filter(function (y) { return T[y]; }), yy = Object.keys(t.years).sort(), one = t.rows.filter(function (r) { return r.k === "v"; }), ids = {};
    one.forEach(function (r) { ids[r.vid] = 1; }); ids = Object.keys(ids).slice(0, 50);
    var h = '<section class="banner"><img alt="" src="' + S.thumb(t.rows[0].vid, "hqdefault") + '"><div><button type="button" class="bk" data-act="back">‹ 大会動画へ</button><p class="k">TEAM</p><h2 id="mz-team-h" tabindex="-1">' + esc(t.name) + "</h2><p>" + t.rows.length.toLocaleString() + "本 ・ " + yy[0] + (yy.length > 1 ? "–" + yy[yy.length - 1] : "") + " ・ " +
      Object.keys(t.cats).map(function (c) { return S.CATN[c]; }).join("・") + '</p><div class="act">' +
      (ids.length > 1
        ? '<a class="btn is-main" target="_blank" rel="noopener" href="https://www.youtube.com/watch_videos?video_ids=' + ids.join(",") + '"><i class="fa-solid fa-play" aria-hidden="true"></i>この団体を続けて観る</a>'
        : '<a class="btn is-main" data-yt target="_blank" rel="noopener" data-title="' + esc(t.name) + '" href="' + esc(S.yt(t.rows[0])) + '"><i class="fa-solid fa-play" aria-hidden="true"></i>観る</a>') +
      (tabs(t.id).length ? '<button type="button" class="btn" data-act="list"><i class="fa-solid fa-sliders" aria-hidden="true"></i>絞り込む</button>' : "") + '<button type="button" class="btn" data-act="share"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>共有</button></div></div></section><div class="in">';
    if (named.length > 1) h += '<nav class="shs" aria-label="歴代のショウ">' + named.map(function (y) { return '<button type="button" data-y="' + y + '"><em>' + y + "</em><b>" + q(T[y], t.id + "|" + y) + "</b></button>"; }).join("") + "</nav>";
    ys.forEach(function (y) {
      h += '<div class="sh" id="mz-team-' + y + '"><span class="y">' + y + "</span><h3>" + (T[y] ? q(T[y], t.id + "|" + y) : "ショウ動画") + "</h3><p>" + G[y].length + "本" + (SHOW.f[t.id + "|" + y] && SHOW.y[t.id + "|" + y] === T[y] ? " ・ 題名の出典: " + esc(SHOW.f[t.id + "|" + y]) : "") + '</p></div><div class="grid">' + G[y].map(function (r) { return card(r, T[y], t.id + "|" + y); }).join("") + "</div>";
    });
    return h + (/class="qq"/.test(h) ? '<p class="qn"><span class="qq">点線のショウタイトル</span>は確認中です。</p>' : "") + "</div>";
  }

  /* ---------- 出す・しまう ---------- */
  /* 団体ページになるのは、URL(リンク・共有・戻る)で開いた時だけ。一覧の中で団体を絞り込んだ時は、一覧のまま。
     app.js は URL の o を団体名に直して扱うので、一覧にまだ無い団体の o は消え、同じ名前の団体の o は入れ替わる。
     だから開いた時の o(kept)を控えておき、団体ページの間はそれを正とする */
  var kept = "";
  function keep() { kept = !asList && /^#videos/.test(location.hash) ? new URLSearchParams(location.search).get("o") || "" : ""; }
  function tabs(id) {
    var n = {};
    window.__MARCHINZ_DATA.rows.forEach(function (r) { if (r["団体ID"] === id) n[r["分類"]] = (n[r["分類"]] || 0) + 1; });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; });
  }
  window.addEventListener("popstate", keep); /* app.js より先に読み込むので、先に受け取れる */
  window.addEventListener("hashchange", function () { if (!/^#videos/.test(location.hash)) kept = ""; });
  /* ナビの「大会動画」を押した時は、普通の大会動画ページへ */
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest('a[href="#videos"]')) { kept = ""; if (shown) leave(); } }, true);
  function leave() { kept = ""; var r = document.getElementById("btn-reset-search"); if (r) r.click(); window.scrollTo(0, 0); }
  function wanted() {
    var p = new URLSearchParams(location.search), o = p.get("o") || "";
    if (!kept || videos.hidden || OTHER.some(function (k) { return p.has(k); }) || !S.ready() || !S.build().teams[kept]) return null;
    if (o !== kept) history.replaceState(history.state, "", "?o=" + encodeURIComponent(kept) + "#videos");
    return S.build().teams[kept];
  }
  function sync() {
    var t = wanted();
    if (!t) {
      if (!shown) return;
      shown = ""; box.hidden = true; box.innerHTML = ""; document.documentElement.classList.remove("mz-team-on");
      if (!videos.hidden && baseTitle) document.title = baseTitle;
      return;
    }
    var key = t.id + "/" + t.rows.length;
    if (shown === key) return;
    var first = !shown || shown.split("/")[0] !== t.id;
    if (!shown) baseTitle = document.title;
    teamTitle = t.name + "のショウ動画｜MarchinZ";
    shown = key; box.innerHTML = html(t); box.hidden = false; document.documentElement.classList.add("mz-team-on");
    document.title = teamTitle;
    if (first) window.scrollTo(0, 0);
  }
  document.addEventListener("mz:videos-render", sync);
  document.addEventListener("mz:data-refreshed", sync);
  window.addEventListener("hashchange", sync);
  new MutationObserver(sync).observe(videos, { attributes: true, attributeFilter: ["hidden"] });

  /* site-nav.js があとから付けるページ名を、団体名に戻す */
  new MutationObserver(function () { if (shown && document.title !== teamTitle) { baseTitle = document.title; document.title = teamTitle; } })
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
  function panel(t) {
    if (!D) {
      D = document.createElement("dialog"); D.className = "mz-shr"; D.setAttribute("aria-labelledby", "mz-shr-h"); document.body.appendChild(D);
      D.addEventListener("click", function (e) { if (e.target === D || e.target.closest(".x")) D.close(); });
    }
    var u = url(t), tx = t.name + "のマーチング動画｜MarchinZ";
    D.innerHTML = '<button type="button" class="x" aria-label="閉じる">×</button><h2 id="mz-shr-h">' + esc(t.name) + "を共有</h2><p>" + esc(u) + '</p><div class="go"><button type="button" class="btn is-main" aria-live="polite">リンクをコピー</button><a class="btn" target="_blank" rel="noopener" href="https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent(u) + '">LINE</a><a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(tx) + "&url=" + encodeURIComponent(u) + '">X</a></div>';
    var b = D.querySelector(".is-main");
    b.onclick = function () { copy(u).then(function () { b.textContent = "コピーしました"; }, function () { b.textContent = "上のリンクを長押しでコピー"; }); };
    D.showModal();
  }
  function share(t) {
    if (!navigator.share || !matchMedia("(pointer:coarse)").matches) return panel(t);
    navigator.share({ title: t.name + "｜MarchinZ", text: t.name + "のマーチング動画｜MarchinZ", url: url(t) }).catch(function (x) { if (x.name !== "AbortError") panel(t); });
  }

  box.addEventListener("click", function (e) {
    var b = e.target.closest("button,a"); if (!b) return;
    var t = S.build().teams[shown.split("/")[0]], act = b.dataset.act;
    if (b.dataset.y) {
      var h = document.getElementById("mz-team-" + b.dataset.y);
      window.scrollTo({ top: h.getBoundingClientRect().top + window.scrollY - 76, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    } else if (act === "share" && t) share(t);
    else if (act === "list" && t) {
      /* 一覧は分類ごと。今の分類にこの団体の動画が無い時は、いちばん多い分類で開く */
      var c = tabs(t.id), on = videos.querySelector('[data-category][aria-selected="true"]');
      c = { "スリークロスチーム": "c=x&", "海外": "c=o&", "POV": "c=p&" }[on && c.indexOf(on.dataset.category) >= 0 ? on.dataset.category : c[0]] || "";
      history.pushState(null, "", "?" + c + "o=" + encodeURIComponent(t.id) + "#videos");
      asList = true; window.dispatchEvent(new PopStateEvent("popstate")); asList = false;
      sync(); window.scrollTo(0, 0);
    }
    else if (act === "back") leave();
    else if (b.matches(".pc,[data-yt]")) S.play(e, b, b.dataset.title);
  });
  keep();
  sync();
})();
