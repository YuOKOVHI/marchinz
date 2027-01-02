/* トップのショウ動画エリア。データは core.js(サイトの一覧)と extra.js(正式なDB)から作る */
(function(){
"use strict";
var X=window.__MZ_SHOWS_EXTRA,MZ_EV=X&&X.ev,MZ_SHOW=X&&X.show,MZ=null,EV,evs,vids,home,ts,teams,pov,op={team:{},event:{}},pk=null,hb=null;
if(!X||!window.MZShow||!document.getElementById("swW"))return;
var $=function(i){return document.getElementById(i)},W=$("swW"),list=[],shown=0,
 NR=window.matchMedia("(max-width:899px)"),Z=function(m){return{m:m||"all",f:"",c:"",y:"",part:"",o:"",e:"",ab:true}},st=Z();
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return"&#"+c.charCodeAt(0)+";"})}
var G=[["j","日本マーチングバンド協会"],["m","マーチング祭"],["x","MIX3"],["d","DCJ"],["o","DCI・海外"],["p","POV"],["t","団体公式"]],GN={};G.forEach(function(g){GN[g[0]]=g[1]});
function newest(a,b){return a.date<b.date?1:a.date>b.date?-1:a.t-b.t}

/* 題名から「大会 × 年」を決める。決められない動画(CM・Vlog など)と、POV は大会に入れない */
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
  a=[["Div.1 FINAL",/Div\.1 FINAL|スリークロス\s*Div\.1/i],["九州",/九州/],["関西",/関西/],["東北",/東北/],["関東",/関東/],["東海",/東海/],["滋賀",/滋賀/],["長野",/長野/],["青森",/青森/],["和歌山",/和歌山/],["山形",/山形/],["横須賀",/横須賀/],["埼玉",/埼玉/],["神奈川",/神奈川/],["FINAL",/FINAL|ALL JAPAN|横浜/i]].filter(function(x){return x[1].test(t)})[0];
  return a?["MIX3 "+a[0],y]:null}
 if(/MARCHING\s*祭|マーチング祭|MATSURI|オープン|OPEN|EXHIBITION/i.test(t)){a=A.filter(function(x){return x[1].test(t)})[0];return a?["マーチング祭 "+a[0],y]:null}
 return null;
}
/* POV しか無くても国内と分かる団体 */
var HOME=/[ぁ-んァ-ヶ一-龥]|^(IPU|Aimachi) /;
/* 正式なDBに同じ動画がある大会は、DBの大会名・年・開催日を使う(MZ_EV: 動画→大会)。無い大会は題名から決めた名前のまま */
function prep(){
MZ=window.MZShow.build();EV={};var EK={};MZ.rows.forEach(function(r){
 r.g=r.c==="m"&&r.src==="DrumcorpsfunTV"?"d":r.c;r.tn=MZ.norm(r.team+" "+r.disp);
 r.ev=r.ey=undefined;if(r.c==="p")return;r.dbe=MZ_EV.v[r.vid+(r.t?"@"+r.t:"")];r.ek=(evOf(r)||[]).join(" ");if(r.dbe!=null&&r.ek)EK[r.ek]=r.dbe});
MZ.rows.forEach(function(r){if(r.c==="p")return;var i=r.dbe!=null?r.dbe:EK[r.ek],o=i!=null?MZ_EV.e[i]:null,k=o?[o[0],o[1]]:evOf(r);if(!k)return;
 var id=o?o[0]:k.join(" "),g=r.g==="t"?/^DCJ|ALL JAPAN/.test(id)?"d":/MIX3|スリークロス/.test(id)?"x":/全国大会|協会/.test(id)?"j":"m":r.g,e=EV[id]||(EV[id]={id:id,y:k[1],g:g,date:o?o[2]:"",u:o&&o[3]||window.MZShow.ORG[g]||"",db:!!o,old:{},rows:[]});r.ev=id;r.ey=k[1];if(r.ek)e.old[r.ek]=1;
 e.rows.push(r);if(!o&&r.date>e.date)e.date=r.date});
evs=Object.keys(EV).map(function(k){var e=EV[k];e.n=MZ.norm(e.id+" "+e.y+" "+Object.keys(e.old).join(" ")+" "+GN[e.g]+(e.g==="j"?" JMBA M協会 ":" ")+Object.keys(e.rows.reduce(function(m,r){m[r.title]=1;return m},{})).join(" "));
 e.rows.sort(newest);e.th=(e.rows.filter(function(r){return r.k==="v"&&r.team})[0]||e.rows[0]).vid;return e}).sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:0});

