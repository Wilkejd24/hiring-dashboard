# Communications rethink, second drawings. Needs d.py (mockups-shared.py), lucide-static in ./package, i.woff2 (Inter), mark.svg. Made-up people and events.
exec(open('d.py').read())
C='#5F483D'; S='#EFE7E2'; MUT='color:#6B6762'
M['c']=M['c'][:6]+([('This week','list-checks'),('Calendar','calendar'),('Requests','inbox')],)+M['c'][7:]
def shell(at,b):
    m=list(M['c']); m[7]=at; M['c']=tuple(m)
    on=at==2; num=f'<span style="margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:99px;display:grid;place-items:center;font-size:11.5px;font-weight:700;background:{C if on else "#fff"};color:{"#fff" if on else C}">1</span>'
    menu=side("c",True).replace('Requests</div></div>','Requests'+num+'</div></div>')
    return f'<div class=win>{menu}<div class=main><div class=pg style="padding:26px 30px">{b}</div></div></div>'
def phone2(b,av,num=0):
    nav=''.join(f'<div style="{"color:#302F2E" if on else ""}"><i style="{"background:"+C+";color:#fff" if on else ""}">{ic(i,20)}</i>{t}</div>' for t,i,on in [('Home','house',0),('This week','list-checks',0),('Calendar','calendar',0),('Requests','inbox',1)])
    if num: nav=nav.replace('color:#fff">'+ic('inbox',20)+'</i>',f'color:#fff;position:relative">{ic("inbox",20)}<span style="position:absolute;right:-7px;top:-7px;min-width:19px;height:19px;border-radius:99px;background:#fff;color:{C};border:2px solid {C};display:grid;place-items:center;font:700 10.5px I">{num}</span></i>')
    return f'<div class=ph style="height:auto;width:340px"><div class=pt style="background:{C};color:#fff">{ic("megaphone",20)}Communications<span class=av>{av}</span></div><div class=pg style="padding:18px 16px 24px">{b}</div><div class=nav>{nav}</div></div>'
