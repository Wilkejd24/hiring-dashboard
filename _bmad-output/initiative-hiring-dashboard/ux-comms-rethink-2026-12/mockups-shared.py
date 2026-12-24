import re
def ic(n,s=18):
    t=open(f'package/icons/{n}.svg').read(); t=re.sub(r'<!--.*?-->','',t,flags=re.S)
    t=re.sub(r'\swidth="24"',f' width="{s}"',t,count=1); return re.sub(r'\sheight="24"',f' height="{s}"',t,count=1)
# key: name icon field ink accent soft pages(icon) active title rows button
M={
'h':('Hiring','users','#3F6663','#fff','#3F6663','#E4ECEB',[('Today','inbox'),('Roles','briefcase-business'),('Reports','chart-column'),('Keep in mind','bookmark')],1,'Roles',[('Youth Pastor','Full time · Ministry','12 people'),('Office Assistant','Part time · Office','7 people'),('Sound Technician','Part time · Worship','4 people')],'Add a role'),
'o':('Onboarding','clipboard-check','#CCB587','#302F2E','#80632A','#F6EFDD',[('New hires','users'),('Checklists','list'),('Good to know','book-open')],0,'New hires',[('Avery Sample','Starts January 11 · Office','6 of 14'),('Jordan Example','Started December 7 · Kids','11 of 14'),('Sam Placeholder','Started November 2 · Music','14 of 14')],'Start onboarding'),
'r':('Receipts','receipt','#A65A31','#fff','#A65A31','#FBEEE5',[('My receipts','receipt'),('Mileage','car'),('Spending','chart-pie')],0,'My receipts',[('Paper Lantern Supply','December 18 · Office supplies','$42.10'),('Blue Door Bakery','December 12 · Hospitality','$18.75'),('Corner Hardware','December 3 · Building','$63.40')],'Add a receipt'),
'c':('Communications','megaphone','#5F483D','#fff','#5F483D','#EFE7E2',[('This week','list-checks'),('Calendar','calendar'),('To do','list-todo'),('My requests','inbox')],0,'This week',[('Food drive','Sunday announcement','Due Friday'),('Winter retreat','Friday email','Due Friday'),('Parent night','Lobby slides','Ready')],'Add'),
}
CSS='''@font-face{font-family:I;src:url(i.woff2);font-weight:100 900}*{box-sizing:border-box}body{margin:0;background:#fff;font:14px/1.45 I;color:#24221F}
svg{flex:none}.win{display:flex;border:1px solid #CFCAC3;border-radius:14px;overflow:hidden;background:#F5F4F2}
.sb{width:204px;padding:14px 10px;flex:none;background:#fff;border-right:1px solid #E6E3DF;display:flex;flex-direction:column;gap:2px}
.brand{display:flex;gap:9px;align-items:center;font-weight:650;font-size:13px;line-height:1.2;padding:0 6px 12px}.brand small{display:block;font-weight:550;opacity:.75;font-size:11px}.brand img{width:30px}
.e{display:flex;gap:9px;align-items:center;padding:7px 9px;border-radius:8px;font-weight:600;font-size:13px}.sub{padding-left:24px}
.main{flex:1;min-width:0}.pg{padding:22px 24px}h1{font-size:21px;margin:0;letter-spacing:-.01em}.hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
.btn{display:inline-flex;gap:6px;align-items:center;color:#fff;border-radius:8px;padding:9px 13px;font-weight:600;font-size:13px}
.card{background:#fff;border:1px solid #E6E3DF;border-radius:12px;overflow:hidden}.row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 15px;border-top:1px solid #EEECE8}.row:first-child{border:0}.row b{font-weight:600}.row small{display:block;color:#6B6762;font-size:12.5px}.row>span{font-weight:600;font-size:13px;white-space:nowrap}
.cap{font-size:20px;font-weight:700;margin:0 0 4px}.lead{margin:0 0 20px;color:#55514C;font-size:15px;max-width:900px}
.ph{width:300px;height:560px;border:1px solid #CFCAC3;border-radius:28px;overflow:hidden;background:#F5F4F2;display:flex;flex-direction:column}
.pt{display:flex;gap:10px;align-items:center;padding:15px 16px;font-weight:650;font-size:15px}.av{margin-left:auto;width:28px;height:28px;border-radius:50%;background:#fff;color:#302F2E;display:grid;place-items:center;font-size:11px;font-weight:700}
.nav{margin-top:auto;background:#fff;border-top:1px solid #E6E3DF;display:flex;padding:9px 4px 14px}.nav div{flex:1;text-align:center;font-size:10.5px;font-weight:600;color:#6B6762}.nav i{display:grid;place-items:center;width:42px;height:28px;margin:0 auto 2px;border-radius:9px}'''
mark='<img src=mark.svg>'
def side(k,filled):
    m=M[k]; o=f'<div class=sb style="{"background:"+m[2]+";color:"+m[3]+";border:0" if filled else ""}"><div class=brand>{mark if not filled else "<span style=background:#fff;border-radius:9px;padding:4px;display:flex>"+mark.replace("img ","img style=width:24px ")+"</span>"}<span>Christ Community<small>Staff portal</small></span></div><div class=e>{ic("house")}Home</div>'
    for j,n in M.items():
        o+=f'<div class=e {"" if filled else "style=color:"+("#24221F")}>{ic(n[1])}{n[0]}</div>'
        if j==k:
            for q,(p,i) in enumerate(n[6]):
                on=q==n[7]; st=(f'background:#fff;color:{m[4]}' if filled else f'background:{m[2]};color:{m[3]}') if on else ''
                o+=f'<div class=sub><div class=e style="{st}">{ic(i,16)}{p}</div></div>'
    return o+f'<div class=e>{ic("settings")}Settings</div></div>'