/* 1本の動画=1枚。ライブ配信は1枚にまとめる */
var seen={};vids=[];MZ.rows.slice().sort(newest).forEach(function(r){if(seen[r.vid])return;seen[r.vid]=1;var e=MZ.events[r.vid];
 vids.push({r:r,live:e&&e.ch.length>1?e:null,g:r.g,date:r.date,y:r.y,vid:r.vid})});
/* 開いた時: 各分類の新しい動画を1本ずつ順番に */
home=[];var qs=["t","m","j","d","x","o","p"].map(function(g){return vids.filter(function(v){return v.g===g})});
for(var i=0;home.length<vids.length;i++)qs.forEach(function(a){if(a[i])home.push(a[i])});
/* 団体。POV は入れない(本人の決定 2027-01-02)。団体だけを撮った動画がある団体を先に、新しい順 */
ts=MZ.teamList.map(function(t){var l=t.rows.filter(function(r){return r.c!=="p"});return{id:t.id,name:t.name,n:t.n,cats:t.cats,years:t.years,rows:l}}).filter(function(t){return t.rows.length});
teams=ts.map(function(t){var v=t.rows.filter(function(r){return r.k==="v"})[0];return{t:t,r:v||t.rows[0],own:v?1:0,yy:t.years,gr:groups(t)}}).sort(function(a,b){return b.own-a.own||(a.r.date<b.r.date?1:a.r.date>b.r.date?-1:0)});
pov=vids.filter(function(v){return v.g==="p"});
/* POV の国内・海外。動画には別が書かれていないので団体で決める(groups と同じ決め方) */
var by={};MZ.rows.forEach(function(r){(by[r.team]=by[r.team]||[]).push(r)});
pov.forEach(function(v){var t=v.r.team;v.far=by[t].some(function(r){return r.c==="o"})||by[t].every(function(r){return r.c==="p"})&&!HOME.test(t)});
}

/* 団体の一覧の3つの見出し。1つの団体の動画を、MIX3・海外・それ以外に分けて数える */
var TG=[["m","国内"],["x","MIX3"],["o","海外"]];
function groups(t){
 var g={m:[],x:[],o:[]};
 t.rows.forEach(function(r){var e=r.ev&&EV[r.ev];g[r.c==="x"||e&&e.g==="x"?"x":r.c==="o"||e&&e.g==="o"?"o":"m"].push(r)});
 return g}