def two(a,b,w=1500): return f'<div style="display:flex;gap:30px;align-items:flex-start"><div style="flex:1;min-width:0">{a}</div><div style="width:340px;flex:none">{b}</div></div>'
cap=lambda t,l:f'<p class=cap>{t}</p><p class=lead>{l}</p>'
chip=lambda t,bg='#F0EEEB',c='#55514C':f'<span style="background:{bg};color:{c};border-radius:99px;padding:3px 10px;font-size:12px;font-weight:600;white-space:nowrap">{t}</span>'
ok=lambda t:chip(t,'#E3EDE4','#3D5C40'); warn=lambda t:chip(t,'#FBF0D9','#805300'); late=lambda t:chip(t,'#F9E4E0','#9A2F1E'); mine=lambda t:chip(t,S,C)
btn=lambda t,i='':f'<span class=btn style="background:{C}">{ic(i,16) if i else ""}{t}</span>'
sec=lambda t,i='':f'<span class=btn style="background:#fff;color:#24221F;border:1px solid #D4D0CA;padding:8px 12px">{ic(i,16) if i else ""}{t}</span>'
lab=lambda l,o='':f'<b style="font-weight:600;font-size:13px">{l}</b>'+(f' <span style="{MUT};font-size:13px">{o}</span>' if o else '')
inp=lambda l,v,ph=0,h=0,i='',o='':f'<div>{lab(l,o)}<div style="display:flex;justify-content:space-between;gap:8px;background:#fff;border:1px solid #D4D0CA;border-radius:8px;padding:9px 12px;margin-top:5px;{"min-height:%dpx;"%h if h else ""}{MUT if ph else ""}"><span>{v}</span>{f"<span style=color:#6B6762;display:flex>{ic(i,17)}</span>" if i else ""}</div></div>'
grid=lambda n,b:f'<div style="display:grid;grid-template-columns:repeat({n},minmax(0,1fr));gap:13px;align-items:start">{b}</div>'
def opts(l): return '<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:6px">'+''.join(f'<span style="border:1px solid {C if on else "#D4D0CA"};background:{S if on else "#fff"};color:{C if on else "#24221F"};border-radius:99px;padding:6px 12px;font-weight:600;font-size:12.5px">{t}</span>' for t,on in l)+'</div>'
ask=lambda l,o:f'<div>{lab(l)}{opts(o)}</div>'
T=[('Tell people about it','megaphone'),('Design something','palette'),('Let people sign up','clipboard-check'),('Make a video','video'),('Something else','ellipsis')]
def tiles(n,on): return f'<div>{lab("What do you need?","Pick all that fit")}<div style="display:grid;grid-template-columns:repeat({n},1fr);gap:8px;margin-top:6px">'+''.join(f'<div style="border:{"2px solid "+C if t in on else "1px solid #D4D0CA"};background:{S if t in on else "#fff"};border-radius:10px;padding:{"10px 7px" if t in on else "11px 8px"};text-align:center;font-weight:600;font-size:13px;color:{C if t in on else "#24221F"}"><span style="display:grid;place-items:center;margin-bottom:4px">{ic(i,20)}</span>{t}</div>' for t,i in T)+'</div></div>'
head=lambda i,t,r='':f'<div style="display:flex;gap:9px;align-items:center;font-weight:650;font-size:15px"><span style="color:{C};display:flex">{ic(i,19)}</span>{t}<span style="margin-left:auto">{r}</span></div>'
part=lambda i,t,b:f'<div class=card style="padding:16px 18px;display:grid;gap:13px">{head(i,t)}{b}</div>'
note=lambda t:f'<div style="background:#FBF0D9;color:#6E4800;border-radius:9px;padding:9px 13px;font-size:13px">{t}</div>'
small=lambda t:f'<div style="{MUT};font-size:13px">{t}</div>'
# 1 the form
f1=shell(2,'<h1 style="font-size:25px;margin-bottom:18px">New request</h1><div style="display:grid;gap:18px">'
 +grid(2,inp('What is it for?','Soup Supper')+inp('Who asked?','Sam Placeholder',i='chevron-down'))
 +grid(3,inp('When is it?','Sunday, February 21',i='calendar')+inp('What time?','5:00 PM')+inp('Where is it?','Fellowship hall'))
 +inp('Who is it for?','Everyone, and their neighbors')
 +tiles(5,['Tell people about it','Design something','Let people sign up'])
 +part('megaphone','Tell people about it',inp('Why would someone want to come?','A warm meal and an easy way to meet the people you sit near on Sunday.',h=44)
   +grid(3,inp('What is the one thing they should do?','Sign up to bring a soup')+inp('What does it cost?','Free')+inp('Who can answer questions?','Sam Placeholder'))
   +inp('When should we start telling people?','January 29',i='calendar')
   +small('That gives us plenty of time.'))
 +part('palette','Design something',inp('What do you need made?','One look for the supper: a slide, an invitation card and a picture for social. Warm and homemade, not formal.',h=44)
   +ask('Where will it be used?',[('Slides',1),('Social',1),('Something printed',1),('A logo',0),('Not sure',0)])
   +inp('Pictures or examples','Add a file or a link',1,i='paperclip',o='If you have any')+small('We’ll aim to have it ready by January 25, before we start telling people.'))
 +part('clipboard-check','Let people sign up',small('Please don’t make your own in Planning Center. The office will make it and send you the link.')
   +grid(3,inp('When does it close?','February 17',i='calendar')+inp('How many can come?','120')+inp('What should we ask them?','Name, and which soup')))
 +f'<div style="display:flex;gap:10px;align-items:center;font-weight:550"><span style="width:20px;height:20px;border-radius:5px;background:{C};color:#fff;display:grid;place-items:center">{ic("check",14)}</span>Someone else has read this over</div>'
 +f'<div>{btn("Add request")}</div></div>')
