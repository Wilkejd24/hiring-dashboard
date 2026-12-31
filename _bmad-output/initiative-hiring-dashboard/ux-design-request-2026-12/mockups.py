# The design part of the request form, made clearer. Needs beside it: i.woff2 (Inter), mark.svg (the portal's icon) and
# package/ (lucide-static). Made-up people and events. Writes d1.html to d3.html; shoot.cjs makes the pictures.
import re
def ic(n,s=18):
    t=re.sub(r'<!--.*?-->','',open(f'package/icons/{n}.svg').read(),flags=re.S)
    return re.sub(r'\sheight="24"',f' height="{s}"',re.sub(r'\swidth="24"',f' width="{s}"',t,count=1),count=1).replace('stroke-width="2"','stroke-width="2.1"')
SOLID={'home':"M3 9.15 12 1.5 16.6 5.41V2.5H20V8.3L21 9.15V19.5A3 3 0 0 1 18 22.5H13.6V14.5H10.4V22.5H6A3 3 0 0 1 3 19.5Z",'comms':"M8.3 7.25V15H5.4A3.875 3.875 0 0 1 5.4 7.25ZM10.6 7.25H11L22.5 1.5V20.5L11 15H10.6ZM4 16.7H8.3V22.8H7A3 3 0 0 1 4 19.8Z"}
solid=lambda n,s=20:f'<svg viewBox="0 0 24 24" width={s} height={s} fill=currentColor><path fill-rule=evenodd d="{SOLID[n]}"/></svg>'
CSS='''@font-face{font-family:I;src:url(i.woff2);font-weight:100 900}*{box-sizing:border-box}body{margin:0;background:#fff;font:16px/1.5 I;color:#24221F;padding:36px}svg{flex:none}
.cap{font-size:24px;font-weight:700;margin:0 0 4px}.lead{margin:0 0 22px;color:#55514C;font-size:17px;max-width:980px}
.win{display:flex;border:1px solid #CFCAC3;border-radius:14px;overflow:hidden;background:#F5F4F2}
.sb{width:232px;flex:none;background:#5F483D;color:#fff;padding:14px 12px;font-size:14px;font-weight:600}.sb div{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:8px}.sb .s{margin-left:16px}.sb .on{background:#fff;color:#5F483D}
.brand{line-height:1.25;padding:0 4px 12px!important}.brand img{width:38px;border-radius:9px;border:1.5px solid #fff}.brand small{display:block;font-size:12px}
.main{flex:1;padding:32px;display:flex;justify-content:center}.f{width:820px;display:flex;flex-direction:column;gap:20px}
h1{font-size:24px;margin:0;line-height:1.2;letter-spacing:-.01em}h2{font-size:18px;margin:0;display:flex;gap:8px;align-items:center;font-weight:650}h2 svg{color:#5F483D}
.top{display:flex;justify-content:space-between;align-items:center}.top a{color:#5F483D;font-weight:600}
.card{background:#fff;border:1px solid #E6E3DF;border-radius:12px;padding:20px;display:grid;grid-template-columns:1fr 1fr;gap:18px 16px;box-shadow:0 1px 2px rgba(36,34,31,.04)}.w{grid-column:1/-1}
.q{display:flex;flex-direction:column;gap:6px;min-width:0}.l{font-size:14px;font-weight:600}.m{font-size:13px;color:#6B6762;font-weight:400}
.b{background:#fff;border:1px solid #E6E3DF;border-radius:8px;min-height:48px;padding:11px 13px;display:flex;justify-content:space-between;gap:8px}.b.t{min-height:72px}.b svg{margin-top:3px}
.ps{display:flex;flex-wrap:wrap;gap:8px}.p{border:1px solid #D4D0CA;border-radius:99px;min-height:44px;padding:0 16px;display:inline-flex;align-items:center;gap:7px;font-size:14px;font-weight:600;background:#fff}.p.on{border-color:#5F483D;background:#EFE7E2;color:#5F483D}
.d{flex:1;border:1px dashed #5F483D;border-radius:8px;background:#EFE7E2;color:#5F483D;min-height:52px;display:flex;gap:8px;align-items:center;justify-content:center;font-size:14px;font-weight:600}
.up{border:1px solid #E6E3DF;border-radius:8px;padding:12px;display:flex;gap:12px}.th{width:66px;height:66px;border-radius:8px;flex:none;display:grid;place-items:center;background:#EFE7E2;color:#5F483D}
.tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.ti{border:1px solid #D4D0CA;border-radius:12px;min-height:80px;display:flex;flex-direction:column;gap:6px;align-items:center;justify-content:center;font-size:14px;font-weight:600;background:#fff;text-align:center;padding:0 8px}.ti.on{border-color:#5F483D;background:#EFE7E2;color:#5F483D}
.tm{font-size:14px;color:#6B6762}
.ph{width:390px;flex:none;border:1px solid #CFCAC3;border-radius:28px;overflow:hidden;background:#F5F4F2}.pt{background:#5F483D;color:#fff;display:flex;gap:10px;align-items:center;padding:14px 18px;font-weight:600;font-size:14px}.av{margin-left:auto;width:30px;height:30px;border-radius:50%;background:#fff;color:#5F483D;display:grid;place-items:center;font-size:12px}
.ph .f{width:auto;padding:22px 16px 26px}.ph .card{grid-template-columns:minmax(0,1fr);padding:16px}.ph .w{grid-column:auto}.ph .tiles{grid-template-columns:1fr 1fr}
.btn{background:#5F483D;color:#fff;border-radius:8px;min-height:48px;display:grid;place-items:center;font-weight:600}'''
q=lambda l,body,aside='',hint='',like='',w=1:f'<div class="q{" w" if w else ""}"><div class=l>{l} <span class=m>{aside}</span></div>{f"<span class=m>{hint}</span>" if hint else ""}{body}{f"<span class=m>Like: {like}</span>" if like else ""}</div>'
box=lambda v,i='',t=0:f'<div class="b{" t" if t else ""}"><span>{v}</span>{ic(i,17) if i else ""}</div>'
pills=lambda names,on:'<div class=ps>'+''.join(f'<span class="p{" on" if n in on else ""}">{n}</span>' for n in names)+'</div>'
PIECES=['Slides','Social media picture','Sign-up page picture','Flyer, poster or card','Sign or banner','Calendar or schedule','Brochure or booklet','Shirts or giveaways','Logo','Sermon series look','Something else']
KIND=['New','A change to one we have','A template we fill in ourselves']
APPS=['Canva','Word or PowerPoint','Google Docs or Slides','Not sure']
LOOK=['Warm','Bold','Peaceful','Modern','Playful','Classic','Simple','Elegant','You choose']
pieces=lambda *on:q('What do you need made?',pills(PIECES,on),'Pick all that fit')
kind=lambda on:q('Is it new, a change or a template?',pills(KIND,[on]))
about=lambda v:q('Tell us about it',box(v,t=1),hint='What should people feel or do when they see it? Any idea you already have?')
look=lambda *on:q('Which words fit the look?',pills(LOOK,on),'Up to three')
drop=lambda ph:f'<div style="display:flex;gap:8px"><span class=d>{ic("image-plus",18)}{"Add a picture" if ph else "Add a picture or file"}</span><span class=d>{ic("link",17)}Paste a link</span></div>'
insp=lambda ph,up='':q('Do you have any inspiration?',up+drop(ph),'Optional','Something you’ve seen, or something we made before.')
lastyear=f'<div class=up><span class=th>{ic("calendar-days",28)}</span><div class=q style="flex:1"><span class=m>calendar-now.pdf</span><span class=l>What do you like about it? <span class=m>Optional</span></span><div class=b style="min-height:42px;padding:8px 12px">The big squares. The rest feels crowded.</div></div></div>'
card=lambda b,tm:f'<div class=card><h2 class=w>{ic("palette",20)}Design something</h2>{b}<div class="tm w">{tm}</div></div>'
def calendar(ph): return card(pieces('Calendar or schedule')+kind('A template we fill in ourselves')
  +q('Where will you fill it in?',pills(APPS,['Canva']))
  +q('Who will fill it in?',box('Office'),'So we share it with them',w=0)
  +q('What size?',box('Letter, both sides'),'If you know',w=0)
  +q('What changes each time, and what stays?',box('Every month: the name of the month, the dates and the events. Our name, address and service times stay.',t=1))
  +about('People take it home on Sunday and put it on the fridge. It should be easy to read, and make them want to come to something.')
  +look('Warm','Simple')+insp(ph,lastyear)
  +q('When do you need it?',box('01/25/2027','calendar'),w=0)+q('Why that day?',box('We print February that week'),'If there is a reason',w=0),
  'We’ll aim to have it ready by Monday, January 25.')