function inG(g,s){return teams.filter(function(x){return x.gr[g].some(function(r){return!s.y||r.y===s.y})&&(!s.f||hit(x.t.n,s.f))}).map(function(x){return{t:x.t,n:inY(x.gr[g],s.y)}})}
function inY(l,y){return y?l.filter(function(r){return r.y===y}).length:l.length}
function team(id){var k=(MZ.teams[id]||{}).id;return ts.filter(function(t){return t.id===k})[0]}
/* 大会の並び(本人の決定 2027-01-02): 協会、マーチング祭、MIX3、DCJ、DCI・海外 */
function byG(a){return G.map(function(g){return{g:g[0],t:g[1],l:a.filter(function(v){return v.e.g===g[0]}).sort(function(x,y){return y.e.y-x.e.y})}}).filter(function(s){return s.l.length})}
function hit(n,f){return f.split(/[\s　]+/).every(function(w){return n.indexOf(MZ.norm(w))>=0})}
function find(s){
 if(s.o||s.e)return(s.e?EV[s.e].rows:team(s.o).rows.slice().sort(newest)).filter(function(r){return!s.y||s.e||r.y===s.y}).map(function(r){return{r:r,vid:r.vid}});
 if(s.m==="event")return evs.filter(function(e){return(!s.c||e.g===s.c)&&(!s.y||e.y===s.y)&&(!s.f||hit(e.n,s.f))}).map(function(e){return{e:e}});
 if(s.m==="team")return teams.filter(function(x){return(!s.y||x.t.rows.some(function(r){return r.y===s.y}))&&(!s.f||hit(x.t.n,s.f))});
 if(s.m==="pov")return pov.filter(function(v){return(s.ab||!v.far)&&(!s.y||v.y===s.y)&&(!s.part||MZ.hasPart(v.r,s.part))&&(!s.f||hit(v.r.n,s.f))});
 if(s.f)return MZ.rows.slice().sort(newest).filter(function(r){return(!s.y||r.y===s.y)&&hit(r.n,s.f)}).map(function(r){return{r:r,vid:r.vid}});
 return s.y?vids.filter(function(v){return v.y===s.y}):home;
}
function item(v){
 if(v.e)return{vid:v.e.th,ev:v.e.id,b:v.e.id,s:(v.e.g==="d"&&!/DCJ/.test(v.e.id)?"DCJ ・ ":"")+v.e.rows.length+"件 ・ "+(!v.e.db&&v.e.date.slice(0,4)-v.e.y>1?v.e.y+"年":MZ.fmt(v.e.date))};
 var r=v.r,L=st.e?"e":st.o?"o":r.c==="p"?"p":"",U=window.MZShow.vurl(window.MZShow.mid(r),L);
 if(v.live)return{vid:r.vid,url:window.MZShow.vurl(r.vid,L),b:v.live.title.split(/[｜|]|\/後援/)[0].trim(),s:v.live.ch.length+"演技 ・ "+MZ.fmt(r.date)};
 var p=MZ.pov(r);
 /* 団体の中では、団体名の代わりにショウタイトルを出す */
 if(st.o){var T=r.c==="p"?p.show:r.c==="x"?MZ_SHOW.v[r.vid+"@"+r.t]:MZ_SHOW.y[r.tid+"|"+(r.ey||r.y)],E=r.c==="p"?["POV",p.part].filter(Boolean).join(" ・ "):r.ev||r.title;
  return{vid:r.vid,url:U,b:T||E,w:T&&r.c!=="p"&&MZ_SHOW.q[r.c==="x"?r.vid+"@"+r.t:r.tid+"|"+(r.ey||r.y)],s:T?E:MZ.fmt(r.date)}}
 return{vid:r.vid,url:U,b:r.team||r.disp||r.title,s:r.c==="p"?["POV",p.part,p.show].filter(Boolean).join(" ・ "):r.ev&&!st.e?r.ev:MZ.fmt(r.date)};
}
/* 「団体」は絵を並べず、名前の一覧にする(並べ方は shows/yomi.js)。見出しごとに、最初は頭だけ */
function names(){
 W.innerHTML=window.MZYOMI.list(TG.map(function(g){return{t:g[1],l:inG(g[0],st),lim:NR.matches?12:15}}),function(v){return v.t.name},function(v){return'<button type="button" class="sw-n" data-o="'+esc(v.t.id)+'"><b>'+esc(v.t.name)+"</b><small>"+v.n.toLocaleString()+"本</small></button>"},op.team)}