p1=phone2('<h1 style="margin-bottom:14px">New request</h1><div style="display:grid;gap:15px">'+inp('What is it for?','New sign for the kids hallway')+ask('When is it?',[('On a date',0),('Not an event',1)])+tiles(2,['Design something'])
 +part('palette','Design something',inp('What do you need made?','A sign that points to the check-in desk.')+ask('Where will it be used?',[('Slides',0),('Social',0),('Something printed',1),('A logo',0),('Not sure',0)])+inp('What size?','Poster',o='If you know')+inp('Words it must include','Kids check-in')+inp('Pictures or examples','Add a file or a link',1,i='paperclip',o='If you have any')+inp('When do you need it?','January 4',i='calendar')+note('We ask for 2 weeks, and the holidays fall in between. January 11 is safer. You can still send it.'))
 +f'<div class=btn style="background:{C};justify-content:center;padding:12px">Send request</div></div>','JE')
page('c1.html',1500,two(cap('1. One form, in plain words','Three things are picked here, so this is about as long as it gets. Only what you pick asks more questions.')+f1,cap('Staff, on a phone','The same form, for something small.')+p1))
# 2 one page per request
def steps(at): return '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">'+''.join(f'<div style="border-top:4px solid {C if q==at else "#4F7452" if q<at else "#E6E3DF"};padding-top:5px;font-size:12px;font-weight:600;color:{C if q==at else "#3D5C40" if q<at else "#6B6762"}">{t}</div>' for q,t in enumerate(['To send','Sent','You approve','Approved']))+'</div>'
def job(i,t,s,who,st,on=0): return f'<div class=row style="padding:13px 16px;{"background:"+S if on else ""}"><div style="display:flex;gap:12px;align-items:center"><span style="color:{C};display:flex">{ic(i,20)}</span><div><b>{t}</b><small>{s}</small></div></div><span style="display:flex;gap:10px;align-items:center;font-weight:500">{who}{st}</span></div>'
ans=lambda q,a:f'<div style="display:flex;gap:12px;align-items:flex-start;padding:8px 0;border-top:1px solid #EEECE8"><span style="{MUT};width:92px;flex:none;font-size:13px">{q}</span><span style="flex:1;font-size:13px;font-weight:550">{a}</span><span style="color:{C};display:flex;padding-top:1px">{ic("copy",16)}</span></div>'
det=f'<div class=card style="padding:18px"><div style="margin-bottom:14px">{head("palette","Design",warn("Send by January 15"))}</div>{steps(0)}<div style="display:flex;justify-content:space-between;align-items:center;margin:18px 0 8px"><b style="font-weight:650">Ready for the design team’s form</b><span style="color:{C};font-weight:600;font-size:13px">Edit</span></div>'+ans('Title','Soup Supper')+ans('Content','Soup Supper, February 21, 5:00')+ans('First draft','January 20')+ans('Final','January 25')+ans('Sizes','1920x1080, 1080x1080, 4x6 postcard')+ans('Audience','Everyone, and their neighbors')+ans('Description','One look for the supper: a slide, an invitation card and a picture for social. Warm and homemade, not formal.')+f'<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">{btn("Open their form","external-link")}{sec("I sent it","check")}</div></div>'
prj=shell(2,f'<div style="font-weight:600;color:{C};margin-bottom:8px">‹ Requests</div><div class=hd style="align-items:flex-start"><div><h1 style="font-size:25px">Soup Supper</h1><div style="{MUT}">Sunday, February 21 · Sam Placeholder asked · Level 2</div></div>{sec("Add to this","plus")}</div><div style="display:grid;grid-template-columns:1.1fr 1fr;gap:18px;align-items:start"><div style="display:grid;gap:18px"><div class=card>'
 +job('palette','Design','Slide, card and social picture','Riley',warn('To send'),1)+job('megaphone','Promotion','Stage, Friday email, slides, social','Riley',chip('From January 29'))+job('clipboard-check','Sign-up','People sign up to bring a soup','Jordan',ok('Done'))
 +f'</div><div class=card style="padding:14px 16px"><b style="font-weight:650">Notes</b><p style="margin:5px 0 0;color:#55514C">Sam: the kitchen can seat 120, so let’s stop at that.</p></div></div>{det}</div>')
