"""Portal home, second mockup (2026-12-23). Made-up people. Run: python3 mockup-home-v2.py <icons dir> <inter woff2> <icon.svg> <out dir>"""
import sys,re,os
ICONS,FONT,MARK,OUT=[os.path.abspath(a) for a in sys.argv[1:5]]
def ic(n,s=18):
    t=re.sub(r'<!--.*?-->','',open(f'{ICONS}/{n}.svg').read(),flags=re.S)
    t=re.sub(r'\sclass="[^"]*"','',t); return re.sub(r'width="24"\s+height="24"',f'width="{s}" height="{s}"',t)
CSS='''@font-face{font-family:I;src:url("file://%s");font-weight:100 900}*{box-sizing:border-box;margin:0}body{font:14px/1.45 I;background:#F5F4F2;color:#24221F;-webkit-font-smoothing:antialiased}svg{flex:none;display:block}
.app{display:grid;grid-template-columns:232px 1fr;min-height:100vh}.side{background:#fff;border-right:1px solid #E6E3DF;padding:16px 12px;display:flex;flex-direction:column}.brand{display:flex;gap:10px;align-items:center;padding:4px 8px 18px;font-weight:700;line-height:1.25}.brand img{width:30px}.brand small{display:block;font-weight:500;color:#6B6762;font-size:12px}
.nav{display:flex;gap:10px;align-items:center;padding:9px 12px;border-radius:8px;font-weight:600;margin-bottom:2px}.nav svg{color:#6B6762}.nav.on,.nav.on svg{background:#FBEEE5;color:#9A5128}.me{margin-top:auto;border-top:1px solid #E6E3DF;padding:12px 8px 0;display:flex;gap:10px;align-items:center}.av{width:30px;height:30px;border-radius:50%%;display:grid;place-items:center;font-weight:700;font-size:11px;background:#E2EAE9;color:#3F5755;flex:none}.me b,.me small{display:block;line-height:1.3}.me small{color:#6B6762;font-size:12px}
main{padding:32px 40px 44px;max-width:1080px;width:100%%}h1{font-size:26px;letter-spacing:-.02em;line-height:1.2}.sub{color:#6B6762;margin:4px 0 22px}h2{font-size:15px;margin:0 0 10px}section{margin-bottom:26px}.m{color:#6B6762;font-size:13px}.t{font-weight:600}
.card{background:#fff;border:1px solid #E6E3DF;border-radius:12px;box-shadow:0 1px 2px rgba(36,34,31,.04);overflow:hidden}
.news{display:flex;gap:12px;align-items:flex-start;background:#FBEEE5;border-radius:12px;padding:14px 18px;margin-bottom:26px}.news svg{color:#9A5128;margin-top:1px}
.mods{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:14px}.mod{padding:18px;display:flex;gap:14px;align-items:flex-start}.ib{width:40px;height:40px;border-radius:10px;display:grid;place-items:center;color:#fff;flex:none}.mod b{font-size:15px;display:flex;gap:6px;align-items:center}.mod b svg{color:#A9A49D}.mod .m{margin-top:2px}
.row{display:flex;align-items:center;gap:12px;padding:13px 18px;border-top:1px solid #EEECE8}.row:first-child{border-top:0}.row>svg{color:#6B6762}.grow{flex:1;min-width:0}.row>svg.e,.e svg{color:#A9A49D}
.btn{border:1px solid #D4D0CA;background:#fff;border-radius:8px;padding:8px 14px;font:600 13px I;color:#24221F;white-space:nowrap}.btn.p{background:#A65A31;border-color:#A65A31;color:#fff}
.two{display:grid;grid-template-columns:1.35fr 1fr;gap:22px;align-items:start}.tools{display:grid;grid-template-columns:1fr 1fr}.tools .row{border-top:1px solid #EEECE8}.tools .row:nth-child(-n+2){border-top:0}.tools .row:nth-child(even){border-left:1px solid #EEECE8}
.bar{display:none}
.ph .app{display:block}.ph .side{display:none}.ph main{padding:20px 16px 90px}.ph .top{display:flex}.top{display:none;justify-content:space-between;align-items:center;background:#fff;border-bottom:1px solid #E6E3DF;padding:10px 16px}.top img{width:30px}.ph .mods,.ph .two{grid-template-columns:1fr}.ph .mods{gap:10px}.ph .mod{padding:15px;align-items:center}.ph h1{font-size:24px}.ph .two{gap:0}.ph .row{padding:14px 16px}
'''%FONT
def ib(i,c): return f'<span class="ib" style="background:{c}">{ic(i,20)}</span>'
X=ic('external-link',13)
def mod(i,c,t,s,ext=0): return f'<div class="card mod">{ib(i,c)}<div><b>{t}{X if ext else ""}</b><div class="m">{s}</div></div></div>'
HIR=mod('users','#A65A31','Hiring','2 open roles · 5 new applicants')
REC=mod('receipt','#607962','Receipts','Add a receipt or a trip',1)
COM=mod('megaphone','#3F6F8F','Communications request','A design, video, promotion or website edit',1)
def need(t,s,b,p=''): return f'<div class="row">{ic("users",18)}<div class="grow"><div class="t">{t}</div><div class="m">{s}</div></div><button class="btn {p}">{b}</button></div>'
NEED=f'''<section><h2>Needs you today</h2><div class="card">{need("Riley Park, video interview at 10:00 AM","Hiring · Worship Director","Join video","p")}{need("Casey Boyd asked for another interview time","Hiring · Office Manager","Offer times")}{need("5 new applicants for Worship Director","Hiring","Review")}</div></section>'''
def res(i,t,s): return f'<div class="row">{ic(i)}<div class="grow"><div class="t">{t}</div><div class="m">{s}</div></div>{ic("external-link",14).replace("<svg","<svg class=e",1)}</div>'
RES='<section><h2>Guides and files</h2><div class="card">'+res('book-open','Promotion guide','What gets promoted, where and when')+res('shield-check','Communication policies','How and why we communicate')+res('palette','Brand resources','Logos, letterhead and templates')+res('wallet','Expense accounts','Which budget an expense belongs to')+res('key-round','Staff passwords','Asks for your Google sign-in')+'</div></section>'
def tool(i,t): return f'<div class="row">{ic(i)}<span class="t">{t}</span></div>'
TOOLS='<section><h2>Everyday tools</h2><div class="card tools">'+''.join(tool(*a) for a in [('church','Planning Center'),('pencil-ruler','Canva'),('mail','Gmail'),('calendar','Calendar'),('folder','Google Drive'),('briefcase','Job listings')])+'</div></section>'
NEWS=f'<div class="news">{ic("pin")}<div><div class="t">Office closed Monday, January 18</div><div class="m" style="color:#6B5040">For Martin Luther King Jr. Day. Back Tuesday at 9:00 AM.</div></div></div>'
def page(n,who,role,mods,need_,phone=0):
    first=who.split()[0]; ini=''.join(w[0] for w in who.split())
    nav=f'<div class="nav on">{ic("house")}Home</div>'+(f'<div class="nav">{ic("users")}Hiring</div><div class="nav">{ic("settings")}Settings</div>' if need_ else '')
    b=f'''<div class="top"><img src="file://{MARK}"><span class="av">{ini}</span></div><div class="app"><aside class="side"><div class="brand"><img src="file://{MARK}"><div>Christ Community<small>Staff portal</small></div></div>{nav}<div class="me"><span class="av">{ini}</span><div><b>{who}</b><small>{role}</small></div></div></aside><main>
<h1>Good morning, {first}</h1><p class="sub">Tuesday, January 12</p>{NEWS}<section><div class="mods" style="{'' if phone else f'--n:{len(mods)}'}">{''.join(mods)}</div></section>{need_}<div class="two">{RES}{TOOLS}</div></main></div>'''
    open(f'{OUT}/{n}.html','w').write(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><body class="{"ph" if phone else ""}">{b}')
page('home-staff','Morgan Reed','Staff',[COM,REC],'')
page('home-hiring','Taylor Moss','Hiring manager',[HIR,COM,REC],NEED)
page('home-staff-phone','Morgan Reed','Staff',[COM,REC],'',1)