/* 「大会」は種類ごとの見出しに分け、新しい大会から1〜2段ずつ */
function events(){
 var Y=window.MZYOMI,w=innerWidth,k=w>=1200?6:w>=900||w<600?4:3,S=byG(list);
 W.innerHTML=(S.length>1?Y.bar(S.map(function(s){return[s.t,s.t==="日本マーチングバンド協会"?"協会":s.t,s.l.length]}),"大会の種類へ移動"," b"):"")+S.map(function(s){var cut=!st.c&&!st.f&&!op.event[s.t]&&s.l.length>k;return Y.head(s.t,s.l.length.toLocaleString()+"大会 ・ 新しい順")+(cut?s.l.slice(0,k):s.l).map(function(v){return tile(v)}).join("")+(cut?Y.all(s.t,s.l.length,"大会"):"")}).join("")}
function tile(v,big){var x=item(v);
 return(x.ev?'<button type="button" data-e="'+esc(x.ev)+'" class="sw-t">':'<div class="sw-t'+(big?" big":"")+'"><a href="'+esc(x.url)+'" data-yt="1">')+'<img alt="" loading="lazy" src="'+MZ.thumb(x.vid,big?"hqdefault":"mqdefault")+'"><span><b>'+(x.w?"<u>"+esc(x.b)+"</u>":esc(x.b))+"</b><em>"+esc(x.s)+"</em></span>"+(x.ev?"</button>":"</a>"+window.MZShow.saveBtn(v.r,x.b,v.live&&v.live.title)+"</div>")}
function more(n){
 if(W.classList.contains("ls")){(st.m==="event"?events:names)();shown=list.length;$("swMore").hidden=true;return}
 $("swMore").textContent="もっと見る";
 var h="";list.slice(shown,shown+n).forEach(function(v,k){h+=tile(v,(NR.matches?!(shown+k):/^(0|1|10|11)$/.test((shown+k)%12))&&list.length>2)});
 shown=Math.min(list.length,shown+n);W.insertAdjacentHTML("beforeend",h);window.MZShow.syncSaves();$("swMore").hidden=!NR.matches||shown>=list.length;
}
function arrows(){if(W.classList.contains("ls")){document.querySelectorAll(".sw-ar").forEach(function(b){b.hidden=true});return}var a=document.querySelectorAll(".sw-ar");a[0].hidden=W.scrollLeft<10;a[1].hidden=W.scrollLeft+W.clientWidth>=W.scrollWidth-10}
function btn(attr,label,n,on,ic){return'<button type="button" class="sw-c" '+attr+(on==null?"":' aria-pressed="'+on+'"')+">"+(ic?'<i class="fa-solid '+ic+'" aria-hidden="true"></i>':"")+'<span class="nm">'+esc(label)+"</span>"+(n==null?"":" <small>"+n.toLocaleString()+"</small>")+"</button>"}
/* 選ぶ欄。見える文字は小さく、選択欄そのものは16pxのまま重ねる(iPhoneは16px未満だと画面が拡大する) */
function opts(id,label,a,cur,all){var t=all||label;return'<span class="sw-p"><span aria-hidden="true">'+a.reduce(function(s,y){return(Array.isArray(y)?y[0]:y)===cur?esc(Array.isArray(y)?y[1]:y):s},t)+'</span><select id="'+id+'" aria-label="'+label+'">'+(all===0?"":'<option value="">'+t+"</option>")+a.map(function(y){var v=Array.isArray(y)?y:[y,y];return'<option value="'+esc(v[0])+'"'+(cur===v[0]?" selected":"")+">"+esc(v[1])+"</option>"}).join("")+"</select></span>"}
/* 団体のボタン4つ(本人の決定 2027-01-02)。「団体」はアップロードが新しい順、ほかは直近の大会に出た団体を動画の多い順。国内3つ、最後に海外を1つだけ */
function picks(m){
 var far=function(t){return!!t.cats.o&&!t.cats.m&&!t.cats.x&&!t.cats.j},day=function(t){return t.rows.reduce(function(d,r){return r.date>d?r.date:d},"")};
 function take(o,n){
  var a=ts.filter(function(t){return far(t)===o&&(o||!t.cats.o)}),out=[];
  if(m==="team")return a.sort(function(x,y){return day(x)<day(y)?1:day(x)>day(y)?-1:y.rows.length-x.rows.length}).slice(0,n);
  a.sort(function(x,y){return y.rows.length-x.rows.length});
  for(var i=0;i<evs.length&&out.length<n;i++)if((evs[i].g==="o")===o)a.forEach(function(t){if(out.length<n&&out.indexOf(t)<0&&evs[i].rows.some(function(r){return r.tid===t.id}))out.push(t)});
  return out}
 return take(false,3).concat(take(true,1))}
