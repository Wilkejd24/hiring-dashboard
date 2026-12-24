# This week, drawn again. Needs mockups.py beside it with its files. Made-up people and events.
exec(open('mockups.py').read())
WR,VT,SS,SE='Winter retreat','Volunteer training','Soup Supper','Serving sign-up'
mr=sec('Mark ready'); rd=ok('Ready')
who=lambda t:f'<span style="{MUT};font-weight:500">{t}</span>'
def line(t,sub,w,c,first): return f'<div style="display:flex;justify-content:space-between;align-items:center;gap:14px;min-height:54px;padding:7px 15px;{"" if first else "border-top:1px solid #EEECE8"}"><div><b style="font-weight:600">{t}</b>'+(f'<div style="{MUT};font-size:12.5px">{sub}</div>' if sub else '')+f'</div><span style="display:flex;gap:14px;align-items:center;font-weight:600;font-size:13px">{who(w)}<span style="width:104px;display:flex;justify-content:flex-end">{c}</span></span></div>'
def place(i,n,ls,first,warnt=''):
    return f'<div style="display:grid;grid-template-columns:168px 1fr;{"" if first else "border-top:1px solid #D9D5CF"}"><div style="padding:17px 15px;font-weight:650;display:flex;gap:9px;border-right:1px solid #EEECE8"><span style="color:{C};display:flex">{ic(i,18)}</span>{n}</div><div>{warnt}{"".join(line(*l,q==0) for q,l in enumerate(ls))}</div></div>'
def day(t,ps,s=''): return f'<div style="display:flex;align-items:baseline;gap:9px;margin:20px 0 8px"><h2 style="font-size:16px;margin:0">{t}</h2><span style="{MUT};font-size:13px">{s}</span></div><div class=card>'+''.join(place(*p[:3],q==0,*p[3:]) for q,p in enumerate(ps))+'</div>'
many=f'<div style="background:#FBF0D9;color:#6E4800;padding:8px 15px;font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center">There is room for one, and two are planned.<span style="text-decoration:underline">Move one</span></div>'
lateb=f'<div class=card style="border-color:#E7B9B0"><div style="background:#F9E4E0;color:#9A2F1E;padding:9px 15px;font-weight:650">Late</div>{line(WR,"Social, was due Tuesday","Avery",mr,True)}</div>'
w1=shell(0,f'<div class=hd><div><h1 style="font-size:25px">This week</h1><span style="font-weight:600;{MUT}">January 4 to 10 · 5 things to get ready</span></div><span style="display:flex;gap:8px"><span class=btn style="background:#fff;color:#24221F;border:1px solid #D4D0CA;padding:8px 12px">Next week{ic("chevron-right",16)}</span>{btn("New request","plus")}</span></div>'
 +lateb
 +day('Friday, January 8',[('mail','Friday email',[(WR,'Featured, at the top','Avery',mr),(SE,'Coming up','Riley',rd)])],'Tomorrow')
 +day('Sunday, January 10',[('mic','Stage',[(WR,'','Avery',rd),(SE,'','Riley',mr)],many),('monitor','Slides',[(WR,'Lobby and before the service','Avery',rd),(SE,'Lobby','Riley',mr),(VT,'Lobby','Jordan',mr)])]))
def pl(t,ps): return f'<h2 style="font-size:15px;margin:16px 0 7px">{t}</h2><div class=card>'+''.join(f'<div style="padding:10px 14px;{"" if q==0 else "border-top:1px solid #EEECE8"}"><div style="{MUT};font-weight:650;font-size:12px;display:flex;gap:6px;align-items:center;margin-bottom:3px">{ic(i,14)}{n}</div>{"".join(f"<div style=font-weight:600;padding:3px_0>{x}</div>".replace("3px_0","3px") for x in l)}</div>' for q,(i,n,l) in enumerate(ps))+'</div>'
p=phone2(f'<h1>This week</h1><div style="{MUT};font-weight:600;font-size:13px">January 4 to 10</div>'
 +pl('Friday, January 8',[('mail','Friday email',[WR,SE])])+pl('Sunday, January 10',[('mic','Stage',[WR,SE]),('monitor','Slides',[WR,SE,VT])]),'SP')
off,on=f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("inbox",20)}</i>Requests</div>',f'<div style=""><i style="">{ic("list-checks",20)}</i>This week</div>'
assert off in p and on in p,p[-1500:]
p=p.replace(off,f'<div><i>{ic("inbox",20)}</i>Requests</div>').replace(on,f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("list-checks",20)}</i>This week</div>')
page('w1.html',1500,two(cap('1. This week: what goes out, in the order it goes out','Late things first, then each day. Mark something ready here and it is done. Lobby and pre-service slides share a line.')+w1,cap('What Sam sees','The same week, without the work behind it.')+p))
q=lambda a,s,w,c:f'<div class=row><div><b>{a}</b><small>{s}</small></div><span style="display:flex;gap:12px;align-items:center;font-weight:500">{w}{c}</span></div>'
h=lambda t:f'<h2 style="font-size:15px;margin:20px 0 8px">{t}</h2>'
tabs=f'<div style="display:inline-flex;background:#EDEBE7;border-radius:8px;padding:3px;font-weight:600;font-size:13px"><span style="background:#fff;color:{C};border-radius:6px;padding:6px 12px">Everything</span><span style="padding:6px 12px;{MUT}">My jobs</span><span style="padding:6px 12px;{MUT}">I asked for</span></div>'
w2=shell(2,f'<div class=hd><h1 style="font-size:25px">Requests</h1>{btn("New request","plus")}</div>{tabs}'
 +h('Needs an answer')+f'<div class=card>{q("Pancake breakfast","Sam Placeholder · Tell people about it · February 13",warn("Answer by Monday"),btn("Answer"))}</div>'
 +h('To make')+f'<div class=card>{q(VT,"Design","Jordan",warn("Send by Friday"))}{q(SE,"Sign-up","Riley",chip("January 12"))}</div>'
 +h('With the design team')+f'<div class=card>{q(SS,"Sent January 5","Riley",chip("Due January 19"))}</div>')
page('w2.html',1240,cap('2. Requests gets shorter','Things to mark ready live only on This week. Requests keeps new requests and things to make, such as designs and sign-ups.')+w2)