page('c2.html',1340,cap('2. One page for each request','Everything it needs is a job with one person and a date. Design is simply one of the jobs, in the words from the form, ready to copy across.')+prj)
# 3 calendar
box=lambda t,c=S,k=C:f'<div style="background:{c};color:{k};border-radius:7px;padding:5px 8px;font-size:12px;font-weight:600;margin-bottom:5px;line-height:1.3">{t}</div>'
opn=box('Open','#fff;border:1px dashed #A9A39B','#6B6762')
e=lambda t,d:box(f'{t}<span style="display:block;font-weight:500">{d}</span>','#F0EEEB','#4A4642')
n=lambda t,d:box(f'{t}<span style="display:block;font-weight:500">{d} · no plan</span>','#FBF0D9','#6E4800')
b=box; WR,VT,SS,SE='Winter retreat','Volunteer training','Soup Supper','Serving sign-up'
wk=[('Jan 4 to 10',[e('Communion','Sunday 10')],[opn],[b(WR)],[b(WR)],[b(WR)]),
('Jan 11 to 17',[e(WR,'Friday 15')],[b(SE)],[b(WR),b(SE)],[b(SE)],[]),
('Jan 18 to 24',[n('Parent night','Friday 22')],[b(SE)],[b(SE),b(VT)],[b(SE),b(VT)],[b(VT)]),
('Jan 25 to 31',[e(VT,'Saturday 30')],[b(SS)],[b(SS),b(VT)],[b(SS)],[b(VT)]),
('Feb 1 to 7',[n('Serve day','Saturday 6'),e('Communion','Sunday 7')],[b(SS)],[b(SS)],[b(SS)],[b(SS)])]
cal='<div class=card style="display:grid;grid-template-columns:104px repeat(5,1fr)"><div></div>'+''.join(f'<div style="padding:9px 10px;font-weight:650;font-size:12.5px;border-left:1px solid #EEECE8">{h}</div>' for h in ['Happening','Stage','Friday email','Slides','Social'])
for w in wk: cal+=f'<div style="padding:10px;font-weight:650;font-size:13px;border-top:1px solid #EEECE8">{w[0]}</div>'+''.join(f'<div style="padding:8px 8px 3px;border-left:1px solid #EEECE8;border-top:1px solid #EEECE8">{"".join(c)}</div>' for c in w[1:])
cal+='</div>'
ev=lambda a,d:f'<div class=row><div><b>{a}</b><small>{d}</small></div><span style="display:flex;gap:8px">{btn("Plan it")}{sec("Doesn’t need it")}</span></div>'
c3=shell(1,f'<div class=hd><h1 style="font-size:25px">Calendar</h1>{btn("New request","plus")}</div><div class=card style="margin-bottom:18px;border-color:#E2CFA0"><div style="background:#FBF0D9;color:#6E4800;padding:10px 15px;font-weight:650;display:flex;gap:9px;align-items:center">{ic("circle-alert",18)}2 events have no plan yet</div>{ev("Parent night","Friday, January 22")}{ev("Serve day","Saturday, February 6")}<div class=row style="{MUT};font-size:13px">Weekly groups, room use and time off are left out.<span style="color:{C}">Show them</span></div></div>{cal}')
page('c3.html',1240,cap('3. The calendar starts from what is really happening','Events come from Planning Center. All staff see the grid; only the communications team sees the yellow list on top.')+c3)
# 4 requests
r=lambda a,s,who,c:f'<div class=row><div><b>{a}</b><small>{s}</small></div><span style="display:flex;gap:12px;align-items:center;font-weight:500">{who}{c}</span></div>'
hh=lambda t:f'<h2 style="font-size:15px;margin:20px 0 8px">{t}</h2>'
c4=shell(2,f'<div class=hd><h1 style="font-size:25px">Requests</h1>{btn("New request","plus")}</div>{opts([("Everything",1),("My jobs",0),("I asked for",0)])}{hh("Needs an answer")}<div class=card>{r("New sign for the kids hallway","Jordan Example · design · needed January 4","",warn("Answer by Thursday")+btn("Answer"))}</div>{hh("Next to do")}<div class=card>'
 +r('Winter retreat','Approve the design draft','Riley',late('3 days late'))+r('Winter retreat','Write the Friday email','Avery',warn('Wednesday'))+r('Baptism stories','Film the two interviews','Jordan',chip('January 8'))+r('Soup Supper','Send the design · 1 more job after this','Riley',chip('January 15'))
 +f'</div>{hh("With the design team")}<div class=card>{r("Volunteer training","Sent December 23","Riley",chip("Draft due Thursday"))}</div>{hh("Done this month")}<div class=card>{r("Christmas Eve invitation cards","Design approved","Riley",ok("Done"))}</div>')
