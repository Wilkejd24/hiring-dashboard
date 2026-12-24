# This week, drawn again. Needs mockups.py beside it with its files. Made-up people and events.
exec(open('mockups.py').read())
WR,VT,SS,SE='Winter retreat','Volunteer training','Soup Supper','Serving sign-up'
mr=sec('Mark ready'); rd=ok('Ready')
who=lambda t:f'<span style="{MUT};font-weight:500">{t}</span>'
def line(t,sub,w,c,first): return f'<div style="display:flex;justify-content:space-between;align-items:center;gap:14px;min-height:54px;padding:7px 15px;{"" if first else "border-top:1px solid #EEECE8"}"><div><b style="font-weight:600">{t}</b>'+(f'<div style="{MUT};font-size:12.5px">{sub}</div>' if sub else '')+f'</div><span style="display:flex;gap:14px;align-items:center;font-weight:600;font-size:13px">{who(w)}<span style="width:104px;display:flex;justify-content:flex-end">{c}</span></span></div>'
many=f'<div style="background:#FBF0D9;color:#6E4800;padding:8px 15px;font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center">There is room for one, and two are planned.<span style="text-decoration:underline">Move one</span></div>'
def chan(i,n,d,ls,warnt=''):
    body=warnt+''.join(line(*l,q==0) for q,l in enumerate(ls)) if ls else f'<div style="padding:12px 15px;{MUT}">Nothing this week</div>'
    return f'<div class=card style="margin-bottom:14px"><div style="background:{S};padding:10px 15px;display:flex;gap:10px;align-items:center;font-weight:650;font-size:15px"><span style="color:{C};display:flex">{ic(i,19)}</span>{n}<span style="margin-left:auto;font-size:13px;font-weight:600;color:#55514C">{d}</span></div>{body}</div>'
lt=late('2 days late')
w1=shell(0,f'<div class=hd><div><h1 style="font-size:25px">This week</h1><span style="font-weight:600;{MUT}">January 4 to 10 · 6 things to get ready, <span style="color:#9A2F1E">1 late</span></span></div><span style="display:flex;gap:8px"><span class=btn style="background:#fff;color:#24221F;border:1px solid #D4D0CA;padding:8px 12px">Next week{ic("chevron-right",16)}</span>{btn("New request","plus")}</span></div>'
 +chan('share-2','Social','',[(WR+' <span style="margin-left:6px">'+lt+'</span>','Tuesday, January 5','Avery',mr),(SS,'Saturday, January 9','Riley',mr)])
 +chan('mail','Friday email','Friday, January 8',[(WR,'Featured, at the top','Avery',mr),(SE,'Coming up','Riley',rd)])
 +chan('mic','Stage','Sunday, January 10',[(WR,'','Avery',rd),(SE,'','Riley',mr)],many)
 +chan('monitor','Slides','Sunday, January 10',[(WR,'Lobby and before the service','Avery',rd),(SE,'Lobby','Riley',mr),(VT,'Lobby','Jordan',mr)]))
def pl(i,n,d,l): return f'<div class=card style="margin-top:12px"><div style="background:{S};padding:9px 13px;display:flex;gap:8px;align-items:center;font-weight:650"><span style="color:{C};display:flex">{ic(i,17)}</span>{n}<span style="margin-left:auto;font-weight:600;font-size:12.5px;color:#55514C">{d}</span></div><div style="padding:7px 13px 9px">'+''.join(f'<div style="padding:4px 0"><b style="font-weight:600">{x}</b>'+(f'<div style="{MUT};font-size:12.5px">{y}</div>' if y else '')+'</div>' for x,y in l)+'</div></div>'
p=phone2(f'<h1>This week</h1><div style="{MUT};font-weight:600;font-size:13px">January 4 to 10</div>'
 +pl('mail','Friday email','Friday',[(WR,'Featured, at the top'),(SE,'Coming up')])+pl('share-2','Social','Saturday',[(SS,'')])+pl('mic','Stage','Sunday',[(WR,''),(SE,'')])+pl('monitor','Slides','Sunday',[(WR,'Lobby and before the service'),(SE,'Lobby'),(VT,'Lobby')]),'SP')
off,on=f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("inbox",20)}</i>Requests</div>',f'<div style=""><i style="">{ic("list-checks",20)}</i>This week</div>'
assert off in p and on in p,p[-1500:]
p=p.replace(off,f'<div><i>{ic("inbox",20)}</i>Requests</div>').replace(on,f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("list-checks",20)}</i>This week</div>')
page('w1.html',1500,two(cap('1. This week, by channel, soonest first','Anything late comes first, then the channel that goes out next. Inside a channel, the soonest is first too.')+w1,cap('What Sam sees','What is still to come, soonest first.')+p))
q=lambda a,s,w,c:f'<div class=row><div><b>{a}</b><small>{s}</small></div><span style="display:flex;gap:12px;align-items:center;font-weight:500">{w}{c}</span></div>'
h=lambda t:f'<h2 style="font-size:15px;margin:20px 0 8px">{t}</h2>'
tabs=f'<div style="display:inline-flex;background:#EDEBE7;border-radius:8px;padding:3px;font-weight:600;font-size:13px"><span style="background:#fff;color:{C};border-radius:6px;padding:6px 12px">Everything</span><span style="padding:6px 12px;{MUT}">My jobs</span><span style="padding:6px 12px;{MUT}">I asked for</span></div>'
w2=shell(2,f'<div class=hd><h1 style="font-size:25px">Requests</h1>{btn("New request","plus")}</div>{tabs}'
 +h('Needs an answer')+f'<div class=card>{q("Pancake breakfast","Sam Placeholder · Tell people about it · February 13",warn("Answer by Monday"),btn("Answer"))}</div>'
 +h('To make')+f'<div class=card>{q(VT,"Design","Jordan",warn("Send by Friday"))}{q(SE,"Sign-up","Riley",chip("January 12"))}</div>'
 +h('With the design team')+f'<div class=card>{q(SS,"Sent January 5","Riley",chip("Due January 19"))}</div>')
page('w2.html',1240,cap('2. Requests gets shorter','Things to mark ready live only on This week. Requests keeps new requests and things to make, such as designs and sign-ups.')+w2)
