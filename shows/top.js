/* トップのショウ動画エリア。データは core.js(サイトの一覧)と extra.js(正式なDB)から作る */
(function(){
"use strict";
var X=window.__MZ_SHOWS_EXTRA,MZ_EV=X&&X.ev,MZ_SCH=X&&X.sch,MZ_SHOW=X&&X.show,MZ=null,EV,evs,vids,home,teams,pov;
if(!X||!window.MZShow||!document.getElementById("swW"))return;
var $=function(i){return document.getElementById(i)},W=$("swW"),list=[],shown=0,
 NR=window.matchMedia("(max-width:899px)"),Z=function(m){return{m:m||"all",f:"",c:"",y:"",part:"",o:"",e:"",l:"",a:""}},st=Z();
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return"&#"+c.charCodeAt(0)+";"})}
var G=[["j","日本マーチングバンド協会"],["m","マーチング祭"],["d","DCJ"],["x","MIX3"],["o","DCI・海外"],["p","POV"],["t","団体公式"]],GN={};G.forEach(function(g){GN[g[0]]=g[1]});
function newest(a,b){return a.date<b.date?1:a.date>b.date?-1:a.t-b.t}

/* 題名から「大会 × 年」を決める。決められない動画(CM・Vlog など)と POV は大会に入れない */
function evOf(r){
 var t=r.title.normalize("NFKC"),y=r.src==="団体公式"?r.y:(/20[12]\d/.exec(t)||[r.y])[0],m,a;
 if(r.c==="p")return null;
 if(r.c==="j")return["マーチングバンド全国大会",r.y];
 if(/prelim/i.test(t))return null;
 if(/DCJ/.test(t))return["DCJ ALL JAPAN",/20th/.test(t)?"2012":y];
 if(r.c==="o")return(m=/^【(20\d\d) ([^】]+)】/.exec(t))?[m[2],m[1]]:null;
 if(/YOKOHAMA FINAL/i.test(t))return["YOKOHAMA FINAL",y];
 var A=[["湘南藤沢",/湘南藤沢|SHONAN/i],["東海",/東海|TOKAI|浜松/i],["奈良",/奈良/],["焼津",/焼津/]];
 if(/MIX3|スリークロス/i.test(t)){
  a=[["Div.1 FINAL",/Div\.1 FINAL|スリークロス\s*Div\.1/i],["九州",/九州/],["関西",/関西/],["東北",/東北/],["関東",/関東/],["東海",/東海/],["滋賀",/滋賀/],["和歌山",/和歌山/],["山形",/山形/],["横須賀",/横須賀/],["埼玉",/埼玉/],["神奈川",/神奈川/],["FINAL",/FINAL|ALL JAPAN|横浜/i]].filter(function(x){return x[1].test(t)})[0];
  return a?["MIX3 "+a[0],y]:null}
 if(/MARCHING\s*祭|マーチング祭|MATSURI|オープン|OPEN|EXHIBITION/i.test(t)){a=A.filter(function(x){return x[1].test(t)})[0];return a?["マーチング祭 "+a[0],y]:null}
 return null;
}
/* 正式なDBに同じ動画がある大会は、DBの大会名・年・開催日を使う(MZ_EV: 動画→大会)。無い大会は題名から決めた名前のまま */
function prep(){
MZ=window.MZShow.build();EV={};var EK={};MZ.rows.forEach(function(r){
 r.g=r.c==="m"&&r.src==="DrumcorpsfunTV"?"d":r.c;r.tn=MZ.norm(r.team+" "+r.disp);
 if(r.c==="p")return;r.dbe=MZ_EV.v[r.vid+(r.t?"@"+r.t:"")];r.ek=(evOf(r)||[]).join(" ");if(r.dbe!=null&&r.ek)EK[r.ek]=r.dbe});
MZ.rows.forEach(function(r){if(r.c==="p")return;var i=r.dbe!=null?r.dbe:EK[r.ek],o=i!=null?MZ_EV.e[i]:null,k=o?[o[0],o[1]]:evOf(r);if(!k)return;
 var id=o?o[0]:k.join(" "),g=r.g==="t"?/^DCJ|ALL JAPAN/.test(id)?"d":/MIX3|スリークロス/.test(id)?"x":/全国大会|協会/.test(id)?"j":"m":r.g,e=EV[id]||(EV[id]={id:id,y:k[1],g:g,date:o?o[2]:"",db:!!o,old:{},rows:[]});r.ev=id;r.ey=k[1];if(r.ek)e.old[r.ek]=1;
 e.rows.push(r);if(!o&&r.date>e.date)e.date=r.date});
evs=Object.keys(EV).map(function(k){var e=EV[k];e.n=MZ.norm(e.id+" "+e.y+" "+Object.keys(e.old).join(" ")+" "+GN[e.g]+(e.g==="j"?" JMBA M協会 ":" ")+Object.keys(e.rows.reduce(function(m,r){m[r.title]=1;return m},{})).join(" "));
 e.rows.sort(newest);e.th=(e.rows.filter(function(r){return r.k==="v"&&r.team})[0]||e.rows[0]).vid;return e}).sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:0});

