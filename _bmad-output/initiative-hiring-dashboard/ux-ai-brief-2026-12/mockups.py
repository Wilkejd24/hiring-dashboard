# The AI-drafted design brief. Needs beside it: i.woff2 (Inter), mark.svg (the portal's icon) and package/
# (lucide-static). Made-up people; the draft is written by hand. Writes a1.html to a3.html; shoot.cjs makes the pictures.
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
CSS+="""
.pg{flex:1;padding:30px 32px;display:flex;flex-direction:column;gap:16px;min-width:0}.two{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
.box{background:#fff;border:1px solid #E6E3DF;border-radius:12px;box-shadow:0 1px 2px rgba(36,34,31,.04);overflow:hidden}.row{padding:13px 16px;border-top:1px solid #EFECE8;display:flex;flex-direction:column;gap:6px}.row:first-child{border-top:0}
.k{font-size:14px;font-weight:600}.v{border:1px solid #D4D0CA;border-radius:8px;padding:11px 13px;background:#fff;white-space:pre-line}.v.ai{border:2px solid #5F483D}.ln{display:flex;gap:8px;align-items:flex-start}.ln>.v{flex:1}
.bt{border:1px solid #D4D0CA;border-radius:8px;background:#fff;min-height:44px;padding:0 15px;display:inline-flex;gap:8px;align-items:center;justify-content:center;font-size:14px;font-weight:600}.bt.pr{background:#5F483D;color:#fff;border-color:#5F483D}.bt.sm{min-height:36px;padding:0 11px;font-size:13px}.bt.gh{border-color:transparent;background:none;color:#5F483D}
.say{background:#EFE7E2;border-radius:8px;color:#4A372E;padding:11px 14px;display:flex;gap:10px;align-items:center;font-size:14px;font-weight:600;flex-wrap:wrap}.say .bt{margin-left:auto}
.back{color:#5F483D;font-weight:600;font-size:14px}.side{padding:16px;display:flex;flex-direction:column;gap:12px}h3{font-size:16px;margin:0}
.st{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:12px;font-weight:600;color:#6B6762;line-height:1.25}.st i{display:block;height:4px;background:#E6E3DF;margin-bottom:4px}.st b{color:#5F483D}.st b i{background:#5F483D}
.warn{background:#FBF0DC;color:#6B4708;border-radius:8px;padding:11px 14px;font-size:14px}.bad{background:#FBE9E7;color:#8A2B21;border-radius:8px;padding:11px 14px;font-size:14px;font-weight:600}
.ph .say>span{flex:1 1 200px!important}.ph .say .bt{margin-left:0}.ph .pg{padding:18px 14px 24px}.ph .ln{flex-direction:column;align-items:stretch}.ph .ln .bt{align-self:flex-start}
.chip{font-size:12px;font-weight:600;border-radius:99px;background:#EFECE8;color:#4A4641;padding:3px 10px}
"""
menu=f'<div class=sb><div class=brand><img src=mark.svg><span>Christ Community<small>Staff portal</small></span></div><div>{solid("home")}Home</div><div>{solid("comms")}Communications</div><div class=s>{ic("list-checks")}This week</div><div class=s>{ic("calendar")}Calendar</div><div class="s on">{ic("inbox")}Requests</div></div>'
bt=lambda t,i='',c='':f'<span class="bt {c}">{ic(i,16) if i else ""}{t}</span>'
cp=bt('Copy','copy','sm')
row=lambda k,v,note='',copy=1,ai=0:f'<div class=row><div class=k>{k} <span class=m>{note}</span></div><div class=ln><div class="v{" ai" if ai else ""}">{v}</div>{cp if copy else ""}</div></div>'
DESC="""The job: A monthly calendar people take home on Sunday and put on the fridge. We fill it in ourselves every month.

What it should do: Make people want to come to something.

Who it is for: Everyone on Sunday. They read it at home, on the fridge.

What to make: Calendar or schedule: keep the big squares from the one we have now. The rest of that one feels crowded, so give everything more room.

The look: Warm and simple. Easy to read matters most.

This is a template we fill in ourselves. We need one we can edit in Canva, not only a finished file.
Who fills it in: Office
Size: Letter, both sides
Why that day: We print February that week"""
CONTENT='What changes, and what stays: Every month: the name of the month, the dates and the events. Our name, address and service times stay.'
QS=['What goes on the back?','About how many events are in a busy month?','Which logo and colors should they use?']
def questions(ph,own=0):
    f=lambda t,v='':f'<div class=q><span class=l>{t}</span><div class=b style="min-height:44px;padding:9px 12px"><span style="color:{"#24221F" if v else "#8A857F"}">{v or "Your answer, if you know it"}</span></div></div>'
    return f'<div class="box side"><h3>What a designer may still ask</h3><span class=m>These answers aren’t in the request.</span>{f(QS[0],"More events. No ads.")}{f(QS[1])}{f(QS[2])}<div style="display:flex;gap:8px;flex-wrap:wrap">{bt("Draft again with these","sparkles")}{"" if own else bt("Ask Noel the rest","","gh")}</div></div>'