var PH={all:"団体名・大会名で探す",event:"大会名で探す",team:"団体名で探す",pov:"団体・楽器で探す"},UN={all:"本",event:"大会",team:"団体",pov:"本"};
function tchip(t){return btn('data-o="'+esc(t.id)+'"',t.name,t.rows.length)}
/* 団体を開いた時: 国内とMIX3の両方に出る団体は内訳。年で絞ったまま開いた時は、外すボタン */
function part(){var x=teams.filter(function(x){return x.t.id===team(st.o).id})[0],a=TG.map(function(g){return[g[1],inY(x.gr[g[0]],st.y)]}).filter(function(a){return a[1]});
 return(a.length>1?'<p class="sw-br">'+a.map(function(b){return b[0]+" "+b[1].toLocaleString()+"本"}).join(" ・ ")+"</p>":"")+(st.y?btn('data-ay="1"',st.y+"年だけ表示中 ・ すべての年を見る"):"")}
/* 一覧から開いたら、開いた所の頭へ。戻ったら、押した行の位置へ */
function seat(){if(sec.getBoundingClientRect().top<0)sec.scrollIntoView({block:"start",behavior:"instant"});var b=$("swS").querySelector("[data-back]");if(b)b.focus({preventScroll:true})}
/* 一覧から団体・大会を開いたら履歴を1つ積み、端末の「戻る」で一覧の元の位置へ。pk=今ひらいている物、hb=画面のボタンで閉じた後の位置 */
function open1(o,e){pk={o:o,e:e,p:[scrollY,W.scrollLeft]};st.o=o;st.e=e}
function mine(){return history.state&&history.state.mzTop}
function hold(p){function f(){W.scrollLeft=p[1];window.scrollTo({top:p[0],behavior:"instant"})}f();setTimeout(f,0)}
function close1(){var was=st.o||st.e,p=pk&&pk.p;pk=null;st.e=st.o="";render();if(!sec.hidden){if(p)hold(p);else seat()}
 var b=[].filter.call(sec.querySelectorAll("[data-o],[data-e]"),function(x){return(x.dataset.o||x.dataset.e)===was})[0];if(b&&!sec.hidden)b.focus({preventScroll:true})}
function again(h){if(h.o?!team(h.o):!EV[h.e])return false;st=Z(h.m);["f","c","y","o","e"].forEach(function(k){st[k]=h[k]||""});pk={o:st.o,e:st.e,p:h.p};$("swQ").value=st.f;return true}
function back(e){
 if(!e.isTrusted||!evs)return;var h=mine(),p=hb;hb=null;
 if(h){if((st.o!==h.o||st.e!==h.e)&&again(h)){render();if(!sec.hidden)seat()}}
 else if(p)hold(p);
 else if(pk&&pk.o===st.o&&pk.e===st.e&&(!location.hash||location.hash==="#top"))close1()}