/* 1本の動画=1枚。ライブ配信は1枚にまとめる */
var seen={};vids=[];MZ.rows.slice().sort(newest).forEach(function(r){if(seen[r.vid])return;seen[r.vid]=1;var e=MZ.events[r.vid];
 vids.push({r:r,live:e&&e.ch.length>1?e:null,g:r.g,date:r.date,y:r.y,vid:r.vid})});
/* 開いた時: 各分類の新しい動画を1本ずつ順番に */
home=[];var qs=["t","m","j","d","x","o","p"].map(function(g){return vids.filter(function(v){return v.g===g})});
for(var i=0;home.length<vids.length;i++)qs.forEach(function(a){if(a[i])home.push(a[i])});
/* 団体のカード。団体だけを撮った動画がある団体を先に、新しい順 */
teams=MZ.teamList.map(function(t){var v=t.rows.filter(function(r){return r.k==="v"})[0];return{t:t,r:v||t.rows[0],own:v?1:0,yy:t.years}}).sort(function(a,b){return b.own-a.own||(a.r.date<b.r.date?1:a.r.date>b.r.date?-1:0)});
pov=vids.filter(function(v){return v.g==="p"});
}

/* 協会の大会は 全国・地方・都道府県 の3段。地方と都道府県は開催の記録(MZ_SCH)を出す */
var LV=[["n","全国大会"],["r","地方大会"],["k","都道府県大会"]],
 AR=[["北海道","北海道"],["東北","青森 岩手 宮城 秋田 山形 福島"],["関東","茨城 栃木 群馬 埼玉 千葉 東京 神奈川 山梨 新潟 長野"],["東海","岐阜 静岡 愛知 三重"],["北陸","富山 石川 福井"],["関西","滋賀 京都 大阪 兵庫 奈良 和歌山"],["中国","鳥取 島根 岡山 広島 山口"],["四国","徳島 香川 愛媛 高知"],["九州","福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島"],["沖縄","沖縄"]],areas=[];
