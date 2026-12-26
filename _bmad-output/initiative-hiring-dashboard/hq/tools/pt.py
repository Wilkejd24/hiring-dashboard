import json,sys,time,subprocess,re,collections,concurrent.futures as cf,datetime
now=int(time.time()*1000);H=float(sys.argv[2]);N=24;st=int(H*3600000/N)
def q(i):
  body={"queryId":"x","timeframe":{"from":now-(i+1)*st,"to":now-i*st},"view":"events","limit":1000,"parameters":{"datasets":["cloudflare-workers"],"filters":[]}}
  d=json.loads(subprocess.run(["curl","-s","-m","40","-X","POST",f"https://api.cloudflare.com/client/v4/accounts/{sys.argv[1]}/workers/observability/telemetry/query","-H","content-type: application/json","-d",json.dumps(body)],capture_output=True,text=True).stdout)
  if not d.get('success',True): print('query failed',i,str(d.get('errors'))[:100])
  return ((d.get('result')or{}).get('events')or{}).get('events')or[]
with cf.ThreadPoolExecutor(5) as x: E=[e for l in x.map(q,range(N)) for e in l]
g=collections.defaultdict(list);w_=collections.defaultdict(list);bad=collections.Counter();warm=[];shown=0
def med(v): v=sorted(v);return f"{v[len(v)//2]:.0f}/{v[min(len(v)-1,int(len(v)*.9))]:.0f}"
for e in E:
  w=e.get('$workers')or{};m=e.get('$metadata')or{};src=e.get('source')
  if w.get('scriptName')!='hiring-dashboard-preview':continue
  t=datetime.datetime.fromtimestamp(e['timestamp']/1000,datetime.UTC).strftime('%H:%M:%S')
  if m.get('level') in('error','warn') or w.get('outcome') not in(None,'ok'): bad[(m.get('message')or str(src))[:120]]+=1
  s=json.dumps(src) if src else ''
  if 'page_timing' in s or 'page_timing' in (m.get('message')or ''):
    if shown<1: print('sample',s[:500]);shown+=1
    slow=re.search(r'totalMs\W+(\d+)',s)
    if slow and int(slow[1])>=2000: print('SLOW',t,s[:700])
    f=lambda k:(re.search(k+r'\W+([\w./\[\]-]+)',s) or [None,None])[1]
    try: g[(f('route'),f('kind'))].append({k:float(f(k)) for k in('statements','connections','peakOpen','dbWaitMs','busiestConnectionMs','totalMs')})
    except Exception: bad['unparsed page_timing']+=1
  if w.get('eventType')=='fetch' and w.get('wallTimeMs') is not None:
    r=w['event']['request'];n=(r.get('cf')or{}).get('requestHeaderNames')or[];p=re.sub(r'[0-9a-f]{8}-[0-9a-f-]{27}|REDACTED','ID',re.sub(r'https?://[^/]+','',r.get('path')or r.get('url')or'')).split('?')[0]
    ua=str(r.get('headers')or{})
    if 'cookie' in n or p in('/jobs','/jobs/ID','/embed/jobs','/sign-in'): w_[('staff' if 'cookie' in n else 'anon','prefetch' if 'next-router-prefetch' in n else 'click' if 'rsc' in n else r.get('method'),p[-45:])].append((w['wallTimeMs'],w.get('cpuTimeMs')or 0))
print('events',len(E),'problems',bad.most_common(8))
for k,v in sorted(w_.items(),key=lambda x:-len(x[1]))[:28]:print(len(v),*k,'wall',med([a for a,_ in v]),'cpu',med([b for _,b in v]))
print('--page_timing (median/p90)')
for k,v in sorted(g.items(),key=lambda x:-len(x[1])):print(len(v),*k,*[f"{c}={med([r[c] for r in v])}" for c in v[0]])
