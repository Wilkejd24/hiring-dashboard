import subprocess,re,posixpath as P,collections
import sys; H=sys.argv[1]  # which pieces beside one screen are used from elsewhere: shared.py <commit>
g=lambda *a: subprocess.run(['git',*a],capture_output=True,text=True).stdout
fs=[f for f in g('ls-tree','-r','--name-only','-z',H,'app','components').split('\0') if re.search(r'\.tsx?$',f)]
known={re.sub(r'\.tsx?$','',f):f for f in fs}
users=collections.defaultdict(set)
for f in fs:
    for m in re.findall(r'(?:from|import\()\s*["\']([^"\']+)["\']',g('show',f'{H}:{f}')):
        t=m[2:] if m.startswith('@/') else P.normpath(P.join(P.dirname(f),m)) if m.startswith('.') else None
        t=t and re.sub(r'\.tsx?$','',t)
        if t in known: users[known[t]].add(f)
out=[]
for f,u in users.items():
    if not f.startswith('app/') or re.search(r'(^|/)(page|layout|route)\.tsx?$|actions?\.ts$',f): continue
    d=P.dirname(f)+'/'
    away=[x for x in u if not x.startswith(d)]
    mods={('/'.join(x.split('/')[:3])) for x in away}
    if away: out.append((len(away),len(mods),f))
out.sort(reverse=True)
print(len(out),'pieces beside a screen are used from another folder')
for a,m,f in out[:40]: print(a,'files in',m,'areas:',f)