AR.forEach(function(x){areas.push({l:"r",a:x[0]+"大会",s:"地方大会"})});
AR.forEach(function(x){x[1].split(" ").forEach(function(p){areas.push({l:"k",a:p+(p==="北海道"?"":p==="東京"?"都":/京都|大阪/.test(p)?"府":"県")+"大会",s:x[0]})})});
areas.forEach(function(a){a.r=MZ_SCH.filter(function(x){return x.l===a.l&&(a.l==="r"?x.a+"大会":x.a+"大会")===a.a});a.n=window.MZShow.norm(a.a+" 日本マーチングバンド協会 M協会 JMBA")});
function hit(n,f){return f.split(/[\s　]+/).every(function(w){return n.indexOf(MZ.norm(w))>=0})}
function find(s){
 if(s.o||s.e)return(s.e?EV[s.e].rows:MZ.teams[s.o].rows.slice().sort(newest)).filter(function(r){return!s.y||s.e||r.y===s.y}).map(function(r){return{r:r,vid:r.vid}});
 if(s.a)return areas.filter(function(a){return a.a===s.a&&(!s.al||a.l===s.al)})[0].r.map(function(x){return{h:x}});
 if(s.l==="r"||s.l==="k")return areas.filter(function(a){return a.l===s.l&&(!s.f||hit(a.n,s.f))}).map(function(a){return{a:a}});
 if(s.m==="event")return evs.filter(function(e){return(!s.c||e.g===s.c)&&(!s.y||e.y===s.y)&&(!s.f||hit(e.n,s.f))}).map(function(e){return{e:e}}).concat(s.f&&!s.c?areas.filter(function(a){return hit(a.n,s.f)}).map(function(a){return{a:a}}):[]);
 if(s.m==="team")return teams.filter(function(x){return(!s.y||x.yy[s.y])&&(!s.f||hit(x.t.n,s.f))});
 if(s.m==="pov")return pov.filter(function(v){return(!s.y||v.y===s.y)&&(!s.part||MZ.hasPart(v.r,s.part))&&(!s.f||hit(v.r.n,s.f))});
 if(s.f)return MZ.rows.slice().sort(newest).filter(function(r){return(!s.y||r.y===s.y)&&hit(r.n,s.f)}).map(function(r){return{r:r,vid:r.vid}});
 return s.y?vids.filter(function(v){return v.y===s.y}):home;
}
function item(v){
 if(v.e)return{vid:v.e.th,ev:v.e.id,b:v.e.id,s:(v.e.g==="d"&&!/DCJ/.test(v.e.id)?"DCJ ・ ":"")+v.e.rows.length+"件 ・ "+MZ.fmt(v.e.date)};
 if(v.t)return{vid:v.r.vid,t:v.t.id,b:v.t.name,s:v.t.rows.length+"件 ・ "+MZ.fmt(v.t.rows[0].date)};
 var r=v.r;
 if(v.live)return{vid:r.vid,url:"https://www.youtube.com/watch?v="+r.vid,b:v.live.title.split(/[｜|]|\/後援/)[0].trim(),s:v.live.ch.length+"演技 ・ "+MZ.fmt(r.date)};
 var p=MZ.pov(r);
 /* 団体の中では、団体名の代わりにショウタイトルを出す */
 if(st.o){var T=r.c==="p"?p.show:r.c==="x"?MZ_SHOW.v[r.vid+"@"+r.t]:MZ_SHOW.y[r.tid+"|"+(r.ey||r.y)],E=r.c==="p"?["POV",p.part].filter(Boolean).join(" ・ "):r.ev||r.title;
  return{vid:r.vid,url:MZ.yt(r),b:T||E,w:T&&r.c!=="p"&&MZ_SHOW.q[r.c==="x"?r.vid+"@"+r.t:r.tid+"|"+(r.ey||r.y)],s:T?E:MZ.fmt(r.date)}}
 return{vid:r.vid,url:MZ.yt(r),b:r.team||r.disp||r.title,s:r.c==="p"?["POV",p.part,p.show].filter(Boolean).join(" ・ "):r.ev&&!st.e?r.ev:MZ.fmt(r.date)};
}
/* 「団体」は絵を並べず、名前の一覧にする。最初は40団体、ボタンで全部 */
function names(n){
 W.insertAdjacentHTML("beforeend",list.slice(shown,shown+n).map(function(v){return'<button type="button" class="sw-n" data-o="'+esc(v.t.id)+'"><b>'+esc(v.t.name)+"</b><small>"+v.t.rows.length.toLocaleString()+"本</small></button>"}).join(""));
 shown=Math.min(list.length,shown+n);$("swMore").hidden=shown>=list.length;$("swMore").textContent="すべての団体を見る("+list.length.toLocaleString()+")";
}
function more(n){
 if(W.classList.contains("ls"))return names(n);
 $("swMore").textContent="もっと見る";
 var h="";list.slice(shown,shown+n).forEach(function(v,k){if(v.h){var z=v.h;h+='<div class="sw-t no'+(z.s?" st":"")+'"><span><b>'+esc(z.n)+"</b>"+(z.s?"<em><u>"+esc(/^予定の記録/.test(z.s)?"予定・結果は未確認":z.s)+"</u></em>":"")+"<em>"+esc(z.d.slice(0,4)+"."+z.w)+"</em><em>"+esc(z.v||"会場は未確認")+"</em></span></div>";return}
  if(v.a){var y=v.a.r;h+='<button type="button" class="sw-t no" data-a="'+esc(v.a.a)+'" data-al="'+v.a.l+'"><span><b>'+esc(v.a.a)+"</b><em>"+(y.length?"記録 "+y.length+"件 ・ "+(y.length>1?y[y.length-1].d.slice(0,4)+"–":"")+y[0].d.slice(0,4):"記録はまだありません")+"</em></span></button>";return}
  var x=item(v),big=(NR.matches?!(shown+k):/^(0|1|10|11)$/.test((shown+k)%12))&&list.length>2;
  h+=(x.ev||x.t?'<button type="button" data-'+(x.ev?"e":"o")+'="'+esc(x.ev||x.t)+'" class="sw-t'+(big?" big":"")+'">':'<div class="sw-t'+(big?" big":"")+'"><a href="'+esc(x.url)+'" target="_blank" rel="noopener" data-yt="1">')+'<img alt="" loading="lazy" src="'+MZ.thumb(x.vid,big?"hqdefault":"mqdefault")+'"><span><b>'+(x.w?"<u>"+esc(x.b)+"</u>":esc(x.b))+"</b><em>"+esc(x.s)+"</em></span>"+(x.ev||x.t?"</button>":"</a>"+window.MZShow.saveBtn(v.r,x.b,v.live&&v.live.title)+"</div>")});
 shown=Math.min(list.length,shown+n);W.insertAdjacentHTML("beforeend",h);window.MZShow.syncSaves();$("swMore").hidden=!NR.matches||shown>=list.length;
}
function arrows(){if(W.classList.contains("ls")){document.querySelectorAll(".sw-ar").forEach(function(b){b.hidden=true});return}var a=document.querySelectorAll(".sw-ar");a[0].hidden=W.scrollLeft<10;a[1].hidden=W.scrollLeft+W.clientWidth>=W.scrollWidth-10}
function btn(attr,label,n,on,ic){return'<button type="button" class="sw-c" '+attr+(on==null?"":' aria-pressed="'+on+'"')+">"+(ic?'<i class="fa-solid '+ic+'" aria-hidden="true"></i>':"")+esc(label)+(n==null?"":" <small>"+n.toLocaleString()+"</small>")+"</button>"}
/* 選ぶ欄。見える文字は小さく、選択欄そのものは16pxのまま重ねる(iPhoneは16px未満だと画面が拡大する) */
function opts(id,label,a,cur,all){var t=all||label;return'<span class="sw-p"><span aria-hidden="true">'+a.reduce(function(s,y){return(Array.isArray(y)?y[0]:y)===cur?esc(Array.isArray(y)?y[1]:y):s},t)+'</span><select id="'+id+'" aria-label="'+label+'">'+(all===0?"":'<option value="">'+t+"</option>")+a.map(function(y){var v=Array.isArray(y)?y:[y,y];return'<option value="'+esc(v[0])+'"'+(cur===v[0]?" selected":"")+">"+esc(v[1])+"</option>"}).join("")+"</select></span>"}
var TM=["THE FOCUS","湘南ドルフィンズ・マーチングバンド","THE YOKOHAMA SCOUTS","SENDAI Verdures","Bluecoats"],
 PH={all:"団体名・大会名で探す",event:"大会名で探す",team:"団体名で探す",pov:"団体・楽器で探す"},UN={all:"本",event:"大会",team:"団体",pov:"本"};
