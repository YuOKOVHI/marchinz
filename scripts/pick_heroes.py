#!/usr/bin/env python3
"""団体ページの大きな絵と、ショウのボタンの絵を選ぶ。人が大きく写っている絵(アップ)を先にする。

    python3 scripts/pick_heroes.py      # 新しい動画の絵だけを取り寄せて調べ、shows/heroes.json を書く
    python3 scripts/build_shows.py      # shows/extra.js に入れる

Mac だけで動く(Vision で人・顔・文字を測る)。画像は ~/.ai-runtime/cache/mz-heroes に置き、サイトには YouTube の画像URLだけを使う。
選ぶのは、その団体だけを撮った動画。配信をまとめた動画の絵は、ほかの団体が写るので使わない。
出力は 動画ID:[絵の番号(0=サムネイル 1〜3=動画の中), 横の中心%, 縦の中心%, 点]。団体と年ごとの1枚は、点のいちばん高い動画をページ側が選ぶ。
手で決めたい時は shows/heroes-fixed.json に同じ形で書く(点を999にすると必ず選ばれ、-999にすると選ばれない)。
"""
import concurrent.futures as F,json,os,re,urllib.error,urllib.request
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/';D=os.path.expanduser('~/.ai-runtime/cache/mz-heroes/');os.makedirs(D,exist_ok=True)
js=lambda p:json.load(open(R+p,encoding='utf-8'))
def name(n):return ['maxresdefault','maxres1','maxres2','maxres3'][n]
def vids():
    x=js('shows/exclude-videos.json');ng=set(x['gone'])|set(x['ids'])
    a={m[1] for r in js('data.json')['rows'] for m in [re.search(r'[?&]v=([\w-]{11})',r['URL'])] if m and r['団体ID'] and r['分類']!='POV' and '&t=' not in r['URL'] and r['種別']=='動画'}
    return sorted((a|{r[6] for r in js('shows/extra-rows.json') if r[3]})-ng)
def fetch(a):
    v,n=a;p=D+v+'.%d.jpg'%n
    if os.path.exists(p):return
    try:b=urllib.request.urlopen('https://i.ytimg.com/vi/%s/%s.jpg'%(v,name(n)),timeout=20).read()
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        b=b''
    open(p,'wb').write(b)
def look(p):
    """絵の中の人・顔・文字を測る"""
    import Vision,Quartz
    from Foundation import NSURL
    h=Vision.VNImageRequestHandler.alloc().initWithURL_options_(NSURL.fileURLWithPath_(p),None)
    q=[Vision.VNDetectHumanRectanglesRequest.alloc().init(),Vision.VNDetectFaceRectanglesRequest.alloc().init(),Vision.VNDetectTextRectanglesRequest.alloc().init(),Vision.VNCalculateImageAestheticsScoresRequest.alloc().init()]
    q[0].setUpperBodyOnly_(True)
    ok,e=h.performRequests_error_(q,None)
    if not ok:return None
    def bx(o):b=o.boundingBox();return [round(x,3) for x in (b.origin.x,1-b.origin.y-b.size.height,b.size.width,b.size.height)]
    L=[[bx(o) for o in (r.results() or [])] for r in q[:3]];s=q[3].results()
    return {'h':L[0],'f':L[1],'t':round(sum(b[2]*b[3] for b in L[2]),3),'a':round(float(s[0].overallScore()),3) if s else 0}
def clean(m):
    """手前の客席の頭(顔が見えず、絵の下の端にかかる小さい人)は、出演者として数えない"""
    return {**m,'h':[b for b in m['h'] if not(b[1]+b[3]>.93 and b[1]>.45 and not any(f[0]>=b[0]-.03 and f[0]+f[2]<=b[0]+b[2]+.03 and f[1]>=b[1]-.05 for f in m['f']))]}
def score(m):
    """アップほど高い。文字の多い絵と、見た目の悪い絵(暗い・ぶれている)は下げる"""
    big=max([b[3] for b in m['h']]+[0]);face=max([b[3] for b in m['f']]+[0])
    return round(min(big,.8)*1.2+min(face,.35)*2.2+m['a']*.5-min(m['t'],.3)*3,3)
def focus(m):
    B=m['f'] and [max(m['f'],key=lambda b:b[3])] or m['h'] and [max(m['h'],key=lambda b:b[2]*b[3])]
    return [round((B[0][0]+B[0][2]/2)*100),round((B[0][1]+B[0][3]*(.5 if m['f'] else .3))*100)] if B else [50,40]
if __name__=='__main__':
    V=vids();P=[(v,n) for v in V for n in range(4)]
    with F.ThreadPoolExecutor(12) as ex:list(ex.map(fetch,P))
    f=D+'look.json';K=json.load(open(f)) if os.path.exists(f) else {}
    for i,(v,n) in enumerate(P):
        k='%s.%d'%(v,n)
        if k not in K:
            p=D+k+'.jpg';K[k]=look(p) if os.path.getsize(p)>5000 else None
            if i%200==0:print(i,len(P),flush=True);json.dump(K,open(f,'w'))
    json.dump(K,open(f,'w'))
    o={}
    for v in V:
        c=[(score(m),n,*focus(m)) for n in range(4) for m in [K['%s.%d'%(v,n)] and clean(K['%s.%d'%(v,n)])] if m]
        if c:
            b=max(c);o[v]=[*b[1:],round(b[0]*100)]
    if os.path.exists(R+'shows/heroes-fixed.json'):o.update(js('shows/heroes-fixed.json'))
    open(R+'shows/heroes.json','w',encoding='utf-8').write('{\n'+',\n'.join(json.dumps(k)+':'+json.dumps(o[k]) for k in sorted(o))+'\n}\n')
    print('動画',len(V),'絵',len(o))