def rows(m): return '<div class=card>'+''.join(f'<div class=row><div><b>{a}</b><small>{b}</small></div><span>{c}</span></div>' for a,b,c in m[9])+'</div>'
def win(k,filled):
    m=M[k]; band='' if filled else f'<div style="background:{m[2]};color:{m[3]};padding:13px 24px;font-weight:650;font-size:16px;display:flex;gap:10px;align-items:center">{ic(m[1],20)}{m[0]}</div>'
    return f'<div class=win style=height:372px>{side(k,filled)}<div class=main>{band}<div class=pg><div class=hd><h1>{m[8]}</h1><span class=btn style=background:{m[4]}>{ic("plus",16)}{m[10]}</span></div>{rows(m)}</div></div></div>'
def phone(k):
    m=M[k]; nv=f'<div><i>{ic("house",20)}</i>Home</div>'+''.join(f'<div style="{"color:"+("#302F2E" if q==m[7] else "")}"><i style="{"background:"+m[2]+";color:"+m[3] if q==m[7] else ""}">{ic(i,20)}</i>{p.replace("My r","R")}</div>' for q,(p,i) in enumerate(m[6][:4]))
    if k=='r':
        t=lambda p,i,on=0:f'<div style="{"color:#302F2E" if on else ""}"><i style="{"background:"+m[2]+";color:#fff" if on else ""}">{ic(i,20)}</i>{p}</div>'
        nv=t('Home','house')+t('Receipts','receipt',1)+f'<div style="position:relative"><span style="position:absolute;left:50%;top:-30px;margin-left:-29px;width:58px;height:58px;border-radius:50%;background:{m[2]};color:#fff;border:4px solid #fff;display:grid;place-items:center">{ic("plus",26)}</span></div>'+t('Spending','chart-pie')+t('Mileage','car')
    return f'<div class=ph><div class=pt style="background:{m[2]};color:{m[3]}">{ic(m[1],20)}{m[0]}<span style="margin-left:auto;display:flex">{ic("settings",21)}</span><span class=av style=margin-left:4px>RS</span></div><div class=pg style=padding:18px><h1 style=margin-bottom:12px>{m[8]}</h1>{rows(m)}<div class=btn style="background:{m[4]};margin-top:14px;width:100%;justify-content:center;padding:12px">{ic("plus",16)}{m[10]}</div></div><div class=nav>{nv}</div></div>'