def st(t,s,l): return f'<div class=card style="padding:14px 15px;margin-bottom:12px"><b style="font-weight:650;font-size:15px">{t}</b><div style="{MUT};font-size:13px;margin-bottom:10px">{s}</div>'+''.join(f'<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:7px 0;border-top:1px solid #EEECE8;font-size:13px"><span style="font-weight:600">{a}</span>{c}</div>' for a,c in l)+'</div>'
p4=phone2(f'<h1 style="margin-bottom:12px">My requests</h1>{st("Soup Supper","Sunday, February 21",[("Design",mine("By January 25")),("Promotion",mine("From January 29")),("Sign-up",ok("Done"))])}{st("Choir flyer","Needed January 13",[("Design",ok("New answer: yes"))])}<div class=btn style="background:{C};width:100%;justify-content:center;padding:12px">{ic("plus",16)}New request</div>','SP',1)
page('c4.html',1500,two(cap('4. One list of everything asked for','It opens on what needs doing next, soonest first. The number in the menu is requests without an answer.')+c4,cap('What Sam sees','Only Sam’s own. The number means a new answer.')+p4))

# 5 answering
def tick(t,d,on=1): return f'<div class=row style="padding:11px 16px"><span style="display:flex;gap:11px;align-items:center;font-weight:600"><span style="width:20px;height:20px;border-radius:5px;display:grid;place-items:center;{"background:"+C+";color:#fff" if on else "border:1px solid #B9B4AC"}">{ic("check",14) if on else ""}</span>{t}</span><span style="{MUT};font-size:13px">{d}</span></div>'
H=lambda t:f'<b style="display:block;font-weight:650;font-size:15px;margin:20px 0 8px">{t}</b>'
c5=shell(2,f'<div style="font-weight:600;color:{C};margin-bottom:8px">‹ Requests</div><div class=hd style="align-items:flex-start"><div><h1 style="font-size:25px">Soup Supper</h1><div style="{MUT}">Sunday, February 21, 5:00 PM · Fellowship hall · Sam Placeholder asked</div></div>{warn("Answer by Wednesday")}</div>'
 +H('How big is it?')+opts([('1 Most of the church',0),('2 Core next step',1),('3 Kids, youth, young adults',0),('4 One ministry',0),('5 One event',0)])+f'<div style="{MUT};font-size:13px;margin-top:7px">Level 2: you and Sam plan this one together.</div>'
 +H('Where it goes')+f'<div class=card>{tick("Friday email","From January 29")}{tick("Slides before the service","From January 31")}{tick("Lobby slides","From January 31")}{tick("Stage","January 31 · nothing else featured yet")}{tick("Social","From January 31 · you added this")}</div>'
 +H('Who does what')+f'<div class=card>{r("Design","Slide, card and social picture","Riley",chip("Ready by January 25"))}{r("Sign-up","The office makes it in Planning Center","Jordan",chip("Link by January 27"))}</div>'
 +H('A line to Sam')+f'<div style="background:#fff;border:1px solid #D4D0CA;border-radius:8px;padding:10px 12px">Love this. You get the stage once, on the 31st, so make that one count.</div>'
 +f'<div style="display:flex;gap:9px;margin-top:20px">{btn("Say yes")}{sec("Ask Sam something")}{sec("Not this time")}</div>')
