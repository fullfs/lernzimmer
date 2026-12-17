import sys
from build import parse_text, parse_ex
t=parse_text(sys.argv[1]); ex,w=parse_ex(sys.argv[2])
low=[s['de'].lower() for s in t['sents']]
bad=0
for e in ex:
    for it in e['items']:
        f=it.get('f')
        if f:
            n=f.lower()
            if not any(n in s for s in low):
                parts=[p for p in n.split() if len(p)>2]
                if not any(all(p in s for p in parts) for s in low): bad+=1; print('NOTFOUND',f)
print('exercises',len(ex),'items',sum(len(e['items']) for e in ex),'wordlists',len(w),'bad',bad)