function tchip(t){return btn('data-o="'+esc(t.id)+'"',t.name,t.rows.length)}
function render(){
 var m=st.m,In=st.e||st.o||st.a;list=find(st);shown=0;W.innerHTML="";W.scrollLeft=0;
 $("swQ").placeholder=PH[m];$("swQ").setAttribute("aria-label",PH[m]);
 var ys=m==="event"?evs:m==="pov"?pov:vids;
 $("swF").innerHTML=btn('data-m="all"',"すべて",null,m==="all")+btn('data-m="event"',"大会",null,m==="event")+btn('data-m="team"',"団体",null,m==="team")+btn('data-m="pov"',"POV",null,m==="pov")+
  (In||st.l==="r"||st.l==="k"?"":opts("swY","年",Object.keys(ys.reduce(function(a,v){a[v.y]=1;return a},{})).sort().reverse(),st.y,NR.matches?"すべての年":""));
 var h="";
 if(In)h='<button type="button" class="sw-c is-b" data-back="1"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i><span>'+(st.a?"戻る":m==="event"?"大会の一覧へ":m==="team"?"団体の一覧へ":"戻る")+'</span></button><strong class="sw-now">'+esc(st.a||st.e||MZ.teams[st.o].name)+"</strong>"+(st.a?"":'<button type="button" class="sw-c is-sh" data-sh="1"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>共有</button>');
 else if(NR.matches&&m==="event")h=opts("swC","大会の種類",G.filter(function(g){return evs.some(function(e){return e.g===g[0]})}),st.c,"すべての大会")+(st.c==="j"?opts("swL","全国・地方・都道府県",LV,st.l||"n",0):"");
 else if(st.c==="j")h='<button type="button" class="sw-c is-b" data-up="1" aria-label="大会の種類へ戻る"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i>協会</button>'+LV.map(function(l){return btn('data-l="'+l[0]+'"',l[1],l[0]==="n"?evs.filter(function(e){return e.g==="j"}).length:areas.filter(function(a){return a.l===l[0]}).length,(st.l||"n")===l[0])}).join("");
 else if(m==="event")h=G.filter(function(g){return evs.some(function(e){return e.g===g[0]})}).map(function(g){return btn('data-c="'+g[0]+'"',g[1],evs.filter(function(e){return e.g===g[0]}).length,st.c===g[0])}).join("");
 else if(m==="pov")h=opts("swP","楽器",window.MZShow.PARTS,st.part);
 else{if(st.f&&m==="all")h=evs.filter(function(e){return hit(e.n,st.f)}).slice(0,NR.matches?2:4).map(function(e){return btn('data-e="'+esc(e.id)+'"',e.id,e.rows.length,null,"fa-trophy")}).join("");
  h+=(st.f?MZ.teamList.filter(function(t){return hit(t.n,st.f)}).slice(0,NR.matches?4:8):TM.map(function(n){return MZ.teamList.filter(function(t){return t.name===n})[0]}).filter(Boolean)).map(tchip).join("")}
 $("swS").innerHTML=h;$("swS").classList.toggle("fx",!In&&!st.f);$("swS").classList.toggle("in",!!In);$("swB").firstChild.textContent=In?"絞り込む":[st.c?GN[st.c]:{event:"大会",team:"団体",pov:"POV"}[m],st.l&&LV.filter(function(l){return l[0]===st.l})[0][1],st.y,st.part].filter(Boolean).join("・")||"絞り込む";$("swS").classList.toggle("sg",!In&&!st.f&&(m==="all"||m==="team"));$("swS").scrollLeft=0;
 $("swN").textContent=list.length.toLocaleString();$("swU").textContent=st.a?"件":st.l==="r"?"地方":st.l==="k"?"都道府県":In||(m==="all"&&st.f)?"件":UN[m];$("swX").hidden=!st.f;
 $("swM").textContent=st.a?(list.length?"公式の資料で確かめた開催の記録 ・ 新しい順":""):In||st.f&&m==="all"||m==="pov"||st.y&&m==="all"?"新しい順":st.l==="r"||st.l==="k"?"大会を押すと、開催の記録が並びます":m==="event"?"大会を押すと、その動画が並びます":m==="team"?"動画の多い順 ・ 団体を押すと、その動画が並びます":"各分類の新しい動画から";
 $("swA").hidden=!st.o;if(st.o)$("swA").href="/?o="+encodeURIComponent(st.o)+"#videos";
 W.classList.toggle("ls",m==="team"&&!In&&list.length>0);if(list.length)more(W.classList.contains("ls")?40:NR.matches?7:60);else{$("swMore").hidden=true;
  var o=Z("all");o.f=st.f;var n=st.f&&m!=="all"?find(o).length:0;
  W.innerHTML='<div class="sw-0"><span>'+(st.a?esc(st.a)+"の記録はまだありません。":"見つかりませんでした。")+"</span>"+(st.a?"":n?btn('data-k="1"',"すべてから探すと "+n+"件あります"):btn('data-r="1"',"条件を消す"))+"</div>"}
 arrows();
}
var tm;$("swQ").addEventListener("input",function(){clearTimeout(tm);tm=setTimeout(function(){st.f=$("swQ").value.trim();st.o=st.e=st.a="";render()},120)});
document.querySelector(".sw").addEventListener("click",function(ev){
 var b=ev.target.closest("button");if(!b)return;var d=b.dataset,q=$("swQ");
 if(b.id==="swMore"){more(W.classList.contains("ls")?list.length:12);return}
 if(b.id==="swB"){b.setAttribute("aria-expanded",sec.classList.toggle("op"));return}
 if(d.sh){window.MZShow.share(st.o?{id:st.o,name:MZ.teams[st.o].name}:{name:st.e,url:"https://marchinz.netlify.app/?ev="+encodeURIComponent(st.e)+"#top"});return}
 if(b.id==="swX"){st.f=st.o=st.e=st.a=q.value="";render();q.focus()}
 else if(d.m){st=Z(d.m);q.value="";render()}
 else if(d.k){var f=st.f;st=Z();st.f=f;render()}
 else if(d.c){st.c=st.c===d.c?"":d.c;st.l=st.y=st.f=q.value="";render()}
 else if(d.o){st.o=d.o;st.e=st.y="";render()}
 else if(d.e){st.e=d.e;st.o="";render()}
 else if(d.l){st.l=d.l==="n"?"":d.l;st.y=st.f=q.value="";render()}
 else if(d.up){st.c=st.l=st.y=st.f=q.value="";render()}
 else if(d.a){st.a=d.a;st.al=d.al;render()}
 else if(d.back){st.e=st.o=st.a="";render()}
 else if(d.r){st=Z(st.m);q.value="";render()}
 else if(b.classList.contains("sw-ar"))W.scrollBy({left:(b.classList.contains("l")?-1:1)*(W.clientWidth+8),behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})});