p5=phone2(f'<div style="font-weight:600;color:{C};margin-bottom:6px">‹ My requests</div><h1 style="margin-bottom:4px">Soup Supper</h1><div style="{MUT};margin-bottom:14px">Sunday, February 21, 5:00 PM</div><div class=card style="padding:14px 15px;margin-bottom:12px">{ok("Yes")}<p style="margin:9px 0 0">Riley: Love this. You get the stage once, on the 31st, so make that one count.</p></div>'
 +''.join(f'<div class=card style="padding:14px 15px;margin-bottom:12px"><b style="font-weight:650;font-size:15px;display:block;margin-bottom:8px">{t}</b>'+''.join(f'<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid #EEECE8;font-size:13px"><span style="font-weight:600">{a}</span><span style="{MUT}">{d}</span></div>' for a,d in l)+'</div>' for t,l in [('Where it goes',[('Friday email','From January 29'),('Slides','From January 31'),('Lobby slides','From January 31'),('Stage','January 31'),('Social','From January 31')]),('Being made',[('Design','By January 25'),('Sign-up link','By January 27')])])
 +f'<div style="display:grid;place-items:center;border:1px solid #D4D0CA;background:#fff;border-radius:8px;padding:11px;font-weight:600">The date changed, or it’s off</div>','SP')
page('c5.html',1500,two(cap('5. Answering a request','Your levels fill in the usual places. You change what you like, then say yes.')+c5,cap('What Sam sees','Where it goes, and when.')+p5))

# 6 how early to ask
cols='display:grid;grid-template-columns:1.9fr 1.1fr 1fr 1.25fr;gap:14px;align-items:center;padding:12px 18px;'
def rw(t,d,new,old,dz): return f'<div style="{cols}border-top:1px solid #EEECE8"><div><b style="font-weight:600">{t}</b><div style="{MUT};font-size:13px">{d}</div></div><span style="font-weight:700;font-size:16px;color:{C}">{new}</span><span style="{MUT}">{old}</span><span>{dz}</span></div>'
c6='<div class=card>'+f'<div style="{cols}font-weight:650;font-size:13px"><span>What someone needs</span><span>Ask this early</span><span>Policy now</span><span>Of that, the designers need</span></div>'+''.join(rw(*x) for x in [
('Tell people, no new design','Friday email, a slide, the stage','1 week','6 weeks','Nothing'),
('A sign-up','The office makes it','1 week','Not written','Nothing'),
('A design for one event','Slide, social picture, flyer, sign','2 weeks','3 weeks','1 week'),
('Shirts','Then add the shirt shop’s time','2 weeks','3 weeks','1 week'),
('A sermon series','The whole set','3 weeks','3 weeks','2 weeks'),
('A short opening video','','3 weeks','6 weeks','2 weeks'),
('A booklet','','5 weeks','6 weeks','4 weeks'),
('A longer video','','5 weeks','6 weeks','1 month'),
('Something big','Easter, Christmas, VBS, a campaign','6 weeks','6 weeks','5 weeks')])+'</div>'
page('c6.html',1160,cap('6. How early to ask','Counted back from the day it is needed. Where a designer is involved, it is their time plus one week for us.')+c6+f'<div style="margin-top:14px">{note("Add a week around Easter, back to school and Christmas. The designers ask for it.")}</div>')
