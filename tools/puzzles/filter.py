"""Pull well-rated candidates out of the Lichess puzzle database (CC0, database.lichess.org).
Usage: python filter.py lichess_db_puzzle.csv.zst cands.json   (a truncated download is fine)"""
import zstandard, io, csv, json, sys, time
from collections import Counter
t=time.time()
out=[];n=0;c=Counter()
raw=zstandard.ZstdDecompressor().stream_reader(open(sys.argv[1],'rb'))
tx=io.TextIOWrapper(raw,encoding='utf-8',errors='replace')
rd=csv.reader(tx)
hdr=next(rd); print(hdr)
try:
    for r in rd:
        n+=1
        if len(r)<8: continue
        rating,dev,pop,plays=map(int,r[3:7]); th=set(r[7].split())
        nm=len(r[2].split())//2
        mate=any(x.startswith('mate') for x in th)
        # pawn endings are rarer, so a little less popular will do
        if 'pawnEndgame' in th and 2<=nm<=4 and not mate and 'equality' not in th and dev<=100 and pop>=85 and plays>=200 and 400<=rating<=1950:
            c['pawn']+=1; out.append(dict(id=r[0],fen=r[1],mv=r[2],r=rating,pop=pop,pl=plays,th=sorted(th),k='pawn'))
        if dev>90 or pop<90 or plays<800 or not 400<=rating<=1950: continue
        ks=[]
        if 'mateIn1' in th: ks.append('mate1')
        elif 'fork' in th and nm in(2,3) and not mate: ks.append('fork')
        elif 'hangingPiece' in th and nm<=2 and 'fork' not in th and not mate: ks.append('hang')
        if 'pin' in th and nm in(2,3) and 'fork' not in th and not mate: ks.append('pin')
        if 'backRankMate' in th and nm<=3: ks.append('back')
        if 'skewer' in th and nm in(2,3) and not mate: ks.append('skewer')
        if ('discoveredAttack' in th or 'discoveredCheck' in th) and nm in(2,3) and not mate: ks.append('reveal')
        if 'sacrifice' in th and nm in(2,3): ks.append('gift')
        # the moment before these blunders, someone was missing a threat (see threats.js)
        if 'mateIn1' in th or 'hangingPiece' in th and nm<=2 and not mate: ks.append('threat')
        for k in ks:
            c[k]+=1
            out.append(dict(id=r[0],fen=r[1],mv=r[2],r=rating,pop=pop,pl=plays,th=sorted(th),k=k))
except Exception as e: print('end:',type(e).__name__,e)
json.dump(out,open(sys.argv[2],'w'))
print(n,c,round(time.time()-t,1),'s')
