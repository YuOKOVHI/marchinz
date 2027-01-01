/* 団体の一覧を、国内=読みのあいうえお順、海外=その下にアルファベット順で並べる(本人の決定 2027-01-02)。トップ(shows/top.js)と /shows/ の両方が使う。
   団体名に使われている言葉の読みを WORDS に1つずつ書き、左から長い物を先に当てて読みを作る。新しい団体に読めない漢字があれば、国内の最後の「その他」に出る。その時は WORDS に足す。
   先頭の THE は読まない(THE FOCUS は「ふ」)。濁点・小さい字は辞書と同じで、か=が、つ=っ とみなし、のばす音は前の母音にする。
   「要確認」の読みは、団体の公式の読みを確かめていない推測 */
(function(){
/* 白水=はくすい は本人が確認(2027-01-02)。次は「いったんこれで」と了承済みの推測。正しい読みが分かったら直す: 15gals=いちごぎゃるず、上久保=かみくぼ、久住俊介=くすみしゅんすけ、久住=くすみ、井伊田=いいだ、伊井田=いいだ、大城彩苗=おおしろさなえ、尾口泰音=おぐちたいと、泰音=たいと、杏夏=きょうか、希愛=のあ、白石=しろいし、白谷組=しらたにぐみ、白谷一家=しらたにいっか、仲仔=なかこ */
var WORDS="15gals いちごぎゃるず|15ichie いちごいちえ|2024 にせんにじゅうよん|∞bit おーびっと|aimachi あいまち|allure ありゅーる|alpine あるぱいん|angelus あんじぇらす|anba あんば|blue ぶるー|bluujua ぶるーじゅあ|brass ぶらす|brother ぶらざー|c しー|calcifer かるしふぁー|chika ちか|color からー|colors からーず|dears でぃあーず|deep でぃーぷ|der でる|devious でびあす|dg でぃーじー|din でぃん|dreamers どりーまーず|dye だい|elf えるふ|emotion えもーしょん|familia ふぁみりあ|fds えふでぃーえす|finder ふぁいんだー|focus ふぉーかす|fukuoka ふくおか|garnet がーねっと|genesis じぇねしす|glanz ぐらんつ|gluon ぐるーおん|gryphons ぐりふぉんず|guard がーど|harenohi はれのひ|haruka はるか|high はい|hijiri ひじり|hot ほっと|ik あいけー|imperial いんぺりある|infinity いんふぃにてぃ|ipu あいぴーゆー|iris あいりす|ivory あいぼりー|jawamegu じゃわめぐ|jet じぇっと|jinro じんろう|jokers じょーかーず|kae かえ|kaenana かえなな|kanuma かぬま|kāua かうあ|kenta けんた|keys きーず|kouki こうき|legend れじぇんど|lien りあん|lifeguard らいふがーど|ii つー|little りとる|luminas るみなす|lynoir りのあーる|marching まーちんぐ|marchingband まーちんぐばんど|band ばんど|courage かれっじ|brave ぶれいぶ|marm まーむ|mei めい|mii みい|mirai みらい|miyu みゆ|miyumo みゆも|mizuki みずき|mrs みせす|nana なな|naoya なおや|naragaku ならがく|natsuki なつき|ngs48 えぬじーえすよんじゅうはち|ngu えぬじーゆー|nooo のー|noooo のー|north のーす|wind ういんど|novanicity のばにしてぃ|over16 おーばーじゅうろく|phoenix ふぇにっくす|playback ぷれいばっく|poco ぽこ|power ぱわー|project ぷろじぇくと|quints くいんつ|r0x!e ろくしー|radical らでぃかる|re_z0nes れぞねす|react りあくと|reunion りゆにおん|revolt りぼると|ryu りゅう|saruka さるか|satsuki さつき|saya さや|sayahina さやひな|sendai せんだい|shiho しほ|soleil それいゆ|solo そろ|sonic そにっく|soui そうい|spirit すぴりっと|splendore すぷれんどーれ|starfish すたーふぃっしゅ|stellamaris すてらまりす|strelitzia すとれりちあ|studio すたじお|sv えすぶい|svcg えすぶいしーじー|swbe えすだぶりゅーびーいー|t てぃー|takasaki たかさき|team ちーむ|tmb てぃーえむびー|tmecg てぃーえむいーしーじー|toho とうほう|tokushima とくしま|tokyo とうきょう|tonan となん|toyota とよた|tp てぃーぴー|trumping とらんぴんぐ|tt てぃーてぃー|tunaryu つなりゅう|under16 あんだーじゅうろく|uneven あんいーぶん|ung ゆーえぬじー|unity ゆにてぃ|uniön ゆにおん|v ぶい|via びあ|volare ぼらーれ|water うぉーたー|white ほわいと|wolynx うぉりんくす|y わい|yokohama よこはま|robins ろびんす|inspires いんすぱいあーず|scouts すかうつ|yuika ゆいか|yukky ゆっきー|yuuki ゆうき|b びー|j じぇい|s えす|of おぶ|from ふろむ|and あんど|& あんど|jr じゅにあ|percussion ぱーかっしょん|drum どらむ|corps こー|bugle びゅーぐる|三重奏 さんじゅうそう|五重奏 ごじゅうそう|8重奏 はちじゅうそう|木管 もっかん|金管 きんかん|打楽器 だがっき|兄弟姉妹 きょうだいしまい|うるま市立 うるましりつ|具志川 ぐしかわ|高江洲 たかえす|中学高等学校 ちゅうがくこうとうがっこう|中学校高等学校 ちゅうがっこうこうとうがっこう|中学校 ちゅうがっこう|小学校 しょうがっこう|高等学校 こうとうがっこう|中等教育学校 ちゅうとうきょういくがっこう|中等部 ちゅうとうぶ|高等部 こうとうぶ|高校 こうこう|高等 こうとう|中学 ちゅうがく|女子中高 じょしちゅうこう|女子 じょし|中・ ちゅう|有明 ありあけ|大学 だいがく|附属 ふぞく|付属 ふぞく|部 ぶ|吹奏楽部 すいそうがくぶ|吹奏楽団 すいそうがくだん|吹奏楽局 すいそうがくきょく|吹奏楽 すいそうがく|消防音楽隊 しょうぼうおんがくたい|合同 ごうどう|保育園 ほいくえん|幼稚園 ようちえん|音楽 おんがく|市立 しりつ|県立 けんりつ|府立 ふりつ|市 し|県 けん|さいたま市立 さいたましりつ|上里 かみさと|革命 かくめい|探検隊 たんけんたい|三軍 さんぐん|二軍 にぐん|隊 たい|宮城 みやぎ|愉快な仲間達 ゆかいななかまたち|上久保 かみくぼ|久住俊介 くすみしゅんすけ|久住 くすみ|俊介 しゅんすけ|二十歳 はたち|集 つど|井上 いのうえ|井伊田 いいだ|伊井田 いいだ|3 さん|京都外大西 きょうとがいだいにし|京都 きょうと|木津 きづ|仙台 せんだい|青陵 せいりょう|伊藤姉妹 いとうしまい|倉敷 くらしき|翠松 すいしょう|商業 しょうぎょう|全日本 ぜんにっぽん|同好会 どうこうかい|凪 なぎ|創価 そうか|和歌山 わかやま|創志学園 そうしがくえん|加藤学園 かとうがくえん|学園 がくえん|千葉 ちば|敬愛 けいあい|各務野 かかみの|吉祥院 きっしょういん|名古屋 なごや|葵 あおい|名探偵 めいたんてい|南陵 なんりょう|西 にし|香名子 かなこ|四條畷 しじょうなわて|城東 じょうとう|小ブラス しょうぶらす|埼玉栄 さいたまさかえ|夕陽丘 ゆうひがおか|会 かい|大城彩苗 おおしろさなえ|大牟田 おおむた|天理教 てんりきょう|愛町 あいまち|分教会 ぶんきょうかい|太田 おおた|奈良 なら|女武将 おんなぶしょう|宇治 うじ|槇島 まきしま|多賀城 たがじょう|富山 とやま|奥田 おくだ|小堀直哉 こぼりなおや|小川 おがわ|小林 こばやし|瑞季 みずき|大樹 だいき|尾口泰音 おぐちたいと|尾口 おぐち|泰音 たいと|山陽女学園 さんようじょがくえん|岐阜 ぎふ|岡山 おかやま|岩槻 いわつき|集団 しゅうだん|雛 ひな|立 りつ|南部 なんぶ|崎市 たかさきし|東部 とうぶ|干支一周余 えといっしゅうあま|座間 ざま|少女 しょうじょ|御殿場 ごてんば|忘羨 わんしえん|恥 は|屋 や|長女達 ちょうじょたち|旅人 たびびと|明浄学院 めいじょうがくいん|星野学園 ほしのがくえん|星野 ほしの|最高 さいこう|仲間 なかま|仲間達 なかまたち|杏夏 きょうか|東京 とうきょう|実業 じつぎょう|農業 のうぎょう|第二 だいに|東海 とうかい|学院 がくいん|高輪台 たかなわだい|東邦 とうほう|榊 さかき|桃子 ももこ|横浜 よこはま|中田 なかだ|菊名 きくな|三保 みほ|下野庭 しものば|太尾 ふとお|平安 へいあん|本郷 ほんごう|潮田 うしおだ|西谷 にしや|隼人 はやと|橋本 はしもと|希愛 のあ|水戸 みと|浜田 はまだ|沖縄 おきなわ|名護 なご|西原 にしはら|浅草橋 あさくさばし|浅見 あさみ|浜松 はままつ|三方原 みかたはら|湘南 しょうなん|湘南台 しょうなんだい|滝川 たきがわ|猪口将吾 いのぐちしょうご|生駒 いこま|野 の|河合町立 かわいちょうりつ|河合 かわい|第三 だいさん|平群 へぐり|白水 はくすい|白浜 しらはま|白石 しろいし|白谷組 しらたにぐみ|白谷一家 しらたにいっか|石川奈々 いしかわなな|磐田 いわた|神奈川 かながわ|福岡 ふくおか|大濠 おおほり|女学院 じょがくいん|福島 ふくしま|野田 のだ|立正 りっしょう|淞南 しょうなん|笠間 かさま|笹原名津美 ささはらなつみ|精華 せいか|綾北 りょうほく|美濃加茂 みのかも|茨城 いばらき|大洗 おおあらい|葛飾 かつしか|袋井 ふくろい|南 みなみ|観音寺 かんおんじ|大野原 おおのはら|豊田 とよた|轟 とどろき|遊学館 ゆうがくかん|鎌倉 かまくら|関東学院 かんとうがくいん|雲仙 うんぜん|小浜 おばま|青森 あおもり|三沢 みさわ|静岡 しずおか|駒澤 こまざわ|苫小牧 とまこまい|高崎 たかさき|鵠沼 くげぬま|鹿児島 かごしま|龍桜 りゅうおう|永野 ながの|中仔 なかこ|仲仔 なかこ|愛 あい|生 う|輝合 てりあ|the ざ|with うぃず|lifeguardii らいふがーどつー|長崎 ながさき|nagasaki ながさき|戦士 せんし|丘 おか|が丘 がおか|星 ほし|きらきら星 きらきらぼし|環太平洋 かんたいへいよう|7th せぶんす|8ight えいと|a えー|activities あくてぃびてぃーず|advance あどばんす|agasuke あがすけ|ai あい|albireo あるびれお|albireonova あるびれおのゔぁ|nova のゔぁ|all おーる|alumni あるむない|angels えんじぇるす|arts あーつ|bank ばんく|bass べーす|batterys ばってりーず|baywind べいういんど|be びー|beats びーつ|birds ばーず|bit びっと|blaze ぶれいず|bluestone ぶるーすとーん|bluewings ぶるーういんぐす|wings ういんぐす|brass2026 ぶらすにせんにじゅうろく|2026 にせんにじゅうろく|bravers ぶれいばーず|brilliant ぶりりあんと|brilliantmax ぶりりあんとまっくす|max まっくす|bump ばんぷ|burning ばーにんぐ|by ばい|cherry ちぇりー|chinery ちなりー|chitose ちとせ|colorguard からーがーど|crest くれすと|crystal くりすたる|diamind だいあまいんど|doll どーる|dream どりーむ|dreams どりーむず|dreamscouts どりーむすかうつ|drumline どらむらいん|drumline2025 どらむらいんにせんにじゅうご|duo でゅお|education えでゅけーしょん|emerald えめらるど|ensemble あんさんぶる|esteam えすてぃーむ|face ふぇいす|fairies ふぇありーず|falcons ふぁるこんず|galaxy ぎゃらくしー|golden ごーるでん|graceful ぐれいすふる|green ぐりーん|growth ぐろーす|guards がーず|hawks ほーくす|hearts はーつ|humming はみんぐ|illusion いりゅーじょん|magic まじっく|in いん|indigoes いんでぃごーず|instant いんすたんと|is いず|kaiken かいけん|kettama けったま|kings きんぐす|kiss きす|knights ないつ|kobadai こばだい|koh こう|lancers らんさーず|lights らいつ|lily りりー|line らいん|maeno まえの|matsuo まつお|mercury まーきゅりー|mini みに|miyuki みゆき|monster もんすたー|one わん|orion おりおん|pacific ぱしふぃっく|performance ぱふぉーまんす|pillars ぴらーず|player ぷれいやー|pride ぷらいど|produced ぷろでゅーすど|quartetto かるてっと|queen くいーん|queenstar くいーんすたー|quint くいんと|regiment れじめんと|ribbon りぼん|r0x ろっくす|saints せいんつ|sakamoto さかもと|seven せぶん|shelties しぇるてぃーず|shonan しょうなん|shooting しゅーてぃんぐ|shunsuke しゅんすけ|sky すかい|snare すねあ|snareline すねあらいん|soka そうか|sound さうんど|sounds さうんず|south さうす|sphene すふぇーん|splash すぷらっしゅ|star すたー|stars すたーず|stella すてら|strength すとれんぐす|svpercussion えすぶいぱーかっしょん|svteens えすぶいてぃーんず|syu しゅう|teens てぃーんず|tenor てなー|teria てりあ|thirty さーてぃー|to とぅ|union ゆにおん|verdures べるでゅーる|virus ゔぃーるす|winds ういんず|withr うぃずあーる|women うぃめん|youth ゆーす|zoo ずー";
var ABC="えー びー しー でぃー いー えふ じー えいち あい じぇい けー える えむ えぬ おー ぴー きゅー あーる えす てぃー ゆー ぶい だぶりゅー えっくす わい ぜっと".split(" "),NUM="ぜろ いち に さん よん ご ろく なな はち きゅう".split(" ");
var IDX={};WORDS.split("|").forEach(function(w){var i=w.lastIndexOf(" "),k=w.slice(0,i);(IDX[k[0]]=IDX[k[0]]||[]).push([k,w.slice(i+1)])});
Object.keys(IDX).forEach(function(c){IDX[c].sort(function(a,b){return b[0].length-a[0].length})});
var LT=/[0-9a-zÀ-ɏ]/,NOTE=/\((アリュー|オービット|読み:そうい|一期一会|ワン ?シエン)\)/;
function norm(n){return n.normalize("NFKC").trim().toLowerCase().replace(/^["“”'\s]*the\s+/,"").replace(/^the(?=[^\sa-z0-9])/,"").replace(NOTE,"")}
/* 読み。bad は読めなかった字 */
function read(n){
 var s=norm(n),y="",bad=[],i=0;
 while(i<s.length){
  /* 途中に1文字だけの英字(綾北A・B・C)は、読みにせず英字の順で並べる */
  if(i&&/[a-z]/.test(s[i])&&!LT.test(s[i-1])&&!LT.test(s[i+1]||"")){y+=s[i++];continue}
  var c=s[i],hit=(IDX[c]||[]).filter(function(w){var k=w[0],e=i+k.length;
   return s.substr(i,k.length)===k&&!(LT.test(c)&&i&&LT.test(s[i-1]))&&!(LT.test(k[k.length-1])&&e<s.length&&LT.test(s[e]))})[0];
  if(hit){y+=hit[1];i+=hit[0].length;continue}
  if(c>="ァ"&&c<="ヶ")y+=String.fromCharCode(c.charCodeAt(0)-96);
  else if(c>="ぁ"&&c<="ゖ"||c==="ー")y+=c;
  else if(c>="a"&&c<="z")y+=ABC[c.charCodeAt(0)-97];
  else if(c>="0"&&c<="9")y+=NUM[+c];
  else if(/[々一-鿿㐀-䶿]/.test(c))bad.push(c);
  i++}
 return{y:y,bad:bad}}
var SM={"ぁ":"あ","ぃ":"い","ぅ":"う","ぇ":"え","ぉ":"お","っ":"つ","ゃ":"や","ゅ":"ゆ","ょ":"よ","ゎ":"わ","ゕ":"か","ゖ":"か"},VO={"あ":"あかさたなはまやらわ","い":"いきしちにひみり","う":"うくすつぬふむゆる","え":"えけせてねへめれ","お":"おこそとのほもよろを"},V={};
Object.keys(VO).forEach(function(v){VO[v].split("").forEach(function(c){V[c]=v})});
var ROWS=["あいうえお","かきくけこ","さしすせそ","たちつてと","なにぬねの","はひふへほ","まみむめも","やゆよ","らりるれろ","わをん"],MEMO={};
/* k=並べる時の鍵(清音)、r=見出し(あ・か・さ…)。k が同じ時は読みのまま(濁点つき)で比べる */
function info(n){
 if(MEMO[n])return MEMO[n];
 var R=read(n),k="";R.y.normalize("NFD").replace(/[゙゚]/g,"").split("").forEach(function(c){c=SM[c]||c;k+=c==="ー"?V[k[k.length-1]]||"":c});
 var row=ROWS.filter(function(r){return r.indexOf(k[0])>=0})[0];
 return MEMO[n]={y:R.y,k:k,bad:R.bad,r:R.bad.length||!k||!row?"その他":row[0]}}
var lt=function(a,b){return a<b?-1:a>b?1:0};
function home(a,b){var x=info(a),y=info(b);return(x.r==="その他")-(y.r==="その他")||lt(x.k,y.k)||lt(x.y,y.y)||lt(a,b)}
/* 海外。先頭の The は数えない(The Cadets は C) */
function abc(n){return n.normalize("NFKC").trim().toLowerCase().replace(/^the\s+/,"")}
function far(a,b){return lt(abc(a),abc(b))||lt(a,b)}
/* 見出しへ動くボタンの列。a=[見出し, 表示, 数] */
function bar(a,label,cls){return'<div class="yj'+(cls||"")+'" role="group" aria-label="'+label+'">'+a.map(function(x){return'<button type="button" data-yj="'+x[0]+'">'+x[1]+(x[2]==null?"":" <small>"+x[2].toLocaleString()+"</small>")+"</button>"}).join("")+"</div>"}
function head(t,s){return'<h3 class="yh" tabindex="-1" data-yk="'+t+'">'+t+"<small>"+s+"</small></h3>"}
function all(t,n,u){return'<button type="button" class="ya" data-yo="'+t+'">'+t+"の"+u+"をすべて見る("+n.toLocaleString()+")</button>"}
/* 団体の一覧のHTML。国内 → MIX3 → 海外(本人の決定 2027-01-02)。S=[{t:見出し, l:団体の配列, lim:最初に出す数}]、nm=団体名を返す、cell=1団体のHTML、open=全部出している見出し */
function list(S,nm,cell,open){
 S=S.filter(function(s){return s.l.length});
 return(S.length>1?bar(S.map(function(s){return[s.t,s.t,s.l.length]}),"国内・MIX3・海外へ移動"," b"):"")+S.map(function(s){
  var f=s.t==="海外",l=s.l.slice().sort(function(a,b){return(f?far:home)(nm(a),nm(b))}),cut=!open[s.t]&&l.length>s.lim,rs=[],last="";
  if(!f)l.forEach(function(x){var r=info(nm(x)).r;if(rs.indexOf(r)<0)rs.push(r)});
  return head(s.t,l.length.toLocaleString()+"団体 ・ "+(f?"アルファベット順":"あいうえお順"))+(l.length>20&&rs.length>1?bar(rs.map(function(r){return[s.t+r,r]}),s.t+"の頭文字へ移動"):"")+
   (cut?l.slice(0,s.lim):l).map(function(x){var r=f?"":info(nm(x)).r,h=r!==last?'<div class="yr"><h4 class="yk" tabindex="-1" data-yk="'+s.t+r+'">'+r+"</h4>"+(last&&l.length>20?'<button type="button" class="yu" data-yj="'+s.t+'" aria-label="'+s.t+'の頭文字のボタンへ戻る">↑ 頭文字</button>':"")+"</div>":"";last=r;return h+cell(x)}).join("")+(cut?all(s.t,l.length,"団体"):"")}).join("")}
/* 頭文字のボタン: その見出しまで動く */
function jump(box,r){var e=box.querySelector('[data-yk="'+r+'"]');if(!e)return;e.focus({preventScroll:true});e.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})}
window.MZYOMI={info:info,home:home,far:far,list:list,bar:bar,head:head,all:all,jump:jump};
})();
