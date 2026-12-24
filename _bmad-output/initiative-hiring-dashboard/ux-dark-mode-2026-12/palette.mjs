export const P={
 bg:"#1C1917",surface:"#282321","surface-subtle":"#302A27","surface-sunken":"#141110",border:"#3D3632","border-strong":"#857A71",field:"#857A71",divider:"#362F2C",
 text:"#F2EBE2","text-muted":"#BBB0A5","text-faint":"#8C8178",
 chips:{info:["#22303F","#A9C9EA"],warning:["#3E2F14","#F0C878"],accent:["#472B1C","#F2B48F"],danger:["#4B2620","#F5AF9F"],success:["#23382A","#A6D2AB"],neutral:["#3B3531","#D8CEC4"]},
 dangerSolid:"#B4513D",dangerHover:"#A04532",
 avatars:[["#4C3020","#F0BE9E"],["#2B3F3E","#B3D0CE"],["#303F2C","#BAD2B2"],["#433A22","#E2CC97"],["#443530","#DDC2B5"]],
 receipts:{bg:"#201814",surface:"#2D231E","surface-subtle":"#362A24","surface-sunken":"#17110E",border:"#453730","border-strong":"#8C7C70",divider:"#3C3029","text-muted":"#C2B3A6"},
 mod:{ // fill(button) hover ink soft softText frame frameHover onFrame pillText
  receipts:["#B0603A","#9A5230","#E9A27A","#43291C","#F2B48F","#7E4122","#925030","#FFF7EE","#7E4122"],
  hiring:["#4A7A76","#3F6A66","#92C2BD","#223835","#A9D2CD","#2B4F4B","#38615D","#F2FAF8","#2B4F4B"],
  onboarding:["#8C6E30","#785E28","#DCC48F","#3B3119","#E6D2A4","#73592A","#856638","#FFF6E6","#654A20"],
  communications:["#8B6D58","#785C49","#D3B2A2","#3C2F29","#DFC3B6","#5F483D","#70574A","#FFF6F0","#5F483D"]},
 chart:["#C06C3C","#A3BAB7","#94705F","#CDB587","#6B8F6F","#DEB7A0","#5E8BA8","#CBCC96"],other:"#8A837C"};
const L=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
export const cr=(a,b)=>{const[x,y]=[L(a),L(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
if(process.argv[1].endsWith("palette.mjs")){const bad=[];let n=0;const t=(w,a,b,m)=>{n++;const r=cr(a,b);if(process.env.V||r<m)bad.push(`${r<m?"FAIL":"ok  "} ${r.toFixed(2)}/${m} ${w} ${a} on ${b}`)};
 for(const [g,G] of [["portal",P],["receipts",{...P,...P.receipts}]]) for(const s of ["bg","surface","surface-subtle","surface-sunken"]){t(g+" text "+s,G.text,G[s],4.5);t(g+" muted "+s,G["text-muted"],G[s],4.5);t(g+" faint "+s,G["text-faint"],G[s],3);t(g+" edge "+s,G["border-strong"],G[s],3)}
 for(const [k,[b,f]] of Object.entries(P.chips))t("chip "+k,f,b,4.5);P.avatars.forEach(([b,f],i)=>t("avatar"+i,f,b,4.5));t("danger","#FFFFFF",P.dangerSolid,4.5);t("danger",P.dangerSolid,P.surface,3);
 for(const [k,[f,h,ink,so,st,fr,fh,on,pt]] of Object.entries(P.mod)){const G=k=="receipts"?P.receipts:P;t(k+" btn","#FFFFFF",f,4.5);t(k+" btnhover","#FFFFFF",h,4.5);t(k+" btn edge",f,G.surface,3);t(k+" btn edge bg",f,G.bg,3);for(const s of["bg","surface","surface-subtle"])t(k+" ink "+s,ink,G[s],4.5);t(k+" ink on soft",ink,so,4.5);t(k+" soft",st,so,4.5);t(k+" frame",on,fr,4.5);t(k+" frameh",on,fh,4.5);t(k+" pill",pt,"#F3E9DC",4.5);t(k+" pill/frame","#F3E9DC",fr,3)}
 for(const c of [...P.chart,P.other])t("chart",c,P.receipts.surface,3);
 console.log(n+" checks");console.log(bad.join("\n")||"all pass")}