def page(f,w,b): open(f,'w').write(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><body style="width:{w}px;padding:32px">{b}')
g=lambda f:'<div style="display:grid;grid-template-columns:1fr 1fr;gap:22px">'+''.join(win(k,f) for k in M)+'</div>'
page('a.html',1500,'<p class=cap>A. The whole menu takes the module’s color</p><p class=lead>On a phone, the top bar takes it, and Settings moves up there. Home and Settings stay white, so color always means you are inside a module.</p>'+g(True)+'<div style="display:flex;gap:26px;justify-content:center;margin-top:28px">'+''.join(phone(k) for k in M)+'</div>')
page('b.html',1500,'<p class=cap>B. A color bar across the top</p><p class=lead>The menu stays white. The bar carries the module’s name and color. A phone looks the same as in A.</p>'+g(False))
# settings
def wmenu(on): 
    return f'<div class=sb style="width:216px"><div class=brand>{mark}<span>Christ Community<small>Staff portal</small></span></div><div class=e>{ic("house")}Home</div>'+''.join(f'<div class=e><span style="color:{m[4]};display:flex">{ic(m[1])}</span>{m[0]}</div>' for m in M.values())+f'<div class=e style="background:#302F2E;color:#fff">{ic("settings")}Settings</div></div>'
G=[('People and portal','settings','#302F2E','#fff',[('People','Who can sign in and what each person can do','12 people'),('Home page','Links, guides and the notice everyone sees',''),('Access log','Who looked at or changed what','')]),
('Hiring','users',*M['h'][2:4],[('Message templates','Emails you send to candidates','8 active'),('Interview templates','Questions and scorecards','4'),('Calendar','Google Calendar and interview times','Connected'),('Job listings page','What people see at the public jobs site',''),('Records and holds','How long candidate records are kept','')]),
('Onboarding','clipboard-check',*M['o'][2:4],[('Checklists','Tasks for each new hire','3 active'),('Good to know','What every new hire can read','')]),
('Receipts','receipt',*M['r'][2:4],[('Who can use it','','Admins'),('Accounts','The budget list receipts go under','24 accounts'),('Mileage rate','','72.5¢ a mile'),('Church address','Where trips usually start','Set'),('Move from the old app','Bring in receipts and trips','')]),
('Communications','megaphone',*M['c'][2:4],[('Who can use it','','Admins'),('Places','Where things go out, and how many weeks each level gets','9 places'),('Design site','Where design requests are sent','Not set')])]
def grp(x):
    n,i,bg,ink,r=x
    return f'<div class=card><div style="background:{bg};color:{ink};padding:10px 15px;font-weight:650;display:flex;gap:9px;align-items:center">{ic(i)}{n}</div>'+''.join(f'<div class=row style="{"border:0" if q==0 else ""}"><div><b>{a}</b>{f"<small>{b}</small>" if b else ""}</div><span style="display:flex;gap:8px;align-items:center;color:{"#8A5A00" if c=="Not set" else "#6B6762"}">{c}{ic("chevron-right",16)}</span></div>' for q,(a,b,c) in enumerate(r))+'</div>'
find=f'<div style="background:#fff;border:1px solid #D4D0CA;border-radius:9px;padding:10px 13px;color:#6B6762;display:flex;gap:9px;align-items:center;margin:14px 0 18px">{ic("search")}Find a setting</div>'
two=f'<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start"><div style="display:grid;gap:18px">{grp(G[0])}{grp(G[1])}</div><div style="display:grid;gap:18px">{grp(G[3])}{grp(G[4])}{grp(G[2])}</div></div>'
page('s1.html',1340,'<p class=cap>1. Settings opens to one page with everything on it</p><p class=lead>Grouped by module, in each module’s color, with what is set now on the right.</p>'+f'<div class=win>{wmenu(0)}<div class=main><div class=pg style="padding:28px 32px"><h1 style=font-size:25px>Settings</h1>{find}{two}</div></div></div>')
m=M['r']; ch=lambda t,on:f'<div class=e style="{"background:#FBEEE5;color:#8F4D2A" if on else ""}">{t}</div>'
pick=''.join(f'<div class=row><div style="display:flex;gap:11px;align-items:center"><span style="width:18px;height:18px;border-radius:50%;border:{"5.5px solid #A65A31" if on else "1.5px solid #A9A39B"}"></span><div><b>{a}</b><small>{b}</small></div></div></div>' for a,b,on in [('Nobody','It is hidden from everyone',0),('Admins','Only admins see it',1),('Everyone','All staff see it',0)])
one=f'<div class=win style=height:470px>{side("r",True).replace("</div><div class=e>"+ic("settings")+"Settings</div></div>","</div><div class=e>"+ic("settings")+"Settings</div></div>").replace("background:#fff;color:#A65A31","")}<div class=main><div class=pg style="padding:28px 32px"><div style="font-weight:600;color:#A65A31;margin-bottom:8px">‹ All settings</div><h1 style="font-size:25px;margin-bottom:18px">Receipts settings</h1><div style="display:flex;gap:28px"><div style="width:190px;display:grid;gap:2px;align-content:start">{ch("Who can use it",1)}{ch("Accounts",0)}{ch("Mileage rate",0)}{ch("Church address",0)}{ch("Move from the old app",0)}</div><div style="flex:1"><h1 style="font-size:18px">Who can use it</h1><p style="margin:4px 0 14px;color:#6B6762">Who sees Receipts in the menu and on Home.</p><div class=card>{pick}</div></div></div></div></div></div>'
one=one.replace(ic("chart-pie",16)+'Spending</div></div>',ic("chart-pie",16)+f'Spending</div></div><div class=sub><div class=e style="background:#fff;color:#A65A31">{ic("settings",16)}Receipts settings</div></div>')
sp=f'<div class=ph style="height:720px;width:330px"><div class=pt style="background:#fff;border-bottom:1px solid #E6E3DF">{mark.replace("img ","img style=width:28px ")}<span style="margin-left:auto;display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:#302F2E;color:#fff">{ic("settings",20)}</span><span class=av style=background:#E4ECEB;margin-left:0>RS</span></div><div class=pg style="padding:18px 16px;overflow:hidden;flex:1"><h1>Settings</h1>{find}<div style="display:grid;gap:14px">{grp(G[0])}{grp(G[3])}{grp(G[4])}</div></div><div class=nav>'+''.join(f'<div style="{"color:#302F2E" if q==5 else ""}"><i style="{"background:#302F2E;color:#fff" if q==5 else ""}">{ic(i,20)}</i>{n}</div>' for q,(n,i) in enumerate([('Home','house'),('Hiring','users'),('Onboard','clipboard-check'),('Receipts','receipt'),('Comms','megaphone')]))+'</div></div>'
page('s2.html',1340,'<div style="display:flex;gap:30px;align-items:flex-start"><div style="flex:1"><p class=cap>2. Each module’s settings are also in its own menu</p><p class=lead>You never leave the module to change how it works.</p>'+one+'</div><div><p class=cap>On a phone</p><p class=lead>Settings opens from the top.</p>'+sp+'</div></div>')
