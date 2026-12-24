# The calendar, drawn again. Needs mockups.py beside it with its files. Made-up people and events.
exec(open('mockups.py').read())
W=['Happening','Stage','Friday email','Slides','Social']
def bx(t,s,bg,k,sk=None,bd='transparent',i=''): return f'<div style="background:{bg};color:{k};border:1px solid {bd};border-radius:7px;padding:5px 8px;font-size:12.5px;font-weight:600;margin-bottom:5px;line-height:1.35">{t}<span style="display:flex;gap:4px;align-items:center;font-weight:550;font-size:12px;color:{sk or k}">{ic(i,13) if i else ""}{s}</span></div>'
rdy=lambda t:bx(t,'Ready','#E3EDE4','#24221F','#3D5C40',i='check')
todo=lambda t,w:bx(t,w,'#fff','#24221F','#6B6762','#D4D0CA')
due=lambda t,w:bx(t,w,'#FBF0D9','#24221F','#6E4800')
lat=lambda t,w:bx(t,w,'#F9E4E0','#24221F','#9A2F1E')
des=lambda t:bx(t,'Waiting for the design',S,'#24221F',C)
hap=lambda t,d:bx(t,d,'#F0EEEB','#24221F','#55514C')
non=lambda t,d,w='No plan yet':bx(t,d+' · '+w,'#FBF0D9','#24221F','#6E4800')
opn='<div style="border:1px dashed #A9A39B;border-radius:7px;padding:5px 8px;font-size:12.5px;font-weight:600;color:#55514C;margin-bottom:5px">Open</div>'
WR,VT,SS,SE='Winter retreat','Volunteer training','Soup Supper','Serving sign-up'
wk=[('Jan 4 to 10',[hap('Communion','Sunday 10')],[rdy(WR)],[due(WR,'Due Friday · Avery')],[rdy(WR)],[lat(WR,'2 days late · Avery')]),
('Jan 11 to 17',[hap(WR,'Friday 15')],[todo(SE,'Riley')],[todo(SE,'Riley')],[rdy(SE)],[]),
('Jan 18 to 24',[non('Parent night','Friday 22')],[todo(VT,'Jordan')],[todo(VT,'Jordan'),todo(SE,'Riley')],[des(VT)],[des(VT)]),
('Jan 25 to 31',[hap(VT,'Saturday 30')],[todo(SS,'Riley')],[todo(SS,'Riley'),todo(VT,'Jordan')],[des(SS)],[des(SS)]),
('Feb 1 to 7',[non('Serve day','Saturday 6'),hap('Communion','Sunday 7')],[opn],[todo(SS,'Riley')],[des(SS)],[]),
('Feb 8 to 14',[non('Pancake breakfast','Saturday 13','needs an answer')],[todo(SS,'Riley')],[todo(SS,'Riley')],[des(SS)],[des(SS)])]
cal='<div class=card style="display:grid;grid-template-columns:96px 1.25fr repeat(4,1fr)"><div></div>'+''.join(f'<div style="padding:9px 10px;font-weight:650;font-size:13px;border-left:1px solid #EEECE8">{h}</div>' for h in W)
for q,w in enumerate(wk):
    bg='background:#FAF6F3;' if q==0 else ''
    cal+=f'<div style="{bg}padding:10px;font-weight:650;font-size:13px;border-top:1px solid #EEECE8">{w[0]}{"<span style=display:block;font-weight:550;color:#6B6762;font-size:12px>This week</span>" if q==0 else ""}</div>'+''.join(f'<div style="{bg}padding:8px 8px 3px;border-left:1px solid #EEECE8;border-top:1px solid #EEECE8">{"".join(c)}</div>' for c in w[1:])