function render(){
 var m=st.m,In=st.e||st.o;list=find(st);shown=0;W.innerHTML="";W.scrollLeft=0;
 $("swQ").placeholder=PH[m];$("swQ").setAttribute("aria-label",PH[m]);
 var ys=m==="event"?evs:m==="pov"?pov:vids;
 $("swF").innerHTML=btn('data-m="all"',"すべて",null,m==="all")+btn('data-m="team"',"団体",null,m==="team")+btn('data-m="event"',"大会",null,m==="event")+btn('data-m="pov"',"POV",null,m==="pov")+
  (In?"":opts("swY","年",Object.keys(ys.reduce(function(a,v){a[v.y]=1;return a},{})).sort().reverse(),st.y,NR.matches?"すべての年":""));
 var h="";
 if(In)h='<button type="button" class="sw-c is-b" data-back="1"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i><span>'+(m==="event"?"大会の一覧へ":m==="team"?"団体の一覧へ":"戻る")+'</span></button>'+(st.e?'<strong class="sw-now">'+esc(st.e)+"</strong>":'<a class="sw-now" href="/?o='+encodeURIComponent(st.o)+'#videos">'+esc(team(st.o).name)+"&nbsp;›</a>")+'<button type="button" class="sw-c is-sh" data-sh="1"><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>共有</button>';
 else if(NR.matches&&m==="event")h=opts("swC","大会の種類",G.filter(function(g){return evs.some(function(e){return e.g===g[0]})}),st.c,"すべての大会");
 else if(m==="event"&&!st.c)h="";
 else if(m==="event")h=G.filter(function(g){return evs.some(function(e){return e.g===g[0]})}).map(function(g){return btn('data-c="'+g[0]+'"',g[1],evs.filter(function(e){return e.g===g[0]}).length,st.c===g[0])}).join("");
 else if(m==="pov")h=opts("swP","楽器",window.MZShow.PARTS,st.part);
 else{var h2="";if(st.f&&m==="all")h2=evs.filter(function(e){return hit(e.n,st.f)}).slice(0,NR.matches?2:4).map(function(e){return btn('data-e="'+esc(e.id)+'"',e.id,e.rows.length,null,"fa-trophy")}).join("");
  h=m==="team"&&st.f?"":(st.f?ts.filter(function(t){return hit(t.n,st.f)}).slice(0,NR.matches?4:8):picks(m)).map(tchip).join("")+h2}
 $("swV").innerHTML=m==="event"&&!In&&!st.f&&!st.c?'<div class="sw-s sw-pk">'+picks(m).map(tchip).join("")+"</div>":st.o?part():m==="pov"&&!In?'<label class="mz-pv"><input type="checkbox" data-ab'+(st.ab?" checked":"")+"><span>海外を含む</span></label>":"";$("swK").innerHTML=In?window.MZShow.ASK:"";$("swS").innerHTML=h;$("swS").classList.toggle("fx",!In&&!st.f);$("swS").classList.toggle("in",!!In);$("swB").firstChild.textContent=In?"絞り込む":[st.c?GN[st.c]:{event:"大会",team:"団体",pov:"POV"}[m],st.y,st.part].filter(Boolean).join("・")||"絞り込む";$("swS").classList.toggle("sg",!In&&!st.f&&(m==="all"||m==="team"));$("swS").scrollLeft=0;
 $("swN").textContent=list.length.toLocaleString();$("swU").textContent=In||(m==="all"&&st.f)?"件":UN[m];$("swX").hidden=!st.f;
 $("swM").textContent=In||st.f&&m==="all"||m==="pov"||st.y&&m==="all"?"新しい順":m==="event"?"大会を押すと、その動画が並びます":m==="team"?"団体を押すと、その動画が並びます":"";$("swD").hidden=m==="pov";
 $("swO").hidden=!(st.e&&EV[st.e].u);if(st.e)$("swO").href=EV[st.e].u;
 $("swA").hidden=!st.o;if(st.o)$("swA").href="/?o="+encodeURIComponent(st.o)+"#videos";
 W.classList.toggle("ls",(m==="team"||m==="event")&&!In&&list.length>0);W.classList.toggle("es",m==="event"&&!In);if(list.length)more(NR.matches?7:60);else{$("swMore").hidden=true;
  var o=Z("all");o.f=st.f;var n=st.f&&m!=="all"?find(o).length:0;
  W.innerHTML='<div class="sw-0"><span>'+"見つかりませんでした。</span>"+(n?btn('data-k="1"',"すべてから探すと "+n+"件あります"):btn('data-r="1"',"条件を消す"))+"</div>"}
 arrows();
}
var tm,logTm;
function logSearch(q,href,force){
 var s=String(q||"").trim();
 if(!s||!window.MarchinZAdminUgcLog||!window.MarchinZAdminUgcLog.recordVideoSearch)return;
 window.MarchinZAdminUgcLog.recordVideoSearch({query:s,targetHref:href||"/#top",force:!!force})}