said=lambda ph:f'<div class=say>{ic("sparkles",18)}<span style="flex:1">AI draft. Check every line before saving.</span>{bt("Put back what was here","undo-2","sm")}</div>'
descrow=lambda ph:f'<div class=row><div class=k>What are you looking for?</div>{said(ph)}<div class=ln><div class="v ai">{DESC}</div>{cp}</div></div>'
W='Word for word from the request'
cap=lambda t,l:f'<p class=cap>{t}</p><p class=lead>{l}</p>'
def page(f,w,b): open(f,'w').write(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><body style="width:{w}px">{b}')
asked=lambda rows:'<div class="box side" style="gap:11px"><h3>What was asked</h3>'+''.join(f'<div style="font-size:14px"><span class=m>{a}</span><br>{b}</div>' for a,b in rows)+'</div>'
RAW=[('What is it for?','Monthly printed calendar'),('Who is it for?','Everyone on Sunday'),('What do you need made?','Calendar or schedule'),('Is it new, a change or a template?','A template we fill in ourselves'),('Where will you fill it in?','Canva'),('Who will fill it in?','Office'),('What size?','Letter, both sides'),('What changes each time, and what stays?','Every month: the name of the month, the dates and the events. Our name, address and service times stay.'),('Tell us about it','People take it home on Sunday and put it on the fridge. It should be easy to read, and make them want to come to something.'),('Which words fit the look?','Warm, Simple'),('Inspiration: calendar-now.pdf','The big squares. The rest feels crowded.'),('When do you need it?','January 25'),('Why that day?','We print February that week')]
old="""Make: Calendar or schedule
This is a template we fill in ourselves. We need one we can edit in Canva, not only a finished file.
Who fills it in: Office
People take it home on Sunday and put it on the fridge. It should be easy to read, and make them want to come to something.
The look: Warm, Simple
Size: Letter, both sides
Why that day: We print February that week"""
steps='<div class=st><b><i></i>To send</b><span><i></i>With the design team</span><span><i></i>Done</span></div>'
r2=lambda k,v:f'<div style="border-top:1px solid #EFECE8;padding:8px 0;font-size:14px;display:flex;gap:8px"><div style="flex:1;white-space:pre-line"><span class=m>{k}</span>\n{v}</div>{ic("copy",16)}</div>'
card=f'<div class="box side"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="display:flex;gap:8px">{ic("palette")}Design</h3><span class=chip>Send by January 18</span></div>{steps}<div style="display:flex;justify-content:space-between;align-items:center"><span class=k>Ready for the design team’s form</span><span class=back>Edit</span></div>{bt("Draft the brief with AI","sparkles")}<div>{r2("Title","Monthly printed calendar")}{r2("Content",CONTENT)}{r2("What are you looking for?",old)}<div style="border-top:1px solid #EFECE8;padding-top:8px" class=m>The other answers follow, as today.</div></div><div style="display:flex;gap:8px">{bt("Open their form","external-link","pr")}{bt("I sent it")}</div></div>'
page('a1.html',1240,cap('1. Start on the request','Left: what the person wrote. Right: today’s brief, which puts those words in a list. The new part is one button, “Draft the brief with AI”.')
 +f'<div class=win>{menu}<div class=pg><span class=back>‹ Requests</span><div><h1>Monthly printed calendar</h1><span class=m>Not an event · Noel asked</span></div><div style="display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:18px;align-items:start">{asked(RAW)}{card}</div></div></div>')
form=lambda ph:f'<div class=box>{row("Title","Monthly printed calendar",W)}{row("Content",CONTENT,W)}{descrow(ph)}<div class=row><span class=m>Dates, sizes, file types and the other answers stay as they are today.</span></div></div>'
save=f'<div class="box side"><h3>Send by January 18</h3>{bt("Save","","pr")}{bt("Open their form","external-link")}</div>'
page('a2.html',1240,cap('2. The AI draft, ready to check','The AI writes one answer only: “What are you looking for?”. The exact words, dates and sizes are copied, so it can’t change them. What isn’t known becomes a short list of questions. This example draft was written by hand to show the idea.')
 +f'<div class=win>{menu}<div class=pg><span class=back>‹ Monthly printed calendar</span><div><h1>Design brief</h1><span class=m>Ready to copy into the design team’s form. Nothing is sent from here.</span></div><div class=two>{form(0)}<div style="display:grid;gap:16px">{save}{questions(0)}</div></div></div></div>')
phone=lambda b:f'<div class=ph><div class=pt>{solid("comms")}Communications<span class=av>PN</span></div><div class=pg>{b}</div></div>'
small=lambda t,b:f'<div style="display:grid;gap:8px"><b style="font-size:16px">{t}</b><div class="box side">{b}</div></div>'
sts=(small('While it writes',f'<span class=k>What are you looking for?</span><div class=v style="color:#8A857F">{old.split(chr(10))[0]}…</div><span class=k style="display:flex;gap:8px;color:#5F483D">{ic("loader-circle")}Drafting… This can take up to a minute.</span>')
 +small('When it doesn’t work','<span class=bad>The draft didn’t work. Your brief is as it was.</span>'+f'<div>{bt("Try again")}</div>')
 +small('When someone already changed the brief',f'<span class=k>Put an AI draft in place of what’s here?</span><span style="font-size:14px">Someone has changed this answer. You can put it back afterwards.</span><div style="display:flex;gap:8px">{bt("Draft it","","pr")}{bt("Keep what’s here")}</div>')
 +small('Asking the person',f'<span class=k>What do you need to know from Noel?</span><div class=v>{QS[1]}\n{QS[2]}</div><span class=m>Noel sees it on their Home page and can write back.</span><div style="display:flex;gap:8px">{bt("Send the question","","pr")}{bt("Back","","gh")}</div>'))
sts+=small('What goes to the AI',f'<span class=k>Sent</span><span style="font-size:14px">The answers about the design, what was written about each attachment, and your answers to the questions.</span><span class=k>Never sent</span><span style="font-size:14px">The name and email of the person who asked, who fills it in, notes between staff, and the pictures, files and links themselves.</span><span class=m>This box explains the drawing. It isn’t on the screen.</span>')
page('a3.html',1000,cap('3. On a phone, and the other moments','Left: the same draft on a phone. Right: what you see while it writes, when it fails, before it replaces someone’s words, and when you ask the person.')
 +f'<div style="display:grid;grid-template-columns:390px 1fr;gap:44px;align-items:start">{phone(f"<span class=back>‹ Monthly printed calendar</span><h1>Design brief</h1>{form(1)}{questions(1)}{bt("Save","","pr")}")}<div style="display:grid;gap:26px">{sts}</div></div>')