supper=lambda ph:card(pieces('Slides','Social media picture')+kind('New')
  +about('Neighbors who have never been here. They should feel welcome, and come hungry.')
  +look('Warm')+insp(ph)
  +q('What exact words must be on it?',box('Soup Supper. February 21, 5:00 PM. Fellowship hall.',t=1),hint='Check names, dates and spelling.'),
  'We’ll aim to have it ready by Wednesday, February 17.')
TI=[('Tell people about it','megaphone'),('Design something','palette'),('Let people sign up','clipboard-check'),('Make a video','video'),('Something else','ellipsis')]
tiles='<div class=q><div class=l>What do you need? <span class=m>Pick all that fit</span></div><div class=tiles>'+''.join(f'<div class="ti{" on" if n[0]=="D" else ""}">{ic(i,20)}{n}</div>' for n,i in TI)+'</div></div>'
top='<div class=top><h1>New request</h1><a>Cancel</a></div>'
when=lambda on:q('When is it?',pills(['On a date','Not sure yet','Not an event'],[on]))
menu=f'<div class=sb><div class=brand><img src=mark.svg><span>Christ Community<small>Staff portal</small></span></div><div>{solid("home")}Home</div><div>{solid("comms")}Communications</div><div class=s>{ic("list-checks")}This week</div><div class=s>{ic("calendar")}Calendar</div><div class="s on">{ic("inbox")}Requests</div></div>'
phone=lambda av,b:f'<div class=ph><div class=pt>{solid("comms")}Communications<span class=av>{av}</span></div><div class=f>{b}<div class=btn>Send request</div></div></div>'
cap=lambda t,l:f'<p class=cap>{t}</p><p class=lead>{l}</p>'
def page(f,w,b): open(f,'w').write(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><body style="width:{w}px">{b}')
page('d1.html',1240,cap('1. The calendar template, on a computer','The first question names the things people ask for. Picking “A template” brings the three questions about Canva, who fills it in, and what changes. Nobody else sees those.')
 +f'<div class=win>{menu}<div class=main><div class=f>{top}{q("What is it for?",box("Monthly printed calendar"))}{when("Not an event")}{q("Who is it for?",box("Everyone on Sunday"))}{tiles}{calendar(0)}</div></div></div>')
page('d2.html',980,cap('2. On a phone','Only the design part. Left: the same calendar template. Right: a simple job, a slide and a social picture for one event.')
 +f'<div style="display:flex;gap:48px;align-items:flex-start;justify-content:center">{phone("AS",calendar(1))}{phone("SP",supper(1))}</div>')
# 3 five real kinds of request, walked through
def walk(icon,t,rows,time): return f'<div style="border:1px solid #E6E3DF;border-radius:12px;overflow:hidden;background:#fff"><div style="background:#EFE7E2;color:#5F483D;padding:12px 18px;display:flex;gap:10px;align-items:center;font-weight:650;font-size:17px">{ic(icon,20)}{t}<span style="margin-left:auto;font-size:14px;white-space:nowrap">{time}</span></div>'+''.join(f'<div style="display:flex;gap:16px;padding:9px 18px;border-top:1px solid #EEECE8;font-size:14.5px"><span style="width:176px;flex:none;color:#6B6762">{a}</span><span style="font-weight:550">{b}</span></div>' for a,b in rows)+'</div>'
P='What do you need made?';K='New, change, template?'
W=[walk('calendar-days','Canva template for the monthly calendar',[(P,'Calendar or schedule'),(K,'A template we fill in ourselves'),('Where, and who?','Canva. Office fills it in.'),('What changes?','The month, dates and events. Name, address and times stay.'),('Tell us about it','It goes on the fridge. Easy to read.'),('Look, size','Warm, simple. Letter, both sides.')],'Ask 2 weeks ahead'),
walk('monitor','A slide and a social picture for one event',[(P,'Slides, Social media picture'),(K,'New'),('Tell us about it','Neighbors. Feel welcome, come hungry.'),('Look','Warm'),('Exact words','Soup Supper. February 21, 5:00 PM.')],'Ask 2 weeks ahead'),
walk('book-open','A sermon series',[(P,'Sermon series look, Slides, Social media picture'),(K,'New'),('Tell us about it','Six weeks in Ruth. Hope when life is hard.'),('Look','Peaceful, classic'),('Exact words','Ruth: Held')],'Ask 3 weeks ahead'),
walk('shirt','Shirts',[(P,'Shirts or giveaways'),(K,'New'),('Tell us about it','For kids helpers, so parents can spot them.'),('Look','Playful, bold'),('Exact words','Kids Team')],'Ask 2 weeks ahead'),
walk('pencil','A small fix to last year’s flyer',[(P,'Flyer, poster or card'),(K,'A change to one we have'),('What should change?','The date is June 14. Take off the second phone number.'),('Where is the one we have?','A file or a link')],'Ask 2 weeks ahead')]
note=f'<div style="border-radius:12px;background:#F5F4F2;padding:18px 20px;font-size:15px"><b>Taken off the form</b><br>“What kind of job is it?”: the time now comes from what you pick.<br>“Where will it be used?”: the first question says it.<br>Listing every piece by hand: you pick them.<br>“What size?”: only for things on paper and signs.</div>'
page('d3.html',1240,cap('3. Five requests, walked through','What each person answers in the design part. Inspiration is always optional, so it is left out here. A small fix takes four answers.')
 +f'<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start"><div style="display:grid;gap:20px">{W[0]}{W[2]}{W[4]}</div><div style="display:grid;gap:20px">{W[1]}{W[3]}{note}</div></div>')