$("swQ").addEventListener("input",function(){clearTimeout(tm);clearTimeout(logTm);tm=setTimeout(function(){st.f=$("swQ").value.trim();st.o=st.e="";if(mine())history.replaceState(null,"");render();
 if(st.f)logTm=setTimeout(function(){var q=[st.f,st.y&&st.y+"年",st.part].filter(Boolean).join(" / ");logSearch(q,st.m==="pov"?"/?w=pov#top":"/?sq="+encodeURIComponent(st.f)+"#top",true)},800)},120)});
document.querySelector(".sw").addEventListener("click",function(ev){
 var b=ev.target.closest("button");if(!b)return;var d=b.dataset,q=$("swQ"),had=st.o||st.e;
 if(b.id==="swMore"){more(12);return}
 if(d.yo){op[st.m][d.yo]=1;more();window.MZYOMI.jump(W,d.yo);return}
 if(d.yj){var k=d.yj.slice(0,-1);if(st.m==="team"&&TG.some(function(g){return g[1]===k})&&!op.team[k]){op.team[k]=1;more()}window.MZYOMI.jump(W,d.yj);return}
 if(b.id==="swB"){b.setAttribute("aria-expanded",sec.classList.toggle("op"));return}
 if(d.sh){window.MZShow.share(st.o?{id:st.o,name:team(st.o).name}:{name:st.e,url:"https://marchinz.netlify.app/?ev="+encodeURIComponent(st.e)+"#top"});return}
 if(b.id==="swX"){clearTimeout(logTm);st.f=st.o=st.e=q.value="";render();q.focus()}
 else if(d.m){clearTimeout(logTm);st=Z(d.m);q.value="";render()}
 else if(d.k){var f=st.f;st=Z();st.f=f;render()}
 else if(d.c){clearTimeout(logTm);st.c=st.c===d.c?"":d.c;st.y=st.f=q.value="";render()}
 else if(d.o||d.e){if(d.o?!team(d.o):!EV[d.e]){render();return}
  clearTimeout(logTm);open1(d.o||"",d.e||"");if(d.o&&!b.classList.contains("sw-n"))st.y="";history.pushState({mzTop:{o:st.o,e:st.e,m:st.m,f:st.f,c:st.c,y:st.y,p:pk.p}},"");render();seat();
  if(st.o)logSearch(team(st.o).name,"/?o="+encodeURIComponent(st.o)+"#videos",true);else if(st.e)logSearch(st.e,"/?ev="+encodeURIComponent(st.e)+"#top",true)}
 else if(d.back)close1();
 else if(d.ay){st.y="";render();seat()}
 else if(d.r){clearTimeout(logTm);st=Z(st.m);q.value="";render()}
 else if(b.classList.contains("sw-ar"))W.scrollBy({left:(b.classList.contains("l")?-1:1)*(W.clientWidth+8),behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});
 /* 画面のボタンで閉じた時も、積んだ履歴を1つ戻す(戻るの空振りを残さない) */
 if(had&&!st.o&&!st.e&&mine()){hb=[scrollY,W.scrollLeft];history.back()}});
