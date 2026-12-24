# Adding straight to the plan. Needs mockups.py and mockups-week.py beside it with their files. Made-up people and events.
exec(open('mockups-week.py').read())
NB='Nursery blankets'
fld=lambda v,w='',i='chevron-down':f'<span style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#fff;border:1px solid #D4D0CA;border-radius:8px;padding:8px 11px;font-size:13px;font-weight:550;{w}">{v}<span style="color:#6B6762;display:flex">{ic(i,15)}</span></span>'
def chans(on,n=4): return f'<div style="display:grid;grid-template-columns:repeat({n},1fr);gap:8px;margin-top:6px">'+''.join(f'<div style="border:{"2px solid "+C if t in on else "1px solid #D4D0CA"};background:{S if t in on else "#fff"};color:{C if t in on else "#24221F"};border-radius:10px;padding:{"9px 6px" if t in on else "10px 7px"};font-weight:600;font-size:13px;display:flex;gap:7px;align-items:center;justify-content:center">{ic(i,17)}{t}</div>' for t,i in [('Stage','mic'),('Friday email','mail'),('Slides','monitor'),('Social','share-2')])+'</div>'
def when(i,n,d,part='',hint='',ph=0):
    p=fld(part,'flex:none;width:122px') if part else ''
    return f'<div style="padding:10px 13px;border-top:1px solid #EEECE8"><div style="display:flex;gap:9px;align-items:center;{"flex-wrap:wrap" if ph else ""}"><span style="display:flex;gap:8px;align-items:center;font-weight:650;font-size:13px;{"width:100%" if ph else "width:112px"};flex:none"><span style="color:{C};display:flex">{ic(i,17)}</span>{n}</span>{fld(d,"flex:1;min-width:0","calendar")}{p}</div><div style="display:flex;justify-content:space-between;font-size:12.5px;margin-top:6px;{"" if ph else "padding-left:121px"}"><span style="{MUT}">{hint}</span><span style="color:{C};font-weight:600">Another day</span></div></div>'
def form(rows,on,title,ph=0,det=''):
    full="flex:1;justify-content:center;padding:12px" if ph else ""
    return (f'<div style="display:flex;justify-content:space-between;align-items:center"><h1 style="font-size:20px">Add to the plan</h1><span style="color:#55514C;display:flex">{ic("x",20)}</span></div>'
     +inp('What is it?',title)+f'<div>{lab("Where does it go?","Pick all that fit")}{chans(on,2 if ph else 4)}</div>'
     +f'<div class=card style="margin-top:-3px">{rows.replace("border-top:1px solid #EEECE8","",1)}</div>'
     +(det or f'<div style="color:{C};font-weight:600;font-size:13px;display:flex;gap:6px;align-items:center">{ic("plus",16)}Add details, if you want</div>')
     +f'<div style="display:flex;gap:9px">{btn("Add").replace("class=btn style=\"","class=btn style=\""+full+";")}{sec("Cancel")}</div>'
     +f'<div style="{MUT};font-size:12.5px">Did someone ask for this? <span style="color:{C};font-weight:600">Use the request form</span></div>')
modal=lambda b,top:f'<div style="position:absolute;inset:0;background:rgba(36,34,31,.42)"></div><div style="position:absolute;left:50%;top:{top}px;transform:translateX(-50%);width:580px;background:#F5F4F2;border-radius:16px;padding:22px 24px;display:grid;gap:16px;box-shadow:0 18px 50px rgba(0,0,0,.3)">{b}</div>'
def over(w,m,h): return f'<div style="position:relative;border-radius:14px;overflow:hidden;height:{h}px">{w}{m}</div>'
rows=when('mic','Stage','Sunday, February 7','','January is full')+when('mail','Friday email','Friday, January 8','Coming up')
week=w1.replace(btn('New request','plus'),btn('Add','plus'))
assert week!=w1
a1=over(week,modal(form(rows,['Stage','Friday email'],NB),60),760)
prow=when('mic','Stage','Sunday, February 7','','January is full',1)+when('mail','Friday email','Fri, Jan 8','Coming up','',1)
top=p[:p.index('<h1>This week')]
ph=f'<div class=ph style="height:850px;width:340px;position:relative"><div class=pt style="background:{C};color:#fff">{ic("megaphone",20)}Communications<span class=av>AS</span></div><div style="padding:18px 16px"><h1>This week</h1><div style="{MUT};font-weight:600;font-size:13px">January 4 to 10</div></div><div style="position:absolute;inset:0;background:rgba(36,34,31,.42)"></div><div style="position:absolute;left:0;right:0;bottom:0;background:#F5F4F2;border-radius:20px 20px 0 0;padding:20px 16px 24px;display:grid;gap:15px">{form(prow,["Stage","Friday email"],NB,1)}</div></div>'
page('a1.html',1500,two(cap('1. Add something in a few seconds','Say what it is, tap where it goes, press Add. Each place starts on its next day with room. No level, no questions, no request.')+a1,cap('On a phone','The same, from the bottom of the screen.')+ph))
# calendar: a spot starts it, and the result
exec(open('mockups-calendar.py').read().split("k1=shell(")[0].split("exec(open('mockups.py').read())")[1])
plus=f'<div style="border:1px dashed {C};border-radius:7px;padding:5px 8px;font-size:12.5px;font-weight:600;color:{C};margin-bottom:5px;display:flex;gap:5px;align-items:center;background:{S}">{ic("plus",14)}Add</div>'
E0='border-left:1px solid #EEECE8;border-top:1px solid #EEECE8"></div>'
assert cal.count(E0)>=2
cal2=cal.replace(opn,plus,1).replace(E0,E0[:-6]+plus+'</div>'); assert cal2!=cal
det=f'<div class=card style="padding:14px 15px;display:grid;gap:12px"><b style="font-weight:650;font-size:13px">Details</b>{inp("What should it say?","Bring a new or gently used blanket by February 14.",0,46)}{grid(2,inp("Who is it for?","Everyone")+inp("Is it for an event?","None",i="chevron-down"))}</div>'
a2=over(shell(1,f'<div class=hd><h1 style="font-size:25px">Calendar</h1><span style="display:flex;gap:8px">{sec("Earlier","chevron-left")}<span class=btn style="background:#fff;color:#24221F;border:1px solid #D4D0CA;padding:8px 12px">Later{ic("chevron-right",16)}</span>{btn("Add","plus")}</span></div>{cal2}'),'',640)
sm=f'<div style="background:#F5F4F2;border:1px solid #CFCAC3;border-radius:16px;padding:20px;display:grid;gap:15px">{form(when("mic","Stage","Sunday, February 7","","",1),["Stage"],NB,1,det)}</div>'
page('a2.html',1500,two(cap('2. Or start from an empty spot on the calendar','Empty spots say Add. Press one, and the place and day are already filled in.')+a2,cap('With details open','All of these can stay empty.')+sm))