document.querySelector(".sw").addEventListener("change",function(e){if(e.target.id==="swY"){st.y=e.target.value;render()}if(e.target.id==="swC"){st.c=e.target.value;st.l=st.y=st.f=$("swQ").value="";render()}if(e.target.id==="swL"){st.l=e.target.value==="n"?"":e.target.value;st.y=st.f=$("swQ").value="";render()}if(e.target.id==="swP"){st.part=e.target.value;render()}});
W.addEventListener("scroll",function(){arrows();if(!NR.matches&&!W.classList.contains("ls")&&shown<list.length&&W.scrollLeft+W.clientWidth*2>W.scrollWidth)more(60)},{passive:true});
W.addEventListener("click",function(e){var a=e.target.closest("a[data-yt]");if(a)window.MZShow.play(e,a,a.querySelector("b").textContent)});
$("swA").addEventListener("click",window.MZShow.go);
/* トップのページが出ている時だけ見せる */
var sec=$("mz-show-wall"),top=$("page-mll");function vis(){sec.hidden=top.hidden}
new MutationObserver(vis).observe(top,{attributes:true,attributeFilter:["hidden"]});
/* ほかのページから「?w=pov」「?w=o」で来た時は、その分類を開く */
var w1=new URLSearchParams(location.search),w0=w1.get("w"),ev0=w1.get("ev");if(w0==="pov")st=Z("pov");else if(w0==="o"){st=Z("event");st.c="o"}
/* 共有された大会のURL(?ev=大会名#top)。無い名前なら普通のトップ */
function start(){prep();if(ev0&&EV[ev0]){st=Z("event");st.e=ev0}render()}
NR.addEventListener("change",function(){if(evs)render()});
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[data-mz-wall]");if(!a)return;e.preventDefault();if(!top.hidden){window.scrollTo({top:0,behavior:"smooth"})}else location.hash="#top"});
if(window.MZShow.ready())start();else document.addEventListener("mz:data-refreshed",start,{once:true});
/* 裏で新しい一覧が届いたら、触っていない時だけ並べ直す */
document.addEventListener("mz:data-refreshed",function(){if(!evs)return;var k=W.scrollLeft;prep();if(st.e&&!EV[st.e]||st.o&&!MZ.teams[st.o])st=Z();if(k<10&&shown<=(NR.matches?7:60)&&document.activeElement!==$("swQ"))render()});
})();