document.querySelector(".sw").addEventListener("change",function(e){if(e.target.hasAttribute("data-ab")){st.ab=e.target.checked;render();$("swV").querySelector("[data-ab]").focus({preventScroll:true})}if(e.target.id==="swY"){st.y=e.target.value;render()}if(e.target.id==="swC"){st.c=e.target.value;st.y=st.f=$("swQ").value="";render()}if(e.target.id==="swP"){st.part=e.target.value;render();if(st.part)logSearch(st.f?st.f+" / "+st.part:"POV / "+st.part,"/?w=pov#top",true)}});
W.addEventListener("scroll",function(){arrows();if(!NR.matches&&!W.classList.contains("ls")&&shown<list.length&&W.scrollLeft+W.clientWidth*2>W.scrollWidth)more(60)},{passive:true});
W.addEventListener("click",function(e){var a=e.target.closest("a[data-yt]");if(a&&!window.MZShow.plain(e)){at=[scrollY,W.scrollLeft];window.MZShow.open(e,a.getAttribute("href"),1)}});
$("swA").addEventListener("click",window.MZShow.go);
$("swS").addEventListener("click",function(e){var a=e.target.closest("a.sw-now");if(a)window.MZShow.open(e,a.getAttribute("href"))});
/* トップのページが出ている時だけ見せる */
var sec=$("mz-show-wall"),top=$("page-mll");var at=null,popped=false;function vis(){var was=sec.hidden;sec.hidden=top.hidden;if(was&&!sec.hidden){if(popped&&at){var k=at;setTimeout(function(){W.scrollLeft=k[1];window.scrollTo(0,k[0])},60)}at=null}}
/* 動画のページから「戻る」で帰ってきたら、見ていた位置に戻す */
window.addEventListener("popstate",function(e){popped=e.isTrusted;back(e)});
/* 動画のページから使う: 大会ごとの動画と、その大会を選んだトップ */
window.MZShow.evs=function(){if(!evs||MZ!==window.MZShow.build())prep();return EV};
window.MZShow.openEv=function(n){window.MZShow.evs();if(Object.prototype.hasOwnProperty.call(EV,n)){st=Z("event");st.e=n;$("swQ").value="";render()}}
new MutationObserver(vis).observe(top,{attributes:true,attributeFilter:["hidden"]});
/* ほかのページから「?w=pov」「?w=o」「?sq=検索語」で来た時は、その条件を開く */
var w1=new URLSearchParams(location.search),w0=w1.get("w"),ev0=w1.get("ev"),sq0=(w1.get("sq")||"").trim();if(w0==="pov")st=Z("pov");else if(w0==="o"){st=Z("event");st.c="o"}
/* 共有された大会のURL(?ev=大会名#top)。無い名前なら普通のトップ */
function start(){prep();if(ev0&&Object.prototype.hasOwnProperty.call(EV,ev0)){st=Z("event");st.e=ev0}else if(sq0){st.f=sq0;$("swQ").value=sq0}if(mine())again(mine());render()}
NR.addEventListener("change",function(){if(evs)render()});
/* 大会の1段の枚数は幅で変わる */
["(min-width:600px)","(min-width:1200px)"].forEach(function(q){window.matchMedia(q).addEventListener("change",function(){if(evs&&W.classList.contains("es"))render()})});
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[data-mz-wall]");if(!a)return;e.preventDefault();if(!top.hidden){window.scrollTo({top:0,behavior:"smooth"})}else location.hash="#top"});
if(window.MZShow.ready())start();else document.addEventListener("mz:data-refreshed",start,{once:true});
/* 裏で新しい一覧が届いたら、触っていない時だけ並べ直す */
document.addEventListener("mz:data-refreshed",function(){if(!evs)return;var k=W.scrollLeft;prep();if(st.e&&!EV[st.e]||st.o&&!team(st.o))st=Z();if(k<10&&(W.classList.contains("ls")||shown<=(NR.matches?7:60))&&document.activeElement!==$("swQ"))render()});
})();