cal+='</div>'
nav2=f'<span style="display:flex;gap:8px">{sec("Earlier","chevron-left")}<span class=btn style="background:#fff;color:#24221F;border:1px solid #D4D0CA;padding:8px 12px">Later{ic("chevron-right",16)}</span>{btn("New request","plus")}</span>'
ev=lambda a,d:f'<div class=row><div><b>{a}</b><small>{d}</small></div><span style="display:flex;gap:8px">{btn("Plan it")}{sec("Doesn’t need it")}</span></div>'
k1=shell(1,f'<div class=hd><div><h1 style="font-size:25px">Calendar</h1><span style="font-weight:600;color:#9A2F1E">1 thing is late</span></div>{nav2}</div><div class=card style="margin-bottom:18px;border-color:#E2CFA0"><div style="background:#FBF0D9;color:#6E4800;padding:10px 15px;font-weight:650;display:flex;gap:9px;align-items:center">{ic("circle-alert",18)}2 events have no plan yet</div>{ev("Parent night","Friday, January 22")}{ev("Serve day","Saturday, February 6")}<div class=row style="{MUT};font-size:13px">Weekly groups, room use and time off are left out.<span style="color:{C}">Show them</span></div></div>{cal}')
def wkp(t,h,g):
    hl=lambda x:f'<div style="{MUT};font-weight:650;font-size:12px;padding:10px 14px 0">{x}</div>'
    r=lambda a,s,c='':f'<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:5px 14px 9px"><div><b style="font-weight:600">{a}</b><div style="{MUT};font-size:13px">{s}</div></div>{c}</div>'
    return f'<h2 style="font-size:15px;margin:16px 0 7px">{t}</h2><div class=card>{hl("Happening")}{"".join(r(*x) for x in h)}<div style="border-top:1px solid #EEECE8"></div>{hl("Going out")}{"".join(r(*x) for x in g)}</div>'
Y=mine('Yours')
p=phone2(f'<h1>Calendar</h1>'
 +wkp('This week',[('Communion','Sunday, January 10')],[(WR,'Stage, Friday email, slides, social')])
 +wkp('January 11 to 17',[(WR,'Friday, January 15')],[(SE,'Stage, Friday email, slides')])
 +wkp('January 18 to 24',[('Parent night','Friday, January 22')],[(VT,'Stage, Friday email, slides, social'),(SE,'Friday email')])
 +wkp('January 25 to 31',[(VT,'Saturday, January 30')],[(SS,'Stage, Friday email, slides, social',Y),(VT,'Friday email')]),'SP')
off,on=f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("inbox",20)}</i>Requests</div>',f'<div style=""><i style="">{ic("calendar",20)}</i>Calendar</div>'
assert off in p and on in p
p=p.replace(off,f'<div><i>{ic("inbox",20)}</i>Requests</div>').replace(on,f'<div style="color:#302F2E"><i style="background:{C};color:#fff">{ic("calendar",20)}</i>Calendar</div>')
page('k1.html',1560,two(cap('1. What is happening, and what we are saying about it','Each week shows the events first, then what goes out for them, who has it and whether it is ready. The yellow list is only for you.')+k1,cap('What Sam sees','The same weeks, without the work behind them.')+p))
k2=shell(1,f'<div style="font-weight:600;color:{C};margin-bottom:8px">‹ Calendar</div><h1 style="font-size:25px;margin-bottom:18px">Parent night</h1><div style="display:grid;gap:18px">'
 +f'<div style="background:{S};color:{C};border-radius:9px;padding:10px 14px;font-weight:600;display:flex;gap:9px;align-items:center">{ic("calendar",18)}The first four are filled in from Planning Center.</div>'
 +grid(2,inp('What is it for?','Parent night')+inp('When is it?','Friday, January 22',i='calendar'))
 +grid(2,inp('What time?','6:30 PM')+inp('Where is it?','Room 12'))
 +inp('Who is it for?','Such as: parents of kids in elementary school',1)
 +tiles(5,['Tell people about it'])
 +part('megaphone','Tell people about it',inp('Why would someone want to come?','Such as: a free evening while the kids play',1,h=44)+inp('What is the one thing they should do?','Such as: sign up by Wednesday',1))
 +f'<div>{btn("Add request")}</div></div>')
page('k2.html',1240,cap('2. “Plan it” opens the form you already have','The event brings its name, date, time and place, so nobody types them twice. Staff who tap an event can ask for it the same way.')+k2)
