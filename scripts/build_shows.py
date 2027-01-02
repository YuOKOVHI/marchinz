#!/usr/bin/env python3
"""ショウデータベースのデータを作り直す。元のDB(marchinz_db.json と schedule_public.json)は読むだけ。

    python3 scripts/build_shows.py [DBのoutフォルダ]

出力: shows/db.js(/shows/ の目次)、shows/y/<年度>.json(演技。開いた年だけ読む)、shows/hist.json(歴代のショウ)、shows/extra.js(トップと団体ページ用)、shows/index.html の db.js?v=
DBが更新されたら、これを実行してコミットする。元DBの誤りはここで直さず、DB側を直す。
"""
import collections as C
import hashlib,json,os,re,sys,unicodedata
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
M=(sys.argv[1] if len(sys.argv)>1 else os.path.expanduser('~/.ai-runtime/work/marchinz_db_merge/out')).rstrip('/')+'/'
dump=lambda x:json.dumps(x,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')

# ---------- 開催の記録 ----------
NG=re.compile(r'marching-library|marching-navi|maido-march|wikipedia',re.I)
TAB={'M協 地方':('協会 地方',''),'M協 都道府県':('協会 都道府県',''),'M協 全国大会':('協会 全国','マーチングバンド'),'M協 ステージ全国大会':('協会 全国','ステージ'),
 'M協 カラーガード・マーチングパーカッション全国大会':('協会 全国','カラーガード・マーチングパーカッション'),'M協 サマーマーチングフェスティバル':('協会 全国','サマーマーチングフェスティバル'),'M協 国際大会':('協会 全国','国際大会'),
 'DCJ All Japan Championships':('DCJ','All Japan Championships'),'DCJ Prelim Open / Tokyo Open':('DCJ','Prelim Open / Tokyo Open'),'DCJ I&E / WGJ':('DCJ','I&E / WGJ'),'DCJ Preview':('DCJ','Preview')}
ST={'開催':'','予定の記録(開催の結果は未確認)':'予定の記録・開催の結果は未確認','開催予定':'開催予定','中止':'中止','延期':'延期','開催(動画審査)':'開催(動画審査)'}
md=lambda d:d[5:].replace('-','.')
def span(a,b):return md(a)+('' if a==b else '–'+(b[8:] if a[:7]==b[:7] else md(b)))
def parts(x):
    o=[]
    for t in x['日程の内訳'].split(' / '):
        m=re.match(r'(\d{4}-\d\d-\d\d)(?:〜(\d{4}-\d\d-\d\d))?\s*(.*)',t)
        if not m:return []
        w=re.sub(r'^第\d+回\S*?大会\s*','',m[3].replace(x['大会名'],'')).strip();w=re.sub(r'[〈(]([^〈〉()]*部[^〈〉()]*)[〉)]',r'\1',w)
        o.append([m[1][:4]+'.'+span(m[1],m[2] or m[1]),w])
    return o
def load_schedule():
    L=json.load(open(M+'公開用/schedule_public.json',encoding='utf-8'));assert L['件数']==len(L['schedule']);o=[]
    for x in L['schedule']:
        c,a=TAB.get(x['大会系列'],(x['大会系列'],''));cut='日程が分かれる' in x['備考'];p=parts(x) if cut else []
        us=[u for u in re.split(r'[\s|]+',x['出典URL']) if u.startswith('http')]
        assert us and not NG.search(x['出典URL']),x['id']
        v=x['会場'];now=x['会場_現在の名称']
        o.append({'i':x['id'],'c':c,'n':x['大会名'],'d':x['開始日'],'a':a or (x['地域'] if c in('協会 地方','協会 都道府県') else ''),
          'w':(md(x['開始日'])+' ほか' if p else md(x['開始日'])+'・'+md(x['終了日'])) if cut else span(x['開始日'],x['終了日']),
          'p':p,'v':v.replace(' | ',' / '),'nv':now if now and now!=v else '','s':ST[x['状態']],'r':x['変更'],'u':us[0]})
    return o

SCHED=load_schedule()

# ---------- 大会結果とショウ ----------
d=json.load(open(M+'marchinz_db.json'));nf=lambda s:unicodedata.normalize('NFKC',s or '')
K=lambda s:re.sub(r'(drum&buglecorps|drum&bugle)$','',re.sub(r'[\s　・･\-‐－"“”\'’]','',nf(s).lower()))
# DBがまだ知らない動画。[演技のID, 動画ID, 秒, 題名]。DBに入ったら、ここから消す
for s,v,t,n in json.load(open(R+'shows/extra-videos.json',encoding='utf-8')):
    assert any(x['show_id']==s for x in d['shows']),s
    if not any(x['show_id']==s and x['動画']=='yt:%s@%d'%(v,t) for x in d['videos']):d['videos'].append({'show_id':s,'動画':'yt:%s@%d'%(v,t),'題名':n})
# DBがまだ知らないショウタイトル(連絡フォームなど)。[演技のID, 題名, 出典]。DBに入ったら、ここから消す
for s,t,n in json.load(open(R+'shows/extra-titles.json',encoding='utf-8')):
    x=[x for x in d['shows'] if x['show_id']==s][0];assert not x['タイトル'],(s,x['タイトル'])
    x.update({'タイトル':t,'タイトル_状態':'解決済(出典確認)','タイトル_出典名':n})
rows=json.load(open(R+'data.json',encoding='utf-8'))['rows']
ER=json.load(open(R+'shows/extra-rows.json',encoding='utf-8'));PICK=C.defaultdict(C.Counter)
# 大会と団体のページには、POV(奏者視点)の動画を入れない。「POVを含む」を押した時だけ出す(本人の指示 2027-01-01)。なので別の欄(pl・mp・hp)に分けておく
VID=re.compile(r'(?:[?&]v=|youtu\.be/|/live/|/embed/|/shorts/)([\w-]{11})')
POV={m[1]:(re.findall(r'【([^【】]+)】\s*$',nf(r['大会名'] or r['元動画タイトル'])) or [''])[0] for r in rows if r['分類']=='POV' for m in [VID.search(r['URL'])] if m}
PT=C.defaultdict(C.Counter)  # POVしか無い団体のID
for r in rows:
    if r['分類']=='POV' and r['団体/チーム名'] and r['団体ID']:PT[K(r['団体/チーム名'])][r['団体ID']]+=1
PT={n:c.most_common(1)[0][0] for n,c in PT.items()}
for n,i in [(r['団体/チーム名'],r['団体ID']) for r in rows if r['分類']!='POV']+[(r[2],r[3]) for r in ER]:
    if n and i:PICK[K(n)][i]+=1
tid={n:c.most_common(1)[0][0] for n,c in PICK.items()}
# DBとサイトで書き方が違う団体
for a,b in {'IPU・環太平洋大学マーチングバンド部':'IPU Marching Band','KANUMA SATSUKI DREAMERS Marchingband':'KANUMA SATSUKI DREAMERS','天理教愛町分教会吹奏楽団':'天理教愛町分教会吹奏楽団','加藤学園高等学校吹奏楽部 Blue Wings':'加藤学園高等学校吹奏楽部 BlueWings'}.items():
    if K(b) in tid:tid.setdefault(K(a),tid[K(b)])
# 国内とDCIに同じ名前の別の団体がある(GENESIS など)。DCIの側は、サイトの国内の団体に結び付けない(POVの側の団体だけ)
MIX=set.intersection(*[{K(s['団体名']) for s in d['shows'] if (s['大会']=='DCI')==x} for x in (True,False)])
def team(s):
    k=K(s['団体名'])
    if k in MIX:return (PT if s['大会']=='DCI' else tid).get(k,'')
    return tid.get(k) or PT.get(k,'')
print('国内とDCIで同じ名前',sorted(MIX))
CN={'M協会':'日本マーチングバンド協会'}
# 協会公式の部門ダイジェストと販売用の総集編は、その団体が映るとは限らないので使わない
DG=set(json.load(open(R+'shows/exclude-videos.json',encoding='utf-8'))['ids'])
DG|={v['動画'][3:14] for v in d['videos'] if re.fullmatch(r'[^|]*映っているかは未確認\)',v.get('出どころ',''))}
# 根拠が二次情報だけの題名・使用曲・得点は、出典の名前(wiki など)をページに書く(本人の返答 2027-01-01「wikiは、wikiと書いて」)
SRC=C.defaultdict(set)
ev={e['event_id']:e for e in d['events']}
span=C.defaultdict(set);S0={s['show_id']:s for s in d['shows']}
VD=C.defaultdict(dict);PV=C.defaultdict(set);PL=C.defaultdict(dict);IM=C.defaultdict(list)
for v in d['videos']:
    m=re.fullmatch(r'yt:([\w-]{11})(?:@(\d+))?',v['動画'])
    if not m or m[1] in DG or v['show_id'] not in S0:continue
    if m[1] in POV:
        PV[v['動画'][3:]].add(v['show_id']);PL[v['show_id']][m[1]]=1;continue
    t=int(m[2] or 0);VD[v['show_id']][(m[1],t)]=v
    if not t:span[m[1]].add(S0[v['show_id']]['event_id'])
for i in d['images']:
    m=re.search(r'ytimg\.com/vi/([\w-]{11})/',i['サムネイルURL'])
    if m and m[1] not in DG|set(POV):IM[i['show_id']].append((3 if '別の出演' in i['種別'] or '未確認' in i['投稿者'] else 1,m[1]))
def sure(st):return not re.search('単独|食い違い|併記',st)
def prize(a):
    a=nf(a);g=re.search(r'(?<!\w)(金|銀|銅)(?:賞|(?=\s|/|$))',a);z=[]
    for t in re.split(r'\s*/\s*',a):
        for u in (re.split(r'[\s・]+',t) if re.search('[ぁ-んァ-ヶ一-龥]',t) and not re.search('[A-Za-z]{3}',t) else [t]):
            u=u.strip()
            if u and not re.fullmatch(r'[金銀銅]賞?|◎|.*[1-9]位|.*一位',u) and u not in z:z.append(u)
    return (g[1]+'賞' if g else ''),z
out=[]
for s in d['shows']:
    sid=s['show_id'];L=[]
    for (v,t),r in VD[sid].items():
        k=2 if t else 3 if len(span[v])>1 or ('未確認' in r.get('出どころ','') and not r.get('出どころの確認')) else 1
        L.append([v,t,k]+([nf(r['題名']).strip()] if r.get('題名') else []))
    L.sort(key=lambda x:(x[2]!=1,x[2]!=2,x[1]))
    c=[(1 if x[2]==1 else 2 if x[2]==3 else 4,x[0]) for x in L]+IM[sid];c.sort(key=lambda x:x[0])
    g,z=prize(s['賞']);tt=s['タイトル'].strip();m=re.fullmatch(r'[「『"“](.+?)[」』"”]',tt);tt=m[1].strip() if m else tt
    songs=[x.strip() for x in re.split(r'\s+/\s+',s['使用曲_作曲者つき'] or s['使用曲']) if x.strip()]
    us=[]
    for u in s['出典'].split():
        h=re.sub(r'^https?://(www\.)?','',u.split('#')[0])
        if not NG.search(u) and re.match(r'https?://[^\s"<>]+$',u) and h not in [x[0] for x in us]:us.append((h,u))
    # この演技の動画が無い時は、別の出演の絵を借りない(動画があるように見えて流れないため)。別の出演へのリンクだけ渡す
    alt='' if L or not c else c[0][1]
    if not L:c=[]
    assert s['show_id'].startswith(s['event_id']+'-') and '||' not in ''.join(songs)+tt,sid
    out.append({'id':sid[len(s['event_id'])+1:],'t':nf(s['団体名']).strip(),'a':s['別表記'],'e':s['event_id'],'d':s['開催日'],'r':s['ラウンド'],'v':'' if s['部門'] in('未確認','(資料に部門名なし)') else s['部門'],'p':s['順位'],'s':s['スコア'],'g':g,'z':z,'w':tt,'m':songs,'b':s['編曲者'],
      'q':{k:1 for k,f in [('p','順位'),('s','スコア'),('w','タイトル'),('m','使用曲'),('b','編曲者'),('g','賞')] if s[f] and not sure(s[f+'_状態'])},
      'f':{k:s[f+'_出典名'] for k,f in [('w','タイトル'),('m','使用曲'),('s','スコア')] if s[f] and s[f+'_出典名']},'h':c[0][1] if c else '','hq':c[0][0] if c else 9,**({'x':alt} if alt else {}),**({'pl':[[v,POV[v]] for v in sorted(PL[sid],key=lambda v:(POV[v],v))]} if PL[sid] else {}),'l':L,'o':team(s),'u':[x[1] for x in us][:5]})
EV={e['event_id']:{'n':e['大会名'],'c':CN.get(e['大会'],e['大会']),'y':e['シーズン年'],'d':e['開始日'],'d2':e['終了日'],'x':'' if e['状態']=='開催' else {'未開催(予定)':'開催予定'}.get(e['状態'],e['状態']),'v':e['会場'].split(' 全部門')[0].split(' Div.')[0]} for e in d['events']}
# 大会元(主催者)のページ。出典のうち、主催者のサイトの物だけ
HOST={'M協会':'japan-mba.org','マーチング祭':'marching-matsuri.com','スリークロス':'marching-matsuri.com','DCJ':'dcjpn.org','DCI':'dci.org'}
OU={e['event_id']:next((u for u in e['出典'].split() if re.match(r'https?://([\w-]+\.)*'+re.escape(HOST[e['大会']])+'/',u)),'') for e in d['events']}
for i,u in OU.items():
    if u:EV[i]['u']=u
# 団体のSNS。「公式」と出してよいのは、判定が「公式」(団体のページなどからのリンクを確認済み)の物だけ
SNH={'Instagram':'instagram.com','YouTube':'youtube.com','Facebook':'facebook.com','X':'x.com','TikTok':'tiktok.com'};SNS={};lost=set()
# 正式なDBの別表記で同じ団体と分かる物だけ
SNA={'創価大学マーチングバンド部 Pride of SOKA':'創価大学 Pride of SOKA','鎌倉国際文理中学校・高等学校マーチングバンド（旧：鎌倉女子大学中等部・高等部）':'鎌倉女子大学中等部・高等部マーチングバンド'}
for x in d['sns']:
    if x['判定']!='公式' or x['媒体'] not in SNH:continue
    n=K(SNA.get(x['団体名'],x['団体名']));i=tid.get(n) or PT.get(n)
    if not i:lost.add(x['団体名']);continue
    u=re.sub(r'^http:','https:',x['URL'].strip()).replace('//twitter.com/','//x.com/')
    if 'profile.php?id=' not in u:u=u.split('?')[0]  # 共有用の印を落とす
    assert re.match(r'https://([\w-]+\.)?'+re.escape(SNH[x['媒体']])+r'/[^\s"<>]+$',u),x
    SNS.setdefault(i,{}).setdefault(x['媒体'],u)
print('公式SNS',sum(len(v) for v in SNS.values()),'件',len(SNS),'団体 / サイトの団体と結び付かない',sorted(lost))
hh=SCHED
# --- 大会の一覧に出す絵と本数、「ショウ」の並び(年度を読み込む前に要る分だけ、ここで決めておく) ---
def num(x):
    m=re.match(r'\d+(?:\.\d+)?',x or '');return float(m[0]) if m else None
od=lambda s:(num(s['p']) or 999,-(num(s['s']) or 0),s['t'])
BE=C.defaultdict(list)
for s in out:BE[s['e']].append(s)
PK={}
for i in sorted(EV,key=lambda i:EV[i]['d'] or EV[i]['y'],reverse=True):
    e=EV[i];l=sorted(BE[i],key=od);e['k']=len(l);e['m']=sum(bool(s['l']) for s in l)
    h=[s for s in l if s['h'] and s['hq']<3] or [s for s in l if s['h'] and s['hq']!=3];e['h']=h[0]['h'] if h else ''
    if any('pl' in s for s in l):  # 「POVを含む」の時の本数と絵
        e['mp']=sum(bool(s['l'] or 'pl' in s) for s in l)
        if not e['h']:e['hp']=next(s['pl'][0][0] for s in l if 'pl' in s)
    # 出場した全団体の結果が公式に残っていない大会。「分かっている団体だけ」と書く
    if l and (e['c']=='日本マーチングバンド協会' and e['y']<='1998' or 'DCJ CHAMPIONSHIP FINAL' in e['n'] and e['y'] in('1997','2003','2005','2007')):e['z']=1
    p,seen=PK.setdefault(e['c'],([],set()))
    for s in l:
        if s['l'] and s['w'] and s['h'] and s['hq']<3 and s['t'] not in seen and s['h'] not in seen and len(p)<16:
            seen|={s['t'],s['h']};p.append([i+'-'+s['id'],s['t'],s['w'],s['h'],1 if s['q'].get('w') else 0,s['f'].get('w','')])
HI=C.defaultdict(dict)
for s in out:
    if s['w']:HI[s['t']+{'スリークロス':'|x','DCI':'|d'}.get(EV[s['e']]['c'],'')].setdefault(EV[s['e']]['y'],[s['e']+'-'+s['id'],s['w']])
HI={k:[[y]+v[y] for y in sorted(v,reverse=True)] for k,v in HI.items() if len(v)>1}
# 団体の一覧: [団体名, 団体ページのID(ショウ動画がある団体だけ), 大会の種類ごとの演技の数, POVを含む時の数(違う時だけ)]
SRV=['日本マーチングバンド協会','マーチング祭','DCJ','スリークロス','DCI'];OWN=set(tid.values());TL={}
for s in out:
    if not(s['l'] or 'pl' in s):continue
    c=EV[s['e']]['c'];x=TL.setdefault((s['t'],c=='DCI' and K(s['t']) in MIX),[s['t'],'',[0]*5,[0]*5]);x[1]=x[1] or (s['o'] if s['o'] in OWN else '')
    x[3][SRV.index(c)]+=1;x[2][SRV.index(c)]+=bool(s['l'])
TL=[x if x[2]!=x[3] else x[:3] for x in sorted(TL.values(),key=lambda x:(-sum(x[2]),x[0]))]
YF=C.defaultdict(list)
for s in out:YF[EV[s['e']]['y']].append(s)
def save(name,val):
    b=dump(val).encode();open(R+'shows/'+name,'wb').write(b);return hashlib.md5(b).hexdigest()[:8]
os.makedirs(R+'shows/y',exist_ok=True)
for f in os.listdir(R+'shows/y'):
    if f[:-5] not in YF:os.remove(R+'shows/y/'+f)
DBj={'n':len(out),'tn':len({s['t'] for s in out}),'vn':sum(bool(s['l']) for s in out),'vt':sum(any(x[2]) for x in TL),'tl':TL,'vnp':sum(bool(s['l'] or 'pl' in s) for s in out),'vtp':len(TL),'e':EV,'h':hh,'p':{k:v[0] for k,v in PK.items()},'yv':{y:save('y/'+y+'.json',YF[y]) for y in sorted(YF,reverse=True)},'hv':save('hist.json',HI)}

# ---------- トップと団体ページ用 ----------
def clean(t):
    t=t.strip();m=re.fullmatch(r'[「『"“”](.+?)[」』"“”]',t);return m[1].strip() if m else t
ok=lambda r:bool(re.search('一致|解決',r['タイトル_状態']));good=set();yr=C.defaultdict(C.Counter);vt={}
for r in d['shows']:
    k=team(r)
    if not r['タイトル'] or r['タイトル_状態']=='食い違い' or not k or r['大会']=='スリークロス':continue
    key=k+'|'+r['シーズン年'];x=clean(r['タイトル']);yr[key][x]+=2 if ok(r) else 1
    if ok(r):good.add((key,x))
    SRC[key,x].add(r['タイトル_出典名'])
for v in d['videos']:
    r=S0.get(v['show_id'])
    if r and r['大会']=='スリークロス' and r['タイトル'] and r['タイトル_状態']!='食い違い' and '@' in v['動画']:
        vt.setdefault(v['動画'][3:],set()).add(clean(r['タイトル']))
        if ok(r):good.add((v['動画'][3:],clean(r['タイトル'])))
vt={k:list(x)[0] for k,x in vt.items() if len(x)==1};Y={k:c.most_common(1)[0][0] for k,c in yr.items()}
# 配信の目次に題名が書いてある演技(DBには無い): 動画@秒→題名
for k,x in {'-VHdkyE0bvE@7530':'Can you dig it?','-VHdkyE0bvE@6770':'Close to you'}.items():assert k not in vt,k;vt[k]=x;good.add((k,x))
EI={e['event_id']:i for i,e in enumerate(d['events'])};ve={}
for v in d['videos']:
    # 「同じ年の作品。この大会の映像かは未確認」の動画は、その大会の映像として扱わない
    if v['show_id'] in S0 and '同じ年の作品' not in v.get('出どころ',''):ve.setdefault(v['動画'][3:],set()).add(EI[S0[v['show_id']]['event_id']])
# サイトに動画が無い昔の年の題名は、トップと団体ページでは使わない
lo={}
for i,t,dd in [(r['団体ID'],r['元動画タイトル'] or r['大会名'],r['配信日']) for r in rows]+[(r[3],r[5],r[4]) for r in ER]:
    for y in re.findall(r'(?:19|20)\d\d',nf(t)+' '+str(dd)[:4]):lo[i]=min(lo.get(i,'9999'),y)
Y={k:x for k,x in Y.items() if k.split('|')[1]>=str(int(lo.get(k.split('|')[0],'9999'))-1)}
# 動画のページから、その演技の得点・順位・使用曲へ行くための対応(1つに決まる動画だけ)
vs=C.defaultdict(set)
for s in out:
    for x in s['l']:
        if x[2]!=3:vs[x[0]+('@%d'%x[1] if x[1] else '')].add(s['e']+'-'+s['id'])
for v,x in PV.items():vs[v]|=x  # POVの動画のページからも、その年の演技の得点・使用曲へ行ける
HV=json.load(open(R+'shows/heroes.json',encoding='utf-8'))  # scripts/pick_heroes.py が選んだ、団体ページの絵
X={'sns':SNS,'hero':{k:v for k,v in HV.items() if v[3]>-900},'rows':ER,'gone':json.load(open(R+'shows/exclude-videos.json',encoding='utf-8'))['gone'],
   'ev':{'s':{k:min(x) for k,x in sorted(vs.items()) if len(x)==1},'e':[[e['大会名'],e['シーズン年'],e['開始日'],OU[e['event_id']]] for e in d['events']],'v':{k:min(x) for k,x in sorted(ve.items()) if len(x)==1}},
   'show':{'y':Y,'f':{k:' / '.join(sorted(SRC[k,x])) for k,x in Y.items() if '' not in SRC[k,x]},'v':dict(sorted(vt.items())),'q':{k:1 for k,x in list(Y.items())+sorted(vt.items()) if (k,x) not in good}}}
def put(name,var,val,page):
    js='/* scripts/build_shows.py が作る。手で直さない */\nwindow.'+var+'='+dump(val)+';\n'
    open(R+'shows/'+name,'w',encoding='utf-8').write(js);v=hashlib.md5(js.encode()).hexdigest()[:10]
    h=open(R+page,encoding='utf-8').read();h2,n=re.subn(re.escape(name)+r'\?v=[\w.-]+',name+'?v='+v,h);assert n==1,(page,name,n)
    if h2!=h:open(R+page,'w',encoding='utf-8').write(h2)
    print(name,len(js.encode())//1024,'KB')
put('db.js','DB',DBj,'shows/index.html');put('extra.js','__MZ_SHOWS_EXTRA',X,'index.html')
bad=re.compile('marching.?library|marching-navi|maido-march|wikipedia|判断待ち',re.I);assert not bad.search(dump(DBj)+dump(X)+dump(out)+dump(HI))
assert sum(len(v) for v in YF.values())==len(out)
assert len(out)==len(d['shows']) and len(EV)==len(d['events'])
assert len({(s['e'],s['id']) for s in out})==len(out)
# ページが href に入れるURLは http(s) だけ(javascript: などを入れない)
assert all(re.match(r'https?://[^\s"<>]+$',u) for s in out for u in s['u']),'演技の出典URL'
assert all(re.match(r'https?://[^\s"<>]+$',u) for u in OU.values() if u),'大会元URL'
print('出典の名前つき',C.Counter(k for s in out for k in s['f']));print('演技',len(out),'大会',len(EV),'開催の記録',len(hh),'絵あり',sum(bool(s['h']) for s in out),'団体ページへ',sum(bool(s['o']) for s in out),'追加の動画',len(X['rows']))
