(async function siteworkAppBootstrap(){
await SiteworkStorage.init();
if(window.SiteworkCloud&&window.SiteworkCloud.init)await window.SiteworkCloud.init();

const $=id=>document.getElementById(id),R=Math.PI/180,num=id=>parseFloat($(id).value);
const {dms,norm}=window.SiteworkGeo;
const f=(v,d=3)=>isFinite(v)?v.toFixed(d):"–";
const line=(a,b,c)=>`<div><span>${a}</span><b${c?` class="${c}"`:""}>${b}</b></div>`;

/* Tabs */
const tabs=[["t-home","Home"],["t-coord","Coordinates"],["t-inv","Inverse"],["t-trav","Traverse"],["t-lev","Levelling"],["t-ts","Total station"],["t-res","Resection"],["t-cur","Curves"],["t-misc","Area & units"],["t-xf","Transform"],["t-vc","Vertical"],["t-ew","Earthwork"],["t-bk","Booking"],["t-job","Jobs"],["t-dt","Data"],["t-rp","Report"],["t-gps","GPS"],["t-ex","Export"],["t-qt","Quantities"],["t-bq","Estimate"],["t-sc","Schedule"],["t-lg","Site log"],["t-wt","Site tools"],["t-account","Account"]];
tabs.forEach(([id,name],i)=>{const b=document.createElement("button");b.textContent=name;b.setAttribute("role","tab");b.onclick=()=>show(id);b.dataset.id=id;$("tabs").appendChild(b)});
function show(id){tabs.forEach(([t])=>$(t).classList.toggle("on",t===id));[...$("tabs").children].forEach(b=>b.setAttribute("aria-selected",b.dataset.id===id));try{history.replaceState(null,"","#"+id.slice(2))}catch(e){}}
const h0=location.hash.slice(1)||"home";show($("t-"+h0)?"t-"+h0:"t-home");

/* UTM (WGS84) */
const A=6378137,F=1/298.257223563,E2=F*(2-F),EP=E2/(1-E2),K0=.9996;
function ang(ev){let d;if(ev&&ev.target.id==="dms"){const m=$("dms").value.match(/-?\d+(\.\d+)?/g)||[];const sg=$("dms").value.trim().startsWith("-")?-1:1;d=sg*(Math.abs(+m[0]||0)+(+m[1]||0)/60+(+m[2]||0)/3600);$("dd").value=d.toFixed(8).replace(/\.?0+$/,"")}else{d=num("dd");if(!ev||ev.target.id==="dd")$("dms").value=dms(d)}
$("o-ang").innerHTML=line("Decimal",f(d,8)+"°")+line("DMS",dms(d))+line("Radians",f(d*R,8))+line("Gradians",f(d*400/360,5))}

/* Vincenty inverse */
function vinc(p1,l1,p2,l2){const b=A*(1-F),L=(l2-l1)*R,U1=Math.atan((1-F)*Math.tan(p1*R)),U2=Math.atan((1-F)*Math.tan(p2*R)),sU1=Math.sin(U1),cU1=Math.cos(U1),sU2=Math.sin(U2),cU2=Math.cos(U2);
let lam=L,it=0,ll,sS,cS,sig,sa,ca2,c2;
do{const sl=Math.sin(lam),cl=Math.cos(lam);sS=Math.hypot(cU2*sl,cU1*sU2-sU1*cU2*cl);if(!sS)return{s:0,a1:0,a2:0};cS=sU1*sU2+cU1*cU2*cl;sig=Math.atan2(sS,cS);sa=cU1*cU2*sl/sS;ca2=1-sa*sa;c2=ca2?cS-2*sU1*sU2/ca2:0;const C=F/16*ca2*(4+F*(4-3*ca2));ll=lam;lam=L+(1-C)*F*sa*(sig+C*sS*(c2+C*cS*(-1+2*c2*c2)))}while(Math.abs(lam-ll)>1e-12&&++it<200);
const u2=ca2*(A*A-b*b)/(b*b),a=1+u2/16384*(4096+u2*(-768+u2*(320-175*u2))),B=u2/1024*(256+u2*(-128+u2*(74-47*u2)));
const ds=B*sS*(c2+B/4*(cS*(-1+2*c2*c2)-B/6*c2*(-3+4*sS*sS)*(-3+4*c2*c2)));
return{s:b*a*(sig-ds),a1:norm(Math.atan2(cU2*Math.sin(lam),cU1*sU2-sU1*cU2*Math.cos(lam))/R),a2:norm(Math.atan2(cU1*Math.sin(lam),-sU1*cU2+cU1*sU2*Math.cos(lam))/R),it}}
function inverse(){
const v=vinc(num("p1"),num("l1"),num("p2"),num("l2"));
$("o-vin").innerHTML=isFinite(v.s)?line("Geodesic distance",f(v.s)+" m")+line("",f(v.s/1000,4)+" km")+line("Forward azimuth",dms(v.a1))+line("Back azimuth",dms(norm(v.a2+180)))+(v.it>=199?line("Note","No convergence (near-antipodal points)","warn"):""):line("Result","Check inputs","warn");
const dE=num("e2")-num("e1"),dN=num("n2")-num("n1"),az=norm(Math.atan2(dE,dN)/R);
$("o-pl").innerHTML=line("Distance",f(Math.hypot(dE,dN))+" m")+line("Azimuth",dms(az)+"  ("+f(az,5)+"°)")+line("Back azimuth",dms(norm(az+180)))+line("ΔE / ΔN",f(dE)+" / "+f(dN));
const a=num("faz")*R,d=num("fd");
$("o-pf").innerHTML=line("E2",f(num("e1")+d*Math.sin(a))+" m")+line("N2",f(num("n1")+d*Math.cos(a))+" m")}

/* Editable tables */
function buildTable(id,head,rows,mk){const t=$(id);t.innerHTML="<thead><tr>"+head.map(h=>`<th>${h}</th>`).join("")+"</tr></thead><tbody></tbody>";rows.forEach(r=>mk(t.tBodies[0],r))}
const tIn=(v)=>`<input type="number" step="any" value="${v}" aria-label="value">`;
let legs=[[0,100],[90,100],[180,100.02],[270,99.98]],setups=[[1.352,0.894],[1.108,1.627],[0.943,1.335],[1.521,0.616]];
function drawTrav(){buildTable("ttab",["Leg","Azimuth °","Dist m","ΔE","ΔN","Adj E","Adj N"],legs,(tb,r)=>{});
const tb=$("ttab").tBodies[0];legs.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=`<td>${i+1}</td><td>${tIn(r[0])}</td><td>${tIn(r[1])}</td><td></td><td></td><td></td><td></td>`;tr.querySelectorAll("input").forEach((inp,j)=>inp.oninput=()=>{legs[i][j]=parseFloat(inp.value);trav()})});trav()}
function trav(){const tb=$("ttab").tBodies[0];let sE=0,sN=0,P=0;const d=legs.map(([a,l])=>{const dE=l*Math.sin(a*R),dN=l*Math.cos(a*R);sE+=dE;sN+=dN;P+=l;return[dE,dN,l]});
let E=num("tE"),N=num("tN");d.forEach(([dE,dN,l],i)=>{const cE=-sE*l/P,cN=-sN*l/P;E+=dE+cE;N+=dN+cN;const c=tb.rows[i].cells;c[3].textContent=f(dE);c[4].textContent=f(dN);c[5].textContent=f(E);c[6].textContent=f(N)});
const m=Math.hypot(sE,sN),ratio=m?P/m:Infinity,good=ratio>=(+$("tcl").value||5000);
$("o-trav").innerHTML=line("Perimeter",f(P)+" m")+line("Misclosure ΔE / ΔN",f(sE,4)+" / "+f(sN,4)+" m")+line("Linear misclosure",f(m,4)+" m")+line("Relative precision",isFinite(ratio)?"1 : "+Math.round(ratio).toLocaleString("en"):"perfect closure",good?"ok":"warn")+line("Needed for this survey","1 : "+(+$("tcl").value).toLocaleString("en"),good?"ok":"warn")+line("Area (adjusted)",areaAdj(d,sE,sN,P))}
function areaAdj(d,sE,sN,P){let E=0,N=0,pts=[[0,0]];d.forEach(([dE,dN,l])=>{E+=dE-sE*l/P;N+=dN-sN*l/P;pts.push([E,N])});let s=0;for(let i=0;i<pts.length-1;i++)s+=pts[i][0]*pts[i+1][1]-pts[i+1][0]*pts[i][1];const a=Math.abs(s)/2;return f(a,2)+" m² ("+f(a/1e4,4)+" ha)"}
$("tadd").onclick=()=>{legs.push([0,0]);drawTrav()};$("tdel").onclick=()=>{if(legs.length>3){legs.pop();drawTrav()}};

function drawLev(){buildTable("ltab",["Setup","BS m","FS m","RL m","Adj RL m"],setups,()=>{});
const tb=$("ltab").tBodies[0];setups.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=`<td>${i+1}</td><td>${tIn(r[0])}</td><td>${tIn(r[1])}</td><td></td><td></td>`;tr.querySelectorAll("input").forEach((inp,j)=>inp.oninput=()=>{setups[i][j]=parseFloat(inp.value);lev()})});lev()}
function lev(){const tb=$("ltab").tBodies[0],n=setups.length;let rl=num("lRL");const rls=setups.map(([b,fs])=>rl+=b-fs);
const mis=rls[n-1]-num("lEnd"),tol=num("lC")*Math.sqrt(num("lK"))/1000,ok=Math.abs(mis)<=tol;
rls.forEach((v,i)=>{const c=tb.rows[i].cells;c[3].textContent=f(v);c[4].textContent=f(v-mis*(i+1)/n)});
const sb=setups.reduce((a,r)=>a+r[0],0),sf=setups.reduce((a,r)=>a+r[1],0);
$("o-lev").innerHTML=line("Σ BS − Σ FS",f(sb-sf,4)+" m")+line("Computed closing RL",f(rls[n-1])+" m")+line("Misclosure",f(mis*1000,1)+" mm")+line("Allowable",f(tol*1000,1)+" mm",ok?"ok":"warn")+line("Status",ok?"Within tolerance":"Exceeds tolerance, re-observe",ok?"ok":"warn")}
$("ladd").onclick=()=>{setups.push([0,0]);drawLev()};$("ldel").onclick=()=>{if(setups.length>2){setups.pop();drawLev()}};

/* Total station */
const tsF={"g-set":[["sE","Station E (m)",5000],["sN","Station N (m)",5000],["sH","Station RL (m)",100],["hi","Instrument height (m)",1.532],["bE","Backsight E (m)",5000],["bN","Backsight N (m)",5100],["hb","HCR on backsight","0",1]],
"g-obs":[["hz","HCR to target","65°30′15″",1],["za","Zenith angle","87°12′40″",1],["sd","Slope distance (m)",152.384],["ht","Prism height (m)",1.8],["ppm","Atmospheric ppm",12],["pc","Prism constant (mm)",-30]],
"g-face":[["fl","HCR face left","65°30′15″",1],["fr","HCR face right","245°30′35″",1],["zl","Zenith face left","87°12′40″",1],["zr","Zenith face right","272°47′30″",1]],
"g-so":[["dE","Design E (m)",5080.5],["dN","Design N (m)",5042.25]]};
for(const g in tsF)$(g).innerHTML=tsF[g].map(([id,l,v,a])=>`<label>${l}<input id="${id}" ${a?'type="text"':'type="number" step="any"'} value="${v}"></label>`).join("");
const pa=id=>{const s=$(id).value.trim(),m=s.match(/\d+(\.\d+)?/g);if(!m)return NaN;const v=(+m[0])+(+m[1]||0)/60+(+m[2]||0)/3600;return s.startsWith("-")?-v:v};
function ts(){
const sE=num("sE"),sN=num("sN"),sH=num("sH"),hi=num("hi"),bE=num("bE"),bN=num("bN"),hb=pa("hb"),azb=norm(Math.atan2(bE-sE,bN-sN)/R);
const az=norm(azb+pa("hz")-hb),z=pa("za")*R,sd=num("sd")*(1+num("ppm")/1e6)+num("pc")/1000;
const hd=sd*Math.sin(z),vd=sd*Math.cos(z),dh=vd+hi-num("ht")+(1-.13)*hd*hd/(2*6371000);
$("o-obs").innerHTML=line("Backsight azimuth",dms(azb))+line("Azimuth to target",dms(az))+line("Corrected slope dist",f(sd)+" m")+line("Horizontal distance",f(hd)+" m")+line("Height difference",f(dh)+" m")+line("Target E",f(sE+hd*Math.sin(az*R))+" m")+line("Target N",f(sN+hd*Math.cos(az*R))+" m")+line("Target RL",f(sH+dh)+" m");
const L=pa("fl"),Rr=pa("fr"),d=norm(Rr-L)-180,zl=pa("zl"),zr=pa("zr"),ie=(zl+zr-360)/2;
$("o-face").innerHTML=line("Mean HCR",dms(norm(L+d/2)))+line("Collimation error (2c)",f(d*3600,1)+"″",Math.abs(d*3600)>20?"warn":"ok")+line("Vertical index error",f(ie*3600,1)+"″",Math.abs(ie*3600)>20?"warn":"ok")+line("Mean zenith angle",dms((zl-zr+360)/2));
const dE=num("dE")-sE,dN=num("dN")-sN,da=norm(Math.atan2(dE,dN)/R),ar=norm(da-azb);
$("o-so").innerHTML=line("Azimuth to design point",dms(da))+line("Horizontal distance",f(Math.hypot(dE,dN))+" m")+line("Angle right of backsight",dms(ar))+line("Set HCR to",dms(norm(hb+ar)))}
Object.values(tsF).flat().forEach(([id])=>$(id).addEventListener("input",ts));

/* More tools */
const mkf=(g,a)=>{$(g).innerHTML=a.map(([id,l,v])=>`<label>${l}<input id='${id}' type='number' step='any' value='${v}'></label>`).join('')};
mkf('g-cur',[['cR','Radius R (m)',250],['cD','Deflection Δ (°)',38.5],['cPI','PI chainage (m)',1250.5],['cI','Stake interval (m)',20]]);
mkf('g-x',[['x1E','P1 E (m)',1000],['x1N','P1 N (m)',1000],['x1a','Azimuth from P1 (°)',45],['x2E','P2 E (m)',1200],['x2N','P2 N (m)',1000],['x2a','Azimuth from P2 (°)',315]]);
mkf('g-sl',[['sp','Slope (%)',5],['sdg','Slope (°)',2.8624]]);
let rr=[[1100,1200,26.5651,223.607],[1250,1100,68.1986,269.258],[900,1150,326.3099,180.278]];
function drawRes(){buildTable('rtab',['Pt','E','N','HCR °','HD m','vE','vN'],rr,()=>{});const tb=$('rtab').tBodies[0];rr.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=`<td>${i+1}</td>`+r.map(v=>`<td>${tIn(v)}</td>`).join('')+'<td></td><td></td>';tr.querySelectorAll('input').forEach((inp,j)=>inp.oninput=()=>{rr[i][j]=parseFloat(inp.value);res()})});res()}
function res(){const n=rr.length,tb=$('rtab').tBodies[0];
const a=rr.map(r=>[r[3]*Math.sin(r[2]*R),r[3]*Math.cos(r[2]*R)]),mean=(arr,j)=>arr.reduce((s,p)=>s+p[j],0)/n;
const aE=mean(a,0),aN=mean(a,1),kE=mean(rr,0),kN=mean(rr,1);let re=0,im=0,dn=0;
a.forEach((p,i)=>{const x=p[0]-aE,y=p[1]-aN,u=rr[i][0]-kE,v=rr[i][1]-kN;re+=x*u+y*v;im+=x*v-y*u;dn+=x*x+y*y});
const mr=re/dn,mi=im/dn,TE=kE-(mr*aE-mi*aN),TN=kN-(mr*aN+mi*aE);let ss=0;
a.forEach((p,i)=>{const vE=rr[i][0]-(TE+mr*p[0]-mi*p[1]),vN=rr[i][1]-(TN+mr*p[1]+mi*p[0]);ss+=vE*vE+vN*vN;const c=tb.rows[i].cells;c[5].textContent=f(vE);c[6].textContent=f(vN)});
const th=Math.atan2(mi,mr)/R;
$('o-res').innerHTML=line('Station E',f(TE)+' m')+line('Station N',f(TN)+' m')+line('Distance scale factor',f(Math.hypot(mr,mi),6))+line('Azimuth of HCR 0°',dms(norm(-th)))+line('RMS residual',n>2?f(Math.sqrt(ss/(2*n-4)),4)+' m':'needs 3 or more points')}
$('radd').onclick=()=>{rr.push([0,0,0,0]);drawRes()};$('rdel').onclick=()=>{if(rr.length>2){rr.pop();drawRes()}};
function curve(){const r=num('cR'),D=num('cD')*R,pi=num('cPI'),iv=num('cI');
if(!(r>0&&D>0)){$('o-cur').innerHTML=line('Result','Enter a positive radius and deflection','warn');$('ctab').innerHTML='';return}
const T=r*Math.tan(D/2),L=r*D,PC=pi-T,PT=PC+L;
$('o-cur').innerHTML=line('Tangent length T',f(T)+' m')+line('Arc length L',f(L)+' m')+line('Long chord',f(2*r*Math.sin(D/2))+' m')+line('External distance',f(r*(1/Math.cos(D/2)-1))+' m')+line('Middle ordinate',f(r*(1-Math.cos(D/2)))+' m')+line('PC chainage',f(PC)+' m')+line('PT chainage',f(PT)+' m');
const ch=[PC];if(iv>0)for(let c=Math.ceil(PC/iv)*iv;c<PT-1e-6&&ch.length<300;c+=iv)if(c>PC+1e-6)ch.push(c);ch.push(PT);
$('ctab').innerHTML='<thead><tr><th>Chainage</th><th>Arc from PC</th><th>Deflection</th><th>Chord from PC</th></tr></thead><tbody>'+ch.map(c=>{const l=c-PC,a=l/(2*r);return `<tr><td>${f(c,2)}</td><td>${f(l,3)}</td><td>${dms(a/R)}</td><td>${f(2*r*Math.sin(a),3)}</td></tr>`}).join('')+'</tbody>'}
function misc(){
const P=$('pg').value.split(/\n+/).map(l=>l.match(/-?\d+(\.\d+)?/g)).filter(m=>m&&m.length>1).map(m=>[+m[0],+m[1]]);
if(P.length>2){let s=0,per=0,cx=0,cy=0;P.forEach((p,i)=>{const q=P[(i+1)%P.length],c=p[0]*q[1]-q[0]*p[1];s+=c;cx+=(p[0]+q[0])*c;cy+=(p[1]+q[1])*c;per+=Math.hypot(q[0]-p[0],q[1]-p[1])});const A2=s/2,ar=Math.abs(A2);
$('o-pg').innerHTML=line('Area',f(ar,3)+' m²')+line('Hectares',f(ar/1e4,5))+line('Acres',f(ar/4046.8564224,4))+line('Perimeter',f(per)+' m')+line('Centroid E / N',A2?f(cx/(6*A2))+' / '+f(cy/(6*A2)):'–')}else $('o-pg').innerHTML=line('Result','Enter at least 3 points','warn');
const a1=num('x1a')*R,a2=num('x2a')*R,dE=num('x2E')-num('x1E'),dN=num('x2N')-num('x1N'),s1=Math.sin(a1),c1=Math.cos(a1),s2=Math.sin(a2),c2=Math.cos(a2),det=s2*c1-s1*c2;
if(Math.abs(det)<1e-9)$('o-x').innerHTML=line('Result','Lines are parallel','warn');else{const t1=(s2*dN-c2*dE)/det,t2=(s1*dN-c1*dE)/det;$('o-x').innerHTML=line('Intersection E',f(num('x1E')+t1*s1)+' m')+line('Intersection N',f(num('x1N')+t1*c1)+' m')+line('Distance from P1',f(t1)+' m',t1<0?'warn':'')+line('Distance from P2',f(t2)+' m',t2<0?'warn':'')}
const m=num('lv')*parseFloat($('lu').value),U=[['Metres',1],['Kilometres',1000],['International feet',.3048],['US survey feet',.3048006096],['Chains (66 ft)',20.1168],['Links',.201168]];
$('o-len').innerHTML=U.map(([n,k])=>line(n,f(m/k,4))).join('')}
function slope(e){let p=num('sp');if(e&&e.target.id==='sdg'){p=Math.tan(num('sdg')*R)*100;$('sp').value=+p.toFixed(5)}else $('sdg').value=+(Math.atan(p/100)/R).toFixed(5);
const d=Math.atan(p/100)/R;$('o-sl').innerHTML=line('Percent',f(p,3)+' %')+line('Angle',dms(d))+line('Run per 1 rise',p?f(100/p,2)+' : 1':'level')+line('Horizontal per 100 m slope',f(100*Math.cos(d*R),3)+' m')}
['cR','cD','cPI','cI'].forEach(i=>$(i).addEventListener('input',curve));
['pg','x1E','x1N','x1a','x2E','x2N','x2a','lv','lu'].forEach(i=>$(i).addEventListener('input',misc));
['sp','sdg'].forEach(i=>$(i).addEventListener('input',slope));

/* Transform, vertical, earthwork, booking, jobs */
const EN={wgs84:'WGS84',grs80:'GRS80',intl:'International 1924',airy:'Airy 1830',bessel:'Bessel 1841',clarke:'Clarke 1866'},EL={wgs84:[6378137,1/298.257223563],grs80:[6378137,1/298.257222101],intl:[6378388,1/297],airy:[6377563.396,1/299.3249646],bessel:[6377397.155,1/299.1528128],clarke:[6378206.4,1/294.9786982]};
['xs','xt'].forEach(id=>$(id).innerHTML=Object.entries(EN).map(([k,n])=>`<option value='${k}'>${n}</option>`).join(''));
mkf('g-xf',[['xla','Latitude (°)',48.8566],['xlo','Longitude (°)',2.3522],['xh','Height (m)',35],['xdx','dX (m)',-87],['xdy','dY (m)',-98],['xdz','dZ (m)',-121],['xrx','rX (″)',0],['xry','rY (″)',0],['xrz','rZ (″)',0],['xsc','Scale (ppm)',0]]);
mkf('g-gh',[['gh','Ellipsoidal h (m)',152.34],['gN','Geoid N (m)',21.8],['gH','Orthometric H (m)',130.54]]);
mkf('g-h2',[['hE','E (m)',1000],['hN','N (m)',2000],['htE','Shift E (m)',100],['htN','Shift N (m)',-50],['hth','Rotation (°)',0.5],['hsc','Scale (ppm)',20]]);
mkf('g-vc',[['vg1','Grade in (%)',2.5],['vg2','Grade out (%)',-1.5],['vL','Curve length L (m)',120],['vPI','PVI chainage (m)',1500],['vRL','PVI RL (m)',58.4],['vI','Stake interval (m)',20]]);
$('xs').value='intl';$('xt').value='wgs84';$('xp').value='ed';
const geo2xyz=(la,lo,h,[a,fl])=>{const e=fl*(2-fl),p=la*R,l=lo*R,N=a/Math.sqrt(1-e*Math.sin(p)**2);return[(N+h)*Math.cos(p)*Math.cos(l),(N+h)*Math.cos(p)*Math.sin(l),(N*(1-e)+h)*Math.sin(p)]};
const xyz2geo=([x,y,z],[a,fl])=>{const e=fl*(2-fl),r=Math.hypot(x,y);let p=Math.atan2(z,r*(1-e)),N,h;for(let i=0;i<10;i++){N=a/Math.sqrt(1-e*Math.sin(p)**2);h=r/Math.cos(p)-N;p=Math.atan2(z,r*(1-e*N/(N+h)))}return{lat:p/R,lon:Math.atan2(y,x)/R,h}};
function xf(){const s=EL[$('xs').value],t=EL[$('xt').value],[X,Y,Z]=geo2xyz(num('xla'),num('xlo'),num('xh'),s),k=1+num('xsc')*1e-6,as=R/3600,rx=num('xrx')*as,ry=num('xry')*as,rz=num('xrz')*as;
const g=xyz2geo([num('xdx')+k*X-rz*Y+ry*Z,num('xdy')+rz*X+k*Y-rx*Z,num('xdz')-ry*X+rx*Y+k*Z],t);
$('o-xf').innerHTML=line('Latitude',f(g.lat,8)+'°')+line('Longitude',f(g.lon,8)+'°')+line('Lat (DMS)',dms(g.lat))+line('Lon (DMS)',dms(g.lon))+line('Height',f(g.h)+' m');
const N=num('gN');$('o-gh').innerHTML=line('H = h − N',f(num('gh')-N)+' m')+line('h = H + N',f(num('gH')+N)+' m');
const th=num('hth')*R,m=1+num('hsc')*1e-6,e=num('hE'),n=num('hN');$('o-h2').innerHTML=line('E′',f(num('htE')+m*(e*Math.cos(th)-n*Math.sin(th))))+line('N′',f(num('htN')+m*(e*Math.sin(th)+n*Math.cos(th))))}
$('xp').onchange=()=>{const P={ed:['intl','wgs84',-87,-98,-121,0,0,0,0],os:['airy','wgs84',446.448,-125.157,542.06,0.1502,0.247,0.8421,-20.4894],prs:['clarke','wgs84',-127.62195,-67.24478,-47.04305,3.06762,-4.90291,-1.5779,-1.06002],lz:['clarke','wgs84',-133,-77,-51,0,0,0,0],lzm:['clarke','wgs84',-133,-79,-72,0,0,0,0]}[$('xp').value];if(P){$('xs').value=P[0];$('xt').value=P[1];['xdx','xdy','xdz','xrx','xry','xrz','xsc'].forEach((id,i)=>$(id).value=P[i+2])}xf()};
function vcurve(){const g1=num('vg1')/100,g2=num('vg2')/100,L=num('vL'),pi=num('vPI'),z0=num('vRL'),iv=num('vI');
if(!(L>0)){$('o-vc').innerHTML=line('Result','Enter a positive curve length','warn');$('vtab').innerHTML='';return}
const b=pi-L/2,e=pi+L/2,zb=z0-g1*L/2,A=(g2-g1)*100,el=x=>zb+g1*x+(g2-g1)/(2*L)*x*x,xt=g2!==g1?-g1*L/(g2-g1):-1;
let o=line('Algebraic difference A',f(A,3)+' %')+line('K (L/A)',A?f(L/Math.abs(A),2)+' m per %':'–')+line('BVC',f(b,2)+' / RL '+f(zb))+line('EVC',f(e,2)+' / RL '+f(el(L)));
if(xt>0&&xt<L)o+=line(g2>g1?'Low point':'High point',f(b+xt,2)+' / RL '+f(el(xt)));
$('o-vc').innerHTML=o;
const ch=[b];if(iv>0)for(let c=Math.ceil(b/iv)*iv;c<e-1e-6&&ch.length<300;c+=iv)if(c>b+1e-6)ch.push(c);ch.push(e);
$('vtab').innerHTML='<thead><tr><th>Chainage</th><th>x from BVC</th><th>RL</th><th>Grade %</th></tr></thead><tbody>'+ch.map(c=>{const x=c-b;return `<tr><td>${f(c,2)}</td><td>${f(x,2)}</td><td>${f(el(x))}</td><td>${f((g1+(g2-g1)*x/L)*100,3)}</td></tr>`}).join('')+'</tbody>'}
let xs=[[0,0,12.5],[20,3.2,8.1],[40,9.8,2.4],[60,14.6,0],[80,11.2,0]];
function drawEw(){buildTable('ewtab',['Chainage','Cut area m²','Fill area m²','Cut m³','Fill m³','Net m³ (cum.)'],xs,()=>{});const tb=$('ewtab').tBodies[0];xs.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=r.map(v=>`<td>${tIn(v)}</td>`).join('')+'<td></td><td></td><td></td>';tr.querySelectorAll('input').forEach((inp,j)=>inp.oninput=()=>{xs[i][j]=parseFloat(inp.value);ew()})});ew()}
function ew(){const tb=$('ewtab').tBodies[0];let C=0,Fv=0;xs.forEach((r,i)=>{const c=tb.rows[i].cells;if(i){const p=xs[i-1],d=r[0]-p[0],cv=d*(p[1]+r[1])/2,fv=d*(p[2]+r[2])/2;C+=cv;Fv+=fv;c[3].textContent=f(cv,1);c[4].textContent=f(fv,1)}else{c[3].textContent=c[4].textContent='–'}c[5].textContent=f(C-Fv,1)});
$('o-ew').innerHTML=line('Total cut',f(C,1)+' m³')+line('Total fill',f(Fv,1)+' m³')+line('Net (cut − fill)',f(C-Fv,1)+' m³',C>=Fv?'ok':'warn')+line('Length',f(xs[xs.length-1][0]-xs[0][0],1)+' m')}
$('ewadd').onclick=()=>{const l=xs[xs.length-1];xs.push([l[0]+20,0,0]);drawEw()};$('ewdel').onclick=()=>{if(xs.length>2){xs.pop();drawEw()}};
let bk=[['A','0','180°00′10″','88°10′00″','271°50′10″',120.512,1.5],['B','45°10′20″','225°10′40″','90°20′10″','269°39′40″',85.33,1.5],['C','132°44′50″','312°45′00″','85°00′30″','274°59′40″',200.14,1.5]];
const pas=s=>{s=String(s).trim();const m=s.match(/\d+(\.\d+)?/g);if(!m)return NaN;const v=+m[0]+(+m[1]||0)/60+(+m[2]||0)/3600;return s.startsWith('-')?-v:v},D=v=>isFinite(v)?dms(v):'–';
const ti=(v,t)=>`<input type='${t}' step='any' value='${v}' aria-label='value'>`;
function drawBk(){buildTable('bktab',['ID','HCR L','HCR R','Zen L','Zen R','SD m','Prism m','Dir (reduced)','Mean zenith','HD m','ΔH m'],bk,()=>{});const tb=$('bktab').tBodies[0],T=['text','text','text','text','text','number','number'];bk.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=r.map((v,j)=>`<td>${ti(v,T[j])}</td>`).join('')+'<td></td><td></td><td></td><td></td>';tr.querySelectorAll('input').forEach((inp,j)=>inp.oninput=()=>{bk[i][j]=inp.value;bkc()})});bkc()}
function bkc(){const tb=$('bktab').tBodies[0],hi=num('hi');let ref=null;bk.forEach((r,i)=>{const L=pas(r[1]),Rr=pas(r[2]),d=norm(Rr-L)-180,mean=norm(L+d/2);if(ref===null)ref=mean;const mz=(pas(r[3])-pas(r[4])+360)/2,sd=parseFloat(r[5]),hd=sd*Math.sin(mz*R),dh=sd*Math.cos(mz*R)+hi-parseFloat(r[6])+.87*hd*hd/12742000,c=tb.rows[i].cells;c[7].textContent=D(norm(mean-ref));c[8].textContent=D(mz);c[9].textContent=f(hd);c[10].textContent=f(dh)});
$('o-bk').innerHTML=line('Points',bk.length)+line('Instrument height used',f(hi)+' m')}
$('bkadd').onclick=()=>{bk.push(['','','','','',0,0]);drawBk()};$('bkdel').onclick=()=>{if(bk.length>1){bk.pop();drawBk()}};
$('bkx').onclick=()=>{$('bkcsv').value=['ID,HCR_L,HCR_R,ZA_L,ZA_R,SD,HT,MeanDir,MeanZ,HD,dH'].concat([...$('bktab').tBodies[0].rows].map((tr,i)=>bk[i].concat([...tr.cells].slice(7).map(c=>c.textContent)).join(','))).join('\n')};
$('bki').onclick=()=>{const L=$('bkcsv').value.split(/\r?\n/).map(l=>l.split(',').map(s=>s.trim())).filter(a=>a.length>=7&&!/^id$/i.test(a[0]));if(L.length){bk=L.map(a=>a.slice(0,7));drawBk()}};
const all=()=>{coord();ang();inverse();drawTrav();drawLev();ts();drawRes();curve();misc();slope();xf();vcurve();drawEw();drawBk();listJobs();qt();drawBoq();drawSch();drawLog();tools();drawPh();drawLt()};
const skip=new Set(['jn','jl','jt','bkcsv','jbackupdata']),jobCache={},jobs=()=>jobCache,msg=t=>$('jm').textContent=t;
const getState=()=>{const F={};document.querySelectorAll('input[id],select[id],textarea[id]').forEach(e=>{if(!skip.has(e.id))F[e.id]=e.value});return{F,legs,setups,rr,bk,xs,boq,tasks,slog,punch,photos,lt}};
const setState=s=>{for(const id in s.F){const e=$(id);if(e)e.value=s.F[id]}legs=s.legs||legs;setups=s.setups||setups;rr=s.rr||rr;bk=s.bk||bk;xs=s.xs||xs;boq=s.boq||boq;tasks=s.tasks||tasks;slog=s.slog||slog;punch=s.punch||punch;photos=s.photos||photos;lt=s.lt||lt;all()};
async function listJobs(){const records=await SiteworkStorage.listJobs();Object.keys(jobCache).forEach(k=>delete jobCache[k]);records.forEach(r=>{jobCache[r.name]=true});const n=Object.keys(jobCache);$('jl').replaceChildren(...(n.length?n:['']).map(x=>{const o=document.createElement('option');o.textContent=x||'No saved jobs';o.value=x;return o}))}
$('jsave').onclick=async()=>{const n=$('jn').value.trim();if(!n){msg('Enter a job name first.');return}try{await SiteworkStorage.saveJob(n,getState());await listJobs();$('jl').value=n;msg('Saved “'+n+'”.')}catch(e){msg('Saving failed. Export a backup and check available device storage.')}};
$('jload').onclick=async()=>{const n=$('jl').value;try{const state=await SiteworkStorage.loadJob(n);if(state){setState(state);$('jn').value=n;msg('Loaded “'+n+'”.')}else msg('Choose a saved job.')}catch(e){msg('Could not load that job.')}};
$('jdel').onclick=async()=>{const n=$('jl').value;if(n){try{await SiteworkStorage.deleteJob(n);await listJobs();msg('Deleted “'+n+'”.')}catch(e){msg('Could not delete that job.')}}};
$('jshow').onclick=()=>{$('jt').value=JSON.stringify(getState())};
$('jfrom').onclick=()=>{try{setState(JSON.parse($('jt').value));msg('Loaded from text.')}catch(e){msg('Could not read that job text.')}};
$('jbackup').onclick=async()=>{try{$('jbackupdata').value=JSON.stringify(await SiteworkStorage.exportBackup());msg('Full backup created. Copy or save the backup text somewhere safe.')}catch(e){msg('Could not create the backup.')}};
$('jrestore').onclick=async()=>{if(!confirm('Restoring this backup replaces all current Sitework jobs and settings on this device. Continue?'))return;try{const count=await SiteworkStorage.restoreBackup(JSON.parse($('jbackupdata').value));await listJobs();msg('Restored '+count+' jobs and settings from backup.');}catch(e){msg(e.message||'Could not restore this backup.')}};
['xs','xt','xla','xlo','xh','xdx','xdy','xdz','xrx','xry','xrz','xsc','gh','gN','gH','hE','hN','htE','htN','hth','hsc'].forEach(i=>$(i).addEventListener('input',xf));
['vg1','vg2','vL','vPI','vRL','vI'].forEach(i=>$(i).addEventListener('input',vcurve));
$('hi').addEventListener('input',bkc);

/* Pro features */
const PUB={kty:'EC',crv:'P-256',x:'OutiwqbOJOPsWmBWwdF-EvTnmBC7zvpmP3ZWOVe8-U0',y:'fex6VA_2gADEl0SEHML8VRvPZyj5v48NghSc_UgxH5Q'};
let pro=false;skip.add('lk');skip.add('dxf');
const b64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
async function verifyKey(k){try{const [p,s]=k.split('.');const key=await crypto.subtle.importKey('jwk',PUB,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,b64u(s),new TextEncoder().encode(p)))return null;const d=JSON.parse(new TextDecoder().decode(b64u(p)));if(d.exp&&Date.now()>Date.parse(d.exp))d.expired=true;return d}catch(e){return null}}
const gate=()=>{document.querySelectorAll('.lockmsg').forEach(e=>e.style.display=pro?'none':'block');if(pro)rbuild();else $('rpt').innerHTML=''};
async function activate(k,quiet){k=k.replace(/\s+/g,'');if(!(window.crypto&&crypto.subtle)){if(!quiet)$('lm').textContent='Licence check is not available in this browser.';return}
const d=k?await verifyKey(k):null;pro=!!d&&!d.expired;const pl=d&&d.plan==='team'?'Team':'Pro';$('lm').textContent=pro?pl+' active'+(d.name?' for '+d.name:'')+(d.seats?' (up to '+d.seats+' users)':'')+(d.exp?' until '+d.exp:' (no expiry)'):(d&&d.expired?'This licence expired on '+d.exp+'. Renew it on the Sitework website.':(quiet?'Free version':'That key is not valid.'));
if(pro){try{SiteworkStorage.setItem('fst-lic',k)}catch(e){}}gate()}
$('lact').onclick=()=>activate($('lk').value);
$('ldeact').onclick=()=>{pro=false;try{SiteworkStorage.removeItem('fst-lic')}catch(e){}$('lk').value='';$('lm').textContent='Free version';gate()};
const _js=$('jsave').onclick;$('jsave').onclick=()=>{if(!pro&&Object.keys(jobs()).length>=3&&!($('jn').value.trim() in jobs())){msg('The free version keeps 3 jobs. Pro is $69 a year for unlimited jobs. See the licence section below.');return}_js()};
const getPts=()=>$('pts').value.split(/\r?\n/).map(l=>l.split(',').map(s=>s.trim())).filter(a=>a.length>=3&&isFinite(parseFloat(a[1]))&&isFinite(parseFloat(a[2])));
const addPts=a=>{if(a.length)$('pts').value=($('pts').value.trim()?$('pts').value.trim()+'\n':'')+a.join('\n');pl()};
function pl(){const P=getPts();$('o-pts').innerHTML=line('Points',P.length);if(P.length<2){$('ptab').innerHTML='';return}let tot=0,rows='';
for(let i=1;i<P.length;i++){const dE=P[i][1]-P[i-1][1],dN=P[i][2]-P[i-1][2],d=Math.hypot(dE,dN);tot+=d;rows+=`<tr><td>${esc(P[i-1][0])} to ${esc(P[i][0])}</td><td>${f(d)}</td><td>${dms(norm(Math.atan2(dE,dN)/R))}</td></tr>`}
$('o-pts').innerHTML+=line('Total length',f(tot)+' m');$('ptab').innerHTML='<thead><tr><th>Leg</th><th>Distance m</th><th>Azimuth</th></tr></thead><tbody>'+rows+'</tbody>'}
$('pcol').onclick=()=>{const L=[['T0',num('tE'),num('tN'),'']];[...$('ttab').tBodies[0].rows].forEach((r,i)=>L.push(['T'+(i+1),parseFloat(r.cells[5].textContent),parseFloat(r.cells[6].textContent),'']));
const rs=[...$('o-res').querySelectorAll('b')].map(b=>parseFloat(b.textContent));if(rs.length>1)L.push(['FS',rs[0],rs[1],'']);
const os=[...$('o-obs').querySelectorAll('b')].map(b=>parseFloat(b.textContent));if(os.length>7)L.push(['TGT',os[5],os[6],os[7]]);L.push(['DES',num('dE'),num('dN'),'']);
addPts(L.filter(p=>isFinite(p[1])&&isFinite(p[2])).map(p=>[p[0],(+p[1]).toFixed(3),(+p[2]).toFixed(3),p[3]===''||!isFinite(p[3])?'':(+p[3]).toFixed(3)].join(',')))};
$('pclr').onclick=()=>{$('pts').value='';pl()};$('pts').addEventListener('input',pl);
$('pbat').onclick=()=>{if(!pro)return;const sE=num('sE'),sN=num('sN'),sH=num('sH'),hi=num('hi'),azb=norm(Math.atan2(num('bE')-sE,num('bN')-sN)/R),hb=pa('hb'),ppm=num('ppm'),pc=num('pc');
const out=$('bat').value.split(/\r?\n/).map(l=>l.split(',').map(s=>s.trim())).filter(a=>a.length>=5).map(a=>{const az=norm(azb+pas(a[1])-hb),z=pas(a[2])*R,sd=parseFloat(a[3])*(1+ppm/1e6)+pc/1000,hd=sd*Math.sin(z),dh=sd*Math.cos(z)+hi-parseFloat(a[4])+.87*hd*hd/12742000;return[a[0],sE+hd*Math.sin(az*R),sN+hd*Math.cos(az*R),sH+dh]}).filter(r=>r.slice(1).every(isFinite));
addPts(out.map(r=>[r[0],r[1].toFixed(3),r[2].toFixed(3),r[3].toFixed(3)].join(',')));$('o-bat').innerHTML=line('Points reduced',out.length)};
$('dxo').onclick=()=>{if(!pro)return;let s='0\nSECTION\n2\nENTITIES\n';getPts().forEach(p=>{const z=isFinite(parseFloat(p[3]))?p[3]:'0';s+=`0\nPOINT\n8\nPOINTS\n10\n${p[1]}\n20\n${p[2]}\n30\n${z}\n0\nTEXT\n8\nLABELS\n10\n${+p[1]+0.5}\n20\n${+p[2]+0.5}\n30\n${z}\n40\n1.0\n1\n${p[0]}\n`});$('dxf').value=s+'0\nENDSEC\n0\nEOF\n'};
$('dxi').onclick=()=>{if(!pro)return;const t=$('dxf').value.split(/\r?\n/).map(s=>s.trim()),out=[];let cur=null,n=0;const push=()=>{if(cur&&cur.x!==undefined)out.push(['D'+(++n),cur.x,cur.y,cur.z||0].join(','))};
for(let i=0;i+1<t.length;i+=2){const c=t[i],v=t[i+1];if(c==='0'){push();cur=v==='POINT'?{}:null}else if(cur){if(c==='10')cur.x=v;else if(c==='20')cur.y=v;else if(c==='30')cur.z=v}}push();addPts(out)};
const RS=[['Coordinates (UTM)','o-fwd'],['Traverse','o-trav','ttab'],['Levelling','o-lev','ltab'],['Total station observation','o-obs'],['Face left / right','o-face'],['Setting out','o-so'],['Resection','o-res','rtab'],['Horizontal curve','o-cur','ctab'],['Vertical curve','o-vc','vtab'],['Earthwork','o-ew','ewtab'],['Booking','o-bk','bktab'],['Site photos','o-ph','phgrid'],['Points','o-pts','ptab']];
$('rchk').innerHTML=RS.map(([n],i)=>`<label style='display:flex;gap:6px;align-items:center'><input type='checkbox' id='rk${i}' checked style='width:auto;margin:0'>${n}</label>`).join('');
const snap=id=>{const c=$(id).cloneNode(true);c.removeAttribute('id');c.querySelectorAll('input').forEach(i=>i.replaceWith(i.value));return c.outerHTML};
function rbuild(){if(!pro)return;const r=$('rpt');r.innerHTML='';const t=document.createElement('h2'),m=document.createElement('p');t.textContent=$('rt').value||'Survey report';m.className='note';m.textContent=[$('rs').value,$('rc').value,new Date().toLocaleDateString()].filter(Boolean).join('  |  ');const bh=bget();if(bh.lg||bh.co){const h=document.createElement('div');h.style.cssText='display:flex;align-items:center;gap:14px;margin-bottom:12px';if(bh.lg){const im=document.createElement('img');im.src=bh.lg;im.style.cssText='max-height:56px;max-width:180px';h.appendChild(im)}const cn=document.createElement('div');cn.style.fontWeight='700';cn.textContent=bh.co||'';h.appendChild(cn);r.appendChild(h)}
r.append(t,m);if(bh.ct){const fl=document.createElement('p');fl.className='note';fl.textContent=bh.ct;r.appendChild(fl)}
RS.forEach(([n,o,tb],i)=>{if(!$('rk'+i).checked||!$(o).textContent.trim())return;const s=document.createElement('div');s.innerHTML='<h2></h2>'+snap(o)+(tb&&$(tb).textContent.trim()?"<div class='tw'>"+snap(tb)+'</div>':'');s.firstChild.textContent=n;r.appendChild(s)})}
$('rbuild').onclick=rbuild;
if(location.protocol==='file:'||matchMedia('(display-mode: standalone)').matches)$('rprint').style.display='';$('rprint').onclick=()=>{try{window.print()}catch(e){}};
const _jl=$('jload').onclick,_jf=$('jfrom').onclick;$('jload').onclick=()=>{_jl();pl()};$('jfrom').onclick=()=>{_jf();pl()};
pl();try{const k=SiteworkStorage.getItem('fst-lic');if(k)activate(k,true)}catch(e){}

/* GPS and compass */
let gw=null,gp=null,gtrk=[],gh=null,gavg=null,gres=null,gn=0,graf=0,gsig='';
const gfix=()=>gres||(gp&&{E:gp.u.x,N:gp.u.y,Z:gp.coords.altitude??NaN});
function gstart(){if(!navigator.geolocation){$('o-gps').innerHTML=line('GPS','Not available in this browser','warn');return}if(gw!==null)return;
$('o-gps').innerHTML=line('GPS','Waiting for a fix');
gw=navigator.geolocation.watchPosition(p=>{gp=p;gp.u=toUTM(p.coords.latitude,p.coords.longitude);gtrk.push([gp.u.x,gp.u.y]);if(gtrk.length>300)gtrk.shift();
if(gavg){gavg.push([gp.u.x,gp.u.y,p.coords.altitude??NaN]);if(gavg.length>=10)gfin()}gui()},e=>{gw=null;const emb=window.top!==window.self;$('o-gps').innerHTML=line('GPS',e.code===1?(emb?'Location is blocked because this page is embedded inside another page, so your phone and Chrome settings cannot fix it. Use the installed version served over HTTPS, or type a position below.':'Permission denied. Allow Location for your browser in your phone settings, then reload this page.'):(e.message||'No fix'),'warn')},{enableHighAccuracy:true,maximumAge:0,timeout:20000})}
function gfin(){const a=gavg,n=a.length,m=j=>a.reduce((s,p)=>s+p[j],0)/n,E=m(0),N=m(1),sd=Math.sqrt(a.reduce((s,p)=>s+(p[0]-E)**2+(p[1]-N)**2,0)/Math.max(1,n-1));gres={E,N,Z:m(2),sd,n};gavg=null}
function oriOld(e){let h=null;if(e.webkitCompassHeading!=null)h=e.webkitCompassHeading;else if(e.alpha!=null&&(e.absolute||e.type==='deviceorientationabsolute'))h=norm(360-e.alpha);if(h!==null){gh=h;gui()}}
function gcompassOld(){const on=()=>{addEventListener('deviceorientationabsolute',ori,true);addEventListener('deviceorientation',ori,true)},DO=window.DeviceOrientationEvent;
if(DO&&typeof DO.requestPermission==='function')DO.requestPermission().then(s=>{if(s==='granted')on();else $('gm').textContent='Motion access was not allowed.'}).catch(()=>{$('gm').textContent='Compass is not available here.'});else if(DO)on();else{$('gm').textContent='This device has no compass sensor.';return}setTimeout(()=>{if(gh===null)$('gm').textContent='No compass data yet. Allow Motion access for your browser in your phone settings, hold the phone flat and move it a little. A computer has no compass.'},3000)}
function gopts(){const P=getPts(),sig=JSON.stringify(P.map(p=>p[0]));if(sig===gsig)return;gsig=sig;const v=$('gt').value;$('gt').innerHTML="<option value=''>None</option>"+P.map((p,i)=>`<option value='${i}'>${esc(p[0])}</option>`).join('');$('gt').value=v}
function gui(){if(graf)return;graf=requestAnimationFrame(()=>{graf=0;gdraw()})}
function gdraw(){gopts();const dec=num('gdec')||0,P=getPts().map(p=>({id:p[0],e:+p[1],n:+p[2]})),u=gp?gp.u:null,ti=$('gt').value,T=ti!==''?P[+ti]:null;
const hT=gh===null?null:norm(gh+dec);let o='',conv=0,tgtRel=null;
if(gp){const c=gp.coords;conv=Math.sin(c.latitude*R)*(c.longitude-(u.cm!==undefined?u.cm:(u.z-1)*6-177));
o+=line('Latitude',f(c.latitude,7)+'°')+line('Longitude',f(c.longitude,7)+'°')+line('UTM',u.z+u.h+'  '+f(u.x,2)+' E  '+f(u.y,2)+' N')+(c.accuracy?line('Horizontal accuracy',f(c.accuracy,1)+' m',c.accuracy>10?'warn':'ok'):line('Source','Typed position'))+(c.altitude!=null?line('Altitude',f(c.altitude,1)+' m'):'')}
if(gon)o+=line('Compass source',gsrc?gsrc+' ('+gevn+' readings)':'waiting for data'+(gevn?', only relative events so far':''),gsrc?'ok':'warn');
if(hT!==null)o+=line('Heading (magnetic)',f(gh,1)+'°')+line('Heading (true)',f(hT,1)+'°');
if(u&&T){const dE=T.e-u.x,dN=T.n-u.y,az=norm(Math.atan2(dE,dN)/R);o+=line('To '+T.id,f(Math.hypot(dE,dN),2)+' m')+line('Grid azimuth to target',f(az,1)+'°');if(hT!==null){tgtRel=norm(az-(hT-conv));o+=line(tgtRel>180?'Turn left':'Turn right',f(tgtRel>180?360-tgtRel:tgtRel,0)+'°')}}
if(gavg)o+=line('Averaging',gavg.length+' of 10');if(gres)o+=line('Averaged ('+gres.n+' fixes)',f(gres.E,2)+' E, '+f(gres.N,2)+' N')+line('Spread',f(gres.sd,2)+' m');
if(o)$('o-gps').innerHTML=o;
const pts=P.map(p=>[p.e,p.n]).concat(gtrk);let s='';
if(pts.length){const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),cx=(x0+x1)/2,cy=(y0+y1)/2,k=300/(Math.max(x1-x0,y1-y0,20)*1.25),X=e=>(160+(e-cx)*k).toFixed(1),Y=n=>(160-(n-cy)*k).toFixed(1);
if(gtrk.length>1)s+=`<polyline points='${gtrk.map(p=>X(p[0])+','+Y(p[1])).join(' ')}' style='fill:none;stroke:var(--mute);stroke-width:1.5'/>`;
P.forEach((p,i)=>{const t=String(i)===ti;s+=`<circle cx='${X(p.e)}' cy='${Y(p.n)}' r='${t?7:4}' style='fill:${t?'none':'var(--acc)'};stroke:var(--acc);stroke-width:2'/><text x='${+X(p.e)+7}' y='${+Y(p.n)-5}' style='fill:var(--ink);font-size:10px'>${esc(p.id)}</text>`});
if(u)s+=`<circle cx='${X(u.x)}' cy='${Y(u.y)}' r='${Math.max(3,gp.coords.accuracy*k).toFixed(1)}' style='fill:var(--warn);fill-opacity:.15;stroke:var(--warn)'/><circle cx='${X(u.x)}' cy='${Y(u.y)}' r='4' style='fill:var(--warn)'/>`;
const nice=[1,2,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,50000].filter(v=>v*k<=120).pop()||1;
s+=`<line x1='12' y1='306' x2='${12+nice*k}' y2='306' style='stroke:var(--ink);stroke-width:2'/><text x='12' y='298' style='fill:var(--ink);font-size:11px'>${nice>=1000?nice/1000+' km':nice+' m'}</text>`}
else s+=`<text x='160' y='160' text-anchor='middle' style='fill:var(--mute);font-size:12px'>No points yet</text>`;
s+=`<path d='M300 40L294 58L300 53L306 58Z' style='fill:var(--ink)'/><text x='300' y='32' text-anchor='middle' style='fill:var(--ink);font-size:11px'>N</text>`;$('gmap').innerHTML=s;
let d=`<circle cx='100' cy='100' r='90' style='fill:none;stroke:var(--line);stroke-width:2'/>`;
if(hT!==null)d+=`<g transform='rotate(${(-hT).toFixed(1)} 100 100)'>`+[['N',0],['E',90],['S',180],['W',270]].map(([t,a])=>`<text x='100' y='30' text-anchor='middle' transform='rotate(${a} 100 100)' style='fill:${t==='N'?'var(--warn)':'var(--ink)'};font-size:16px;font-weight:600'>${t}</text>`).join('')+'</g>';
else d+=`<text x='100' y='104' text-anchor='middle' style='fill:var(--mute);font-size:13px'>Compass off</text>`;
d+=`<path d='M100 38L92 60L108 60Z' style='fill:var(--acc)'/>`;if(tgtRel!==null)d+=`<line x1='100' y1='100' x2='100' y2='48' transform='rotate(${tgtRel.toFixed(1)} 100 100)' style='stroke:var(--warn);stroke-width:3'/>`;$('gdial').innerHTML=d}
$('gstart').onclick=gstart;$('gstop').onclick=()=>{if(gw!==null){navigator.geolocation.clearWatch(gw);gw=null}$('o-gps').innerHTML=line('GPS','Stopped')};$('gcomp').onclick=gcompass;
$('gavgb').onclick=()=>{if(!gp){$('gm').textContent='Start GPS and wait for a fix first.';return}gres=null;gavg=[];$('gm').textContent='';gui()};
$('gadd').onclick=()=>{const q=gfix();if(!q){$('gm').textContent='No position yet.';return}addPts(['G'+(++gn),q.E.toFixed(3),q.N.toFixed(3),isFinite(q.Z)?q.Z.toFixed(3):''].join(','));gres=null;$('gm').textContent='Added to the points list.';gopts();gui()};
$('gsta').onclick=()=>{const q=gfix();if(!q){$('gm').textContent='No position yet.';return}$('sE').value=q.E.toFixed(3);$('sN').value=q.N.toFixed(3);if(isFinite(q.Z))$('sH').value=q.Z.toFixed(3);ts();$('gm').textContent='Station set on the Total station tab. Check the height, as device altitude is rough.'};
$('mset').onclick=()=>{const la=parseFloat($('mlat').value),lo=parseFloat($('mlon').value),al=parseFloat($('malt').value),hd=parseFloat($('mhd').value);
if(!(Math.abs(la)<=90&&Math.abs(lo)<=180)){$('gm').textContent='Enter a latitude and longitude in decimal degrees.';return}
gp={coords:{latitude:la,longitude:lo,accuracy:0,altitude:isFinite(al)?al:null},u:toUTM(la,lo)};gtrk=[[gp.u.x,gp.u.y]];if(isFinite(hd))gh=norm(hd);$('gm').textContent='Using the typed position.';gui()};
let gsen=null,gevn=0,gsrc='',gon=false;
const qh=q=>{const [x,y,z,w]=q,r=1-2*(x*x+y*y);let e,n;if(Math.abs(r)>0.7){e=2*(x*y-z*w);n=1-2*(x*x+z*z)}else{e=-2*(x*z+y*w);n=-2*(y*z-x*w)}return norm(Math.atan2(e,n)/R)};
const hdg=(a,b,g)=>{if(Math.abs(b)<=45)return norm(360-a);const x=b*R,y=g*R,z=a*R;return norm(Math.atan2(-Math.cos(z)*Math.sin(y)-Math.sin(z)*Math.sin(x)*Math.cos(y),-Math.sin(z)*Math.sin(y)+Math.cos(z)*Math.sin(x)*Math.cos(y))/R)};
function ori(e){gevn++;if(gsrc==='sensor')return;let h=null;if(e.webkitCompassHeading!=null){h=e.webkitCompassHeading;gsrc='ios'}else if(e.alpha!=null&&(e.absolute||e.type==='deviceorientationabsolute')){h=e.beta==null?norm(360-e.alpha):hdg(e.alpha,e.beta,e.gamma||0);gsrc='event'}if(h!==null)gh=h;gui()}
async function gsensor(){try{if(!window.AbsoluteOrientationSensor)return false;if(gsen)return true;const s=new AbsoluteOrientationSensor({frequency:20,referenceFrame:'screen'});
s.addEventListener('reading',()=>{if(!s.quaternion)return;gh=qh(s.quaternion);gevn++;gsrc='sensor';gui()});
s.addEventListener('error',e=>{if(gsrc==='sensor')gsrc='';gsen=null;$('gm').textContent='Compass sensor error ('+(e.error&&e.error.name||'unknown')+'). In Chrome, open Site settings and make sure Motion sensors is Allowed.';gui()});s.start();gsen=s;return true}catch(e){return false}}
async function gcompass(){gon=true;gevn=0;if(gsrc!=='sensor')gsrc='';const on=()=>{addEventListener('deviceorientationabsolute',ori,true);addEventListener('deviceorientation',ori,true)},DO=window.DeviceOrientationEvent;
if(DO&&typeof DO.requestPermission==='function'){try{if(await DO.requestPermission()!=='granted'){$('gm').textContent='Motion access was not allowed.';return}}catch(e){$('gm').textContent='Compass is not available here.';return}on()}
else{await gsensor();if(DO)on();else if(!gsen){$('gm').textContent='This device has no compass sensor.';return}}
gui();setTimeout(()=>{if(gh===null)$('gm').textContent='No compass data yet. In Chrome, open Site settings and allow Motion sensors, then reload. Move the phone in a figure of eight to calibrate it.'},3000)}
$('gboth').onclick=()=>{gcompass();gstart()};
(()=>{const pp=document.permissionsPolicy||document.featurePolicy,m=[];try{if(pp&&pp.allowsFeature){if(!pp.allowsFeature('geolocation'))m.push('location is not allowed on this page');if(!['accelerometer','gyroscope','magnetometer'].every(x=>pp.allowsFeature(x)))m.push('motion sensors are not allowed on this page')}}catch(e){}
if(window.isSecureContext===false)m.push('this is not a secure (HTTPS) address');
if(!m.length&&window.top!==window.self)m.push('this page is embedded inside another page, which often blocks location and compass');
if(m.length)$('gdiag').textContent='Blocked here: '+m.join('; ')+'. Use the installed version served over HTTPS (the PWA package) on your phone, where the browser can ask for permission.'})();
try{navigator.permissions&&navigator.permissions.query({name:'geolocation'}).then(p=>{const show=()=>{$('gperm').textContent='Location permission: '+(p.state==='prompt'?'not asked yet':p.state)+(p.state==='denied'?'. Allow it in your browser or phone settings, then reload.':'.')};show();p.onchange=show}).catch(()=>{})}catch(e){}
$('gt').addEventListener('change',gui);$('gdec').addEventListener('input',gui);setInterval(gopts,1500);gdraw();

/* CSV export */
skip.add('xcsv');
const cc=v=>{v=String(v==null?'':v).replace(/\s+/g,' ').trim();return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v},crow=a=>a.map(cc).join(',');
const tcsv=id=>{const t=$(id);if(!t||!t.rows.length)return[];return[...t.rows].map(r=>crow([...r.cells].map(c=>{const i=c.querySelector('input');return i?i.value:c.textContent})))};
const pcsv=()=>{const rows=['ID,E,N,Z'];$('pts').value.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).forEach(l=>{const a=l.split(',').map(s=>s.trim());if(a[0].toLowerCase()!=='id')rows.push(crow(a.slice(0,4)))});return rows};
function rsum(){const S=[['Coordinates (UTM)','o-fwd'],['Coordinates (geographic)','o-inv'],['Angle converter','o-ang'],['Ellipsoidal inverse','o-vin'],['Plane inverse','o-pl'],['Plane forward','o-pf'],['Traverse','o-trav'],['Levelling','o-lev'],['Total station observation','o-obs'],['Face left / right','o-face'],['Setting out','o-so'],['Resection','o-res'],['Horizontal curve','o-cur'],['Intersection','o-x'],['Polygon area','o-pg'],['Datum transformation','o-xf'],['Geoid height','o-gh'],['2D Helmert','o-h2'],['Vertical curve','o-vc'],['Earthwork','o-ew'],['Booking','o-bk'],['Batch reduction','o-bat'],['Concrete','o-cn'],['Rebar','o-rb'],['Blockwork','o-bw'],['Paint and tiles','o-pt'],['Excavation','o-ex'],['Estimate','o-boq'],['Schedule','o-sch'],['Punch list','o-pun'],['Stairs','o-st'],['Roof','o-rf'],['Pipe flow','o-pp'],['GPS','o-gps']],rows=[crow(['Section','Item','Value'])];
S.forEach(([n,o])=>{if(o==='o-gps'&&!gp)return;[...$(o).children].forEach(d=>{const s=d.querySelector('span'),b=d.querySelector('b');if(s&&b)rows.push(crow([n,s.textContent,b.textContent]))})});return rows}
$('xmk').onclick=()=>{const w=$('xw').value,out=[],blk=(t,rows)=>{if(out.length)out.push('');if(w==='all')out.push(crow(['# '+t]));out.push(...rows)};
if(w==='pts'||w==='all')blk('Points',pcsv());if(w==='res'||w==='all')blk('Results summary',rsum());
if(w==='all')[['Traverse','ttab'],['Levelling','ltab'],['Resection','rtab'],['Curve setting-out','ctab'],['Vertical curve','vtab'],['Earthwork','ewtab'],['Booking','bktab'],['Point legs','ptab'],['Estimate','boqtab'],['Schedule','schtab'],['Site log','logtab'],['Punch list','pltab']].forEach(([n,id])=>{const r=tcsv(id);if(r.length)blk(n,r)});
$('xcsv').value=out.join('\n');$('xm').textContent=out.length+' lines created. Press Save CSV file, or copy the text below.'};
$('xsv').onclick=async()=>{if(!$('xcsv').value)$('xmk').onclick();let n=$('xfn').value.trim()||'survey-export.csv';if(!/\.csv$/i.test(n))n+='.csv';const data='\uFEFF'+$('xcsv').value;let dl=null;
try{if(window.claude&&claude.use)dl=await claude.use('downloads')}catch(e){}
if(dl){try{await dl.save({filename:n,data});$('xm').textContent='Saved '+n+'.'}catch(e){$('xm').textContent=e&&e.code==='declined'?'Save cancelled.':e&&e.code==='host_unavailable'?'This app cannot save files here. Copy the CSV text instead.':'Could not save the file. Copy the CSV text instead.'}return}
try{const u=URL.createObjectURL(new Blob([data],{type:'text/csv'})),a=document.createElement('a');a.href=u;a.download=n;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);$('xm').textContent='Saving '+n+'. If nothing downloads, copy the CSV text instead.'}catch(e){$('xm').textContent='Could not save the file. Copy the CSV text instead.'}};

/* Construction tools */
const grp=(g,a,fn)=>{mkf(g,a);a.forEach(([id])=>$(id).addEventListener('input',fn))};
grp('g-cn',[['qcl','Length (m)',10],['qcw','Width (m)',4],['qcd','Depth (m)',0.15],['qcn','Number of slabs or footings',1],['qdd','Column diameter (m)',0.4],['qdh','Column height (m)',3],['qdn','Number of columns',6],['qcwst','Wastage (%)',5],['qctr','Truck size (m³)',6],['qccem','Cement per m³ (kg)',350]],qt);
grp('g-rb',[['qrd','Main bar diameter (mm)',16],['qrl','Bar length (m)',6],['qrn','Number of bars',20],['qsb','Beam width (mm)',300],['qsh','Beam depth (mm)',500],['qsc','Cover (mm)',40],['qsd','Stirrup diameter (mm)',8],['qss','Stirrup spacing (mm)',150],['qsl','Beam length (m)',5]],qt);
grp('g-bw',[['qwl','Wall length (m)',12],['qwh','Wall height (m)',2.7],['qwo','Openings (m²)',4],['qbl','Brick length (mm)',215],['qbh','Brick height (mm)',65],['qbw','Brick width (mm)',102.5],['qbj','Mortar joint (mm)',10],['qbwst','Wastage (%)',5]],qt);
grp('g-pt',[['qta','Area (m²)',40],['qtc','Coverage per unit (m²)',10],['qto','Coats or layers',2],['qtw','Wastage (%)',10]],qt);
grp('g-ex',[['qel','Trench length (m)',30],['qew','Width (m)',0.9],['qed','Depth (m)',1.2],['qes','Swell (%)',25],['qet','Truck capacity (m³)',8]],qt);
grp('g-bq',[['ec','Contingency (%)',5],['eo','Overheads (%)',10],['ep','Profit (%)',8],['etx','Tax (%)',0]],bq);
grp('g-st',[['wsr','Floor to floor rise (mm)',2800],['wst','Target riser (mm)',175],['wsg','Going rule: 2R + G (mm)',620]],tools);
grp('g-rf',[['wps','Building span (m)',8],['wpp','Roof pitch (°)',30],['wpo','Eaves overhang (m)',0.4]],tools);
grp('g-pp',[['wpd','Pipe diameter (mm)',300],['wpl','Gradient (%)',1],['wpn','Manning n',0.013]],tools);
$('ecur').addEventListener('input',bq);
function qt(){const v=num,ce=Math.ceil;
const vr=v('qcl')*v('qcw')*v('qcd')*v('qcn'),vc=Math.PI*(v('qdd')/2)**2*v('qdh')*v('qdn'),vt=vr+vc,vo=vt*(1+v('qcwst')/100),cem=vo*v('qccem');
$('o-cn').innerHTML=line('Rectangular elements',f(vr,2)+' m³')+line('Round columns',f(vc,2)+' m³')+line('Total volume',f(vt,2)+' m³')+line('Order volume with wastage',f(vo,2)+' m³')+line('Ready-mix trucks',isFinite(vo)&&v('qctr')>0?ce(vo/v('qctr'))+' of '+f(v('qctr'),1)+' m³':'–')+line('Cement',f(cem,0)+' kg ('+(isFinite(cem)?ce(cem/50):'–')+' bags of 50 kg)');
const wm=d=>d*d/162.2,w1=wm(v('qrd'))*v('qrl')*v('qrn'),b=v('qsb'),h=v('qsh'),c=v('qsc'),d2=v('qsd'),cut=(2*((b-2*c)+(h-2*c))+2*Math.max(10*d2,75))/1000,ns=Math.floor(v('qsl')*1000/v('qss'))+1,w2=wm(d2)*cut*ns;
$('o-rb').innerHTML=line('Bar weight per metre',f(wm(v('qrd')),3)+' kg')+line('Main bars',f(w1,1)+' kg')+line('Stirrup cut length',f(cut,3)+' m')+line('Number of stirrups',isFinite(ns)?ns:'–')+line('Stirrups',f(w2,1)+' kg')+line('Total steel',f(w1+w2,1)+' kg ('+f((w1+w2)/1000,3)+' t)');
const net=Math.max(0,v('qwl')*v('qwh')-v('qwo')),L=v('qbl'),H=v('qbh'),W=v('qbw'),J=v('qbj'),per=1/(((L+J)/1000)*((H+J)/1000)),n=net*per,mort=net*W/1000-n*L*H*W/1e9;
$('o-bw').innerHTML=line('Net wall area',f(net,2)+' m²')+line('Bricks per m²',f(per,1))+line('Bricks needed',f(n,0))+line('With wastage',isFinite(n)?ce(n*(1+v('qbwst')/100)):'–')+line('Mortar',f(mort,2)+' m³');
const u=v('qta')*v('qto')/v('qtc')*(1+v('qtw')/100);$('o-pt').innerHTML=line('Quantity needed',f(u,2))+line('Round up to',isFinite(u)?ce(u):'–');
const bank=v('qel')*v('qew')*v('qed'),loose=bank*(1+v('qes')/100);
$('o-ex').innerHTML=line('Bank volume',f(bank,2)+' m³')+line('Loose volume',f(loose,2)+' m³')+line('Truck loads',v('qet')>0&&isFinite(loose)?ce(loose/v('qet'))+' of '+f(v('qet'),1)+' m³':'–')}
function tools(){const v=num,rise=v('wsr'),n=Math.max(1,Math.round(rise/v('wst'))),ri=rise/n,g=v('wsg')-2*ri;
$('o-st').innerHTML=line('Risers',n)+line('Actual riser height',f(ri,1)+' mm')+line('Treads',n-1)+line('Going (tread depth)',f(g,0)+' mm')+line('Total run',f(g*(n-1)/1000,2)+' m')+line('Pitch',f(Math.atan(ri/g)/R,1)+'°',ri>220||g<220?'warn':'ok');
const run=v('wps')/2,pt=v('wpp')*R,raf=(run+v('wpo'))/Math.cos(pt);
$('o-rf').innerHTML=line('Half span (run)',f(run,2)+' m')+line('Ridge rise',f(run*Math.tan(pt),2)+' m')+line('Rafter length with overhang',f(raf,2)+' m')+line('Pitch as rise : 12',f(12*Math.tan(pt),1)+' : 12');
const D=v('wpd')/1000,S=v('wpl')/100,A2=Math.PI*D*D/4,V=Math.pow(D/4,2/3)*Math.sqrt(S)/v('wpn');
$('o-pp').innerHTML=line('Full-bore velocity',f(V,2)+' m/s')+line('Full-bore flow',f(V*A2*1000,1)+' L/s')+line('Pipe area',f(A2*1e4,1)+' cm²')}
const tq=(x,t)=>ti(t==='number'?x:String(x).replace(/&/g,'&amp;').replace(/'/g,'&#39;').replace(/</g,'&lt;'),t);
function itab(id,head,rows,T,extra,cb){buildTable(id,head,rows,()=>{});const tb=$(id).tBodies[0];rows.forEach((r,i)=>{const tr=tb.insertRow();tr.innerHTML=r.map((x,j)=>`<td>${tq(x,T[j])}</td>`).join('')+'<td></td>'.repeat(extra);tr.querySelectorAll('input').forEach((inp,j)=>inp.oninput=()=>{rows[i][j]=T[j]==='number'?parseFloat(inp.value):inp.value;cb()})});cb()}
const DAYMS=864e5,pdate=s=>Date.parse(s+'T00:00:00Z'),dstr=ms=>new Date(ms).toISOString().slice(0,10),addDays=(s,n)=>dstr(pdate(s)+n*DAYMS),todayMs=()=>{const n=new Date();return Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())},tdy=new Date().toISOString().slice(0,10);
let boq=[['Excavation','m3',120,18],['Concrete C25','m3',45,165],['Rebar','kg',3200,1.3],['Blockwork','m2',220,42]],tasks=[['Site clearing',tdy,5,100],['Foundations',addDays(tdy,5),14,40],['Superstructure',addDays(tdy,19),30,0]],slog=[[tdy,'Sunny',12,'Foundations poured, no issues']],punch=[['Cracked tile','Level 2 bathroom','J. Smith','Open']];
function drawBoq(){itab('boqtab',['Item','Unit','Qty','Rate','Amount'],boq,['text','text','number','number'],1,bq)}
function bq(){const tb=$('boqtab').tBodies[0],cur=esc($('ecur').value);let s=0;boq.forEach((r,i)=>{const a=(+r[2])*(+r[3]);if(isFinite(a))s+=a;tb.rows[i].cells[4].textContent=f(a,2)});
const m=x=>cur+f(x,2),c=s*num('ec')/100,o=(s+c)*num('eo')/100,p=(s+c+o)*num('ep')/100,t=(s+c+o+p)*num('etx')/100;
$('o-boq').innerHTML=line('Subtotal',m(s))+line('Contingency',m(c))+line('Overheads',m(o))+line('Profit',m(p))+line('Tax',m(t))+line('Total',m(s+c+o+p+t),'ok')}
function drawSch(){itab('schtab',['Task','Start','Days','Done %','End','Planned %'],tasks,['text','date','number','number'],2,sc)}
function sc(){const tb=$('schtab').tBodies[0],t0=todayMs();let s0=Infinity,e1=-Infinity,tw=0,aw=0,pw=0;
tasks.forEach((r,i)=>{const st=pdate(r[1]),d=+r[2],c=tb.rows[i].cells;if(!isFinite(st)||!(d>0)){c[4].textContent=c[5].textContent='–';return}
const en=st+(d-1)*DAYMS,pl=Math.max(0,Math.min(1,((t0-st)/DAYMS+1)/d)),ac=Math.max(0,Math.min(100,+r[3]||0));c[4].textContent=dstr(en);c[5].textContent=f(pl*100,0);s0=Math.min(s0,st);e1=Math.max(e1,en);tw+=d;aw+=d*ac;pw+=d*pl*100});
if(!tw){$('o-sch').innerHTML=line('Result','Enter task dates and durations','warn');return}
const act=aw/tw,pln=pw/tw,df=act-pln;
$('o-sch').innerHTML=line('Project start',dstr(s0))+line('Project finish',dstr(e1))+line('Calendar days',Math.round((e1-s0)/DAYMS)+1)+line('Actual progress',f(act,1)+' %')+line('Planned by today',f(pln,1)+' %')+line('Status',df>=-0.05?'On time or ahead':'Behind by '+f(-df,1)+' points',df>=-0.05?'ok':'warn')}
const logc=()=>{$('o-log').innerHTML=line('Log entries',slog.length)};
function punc(){const o=punch.filter(p=>!/^(done|closed|complete)/i.test(String(p[3]).trim())).length;$('o-pun').innerHTML=line('Punch items',punch.length)+line('Open items',o,o?'warn':'ok')+line('Finished items',punch.length-o)}
function drawLog(){itab('logtab',['Date','Weather','Crew','Notes'],slog,['date','text','number','text'],0,logc);itab('pltab',['Item','Location','Assigned','Status'],punch,['text','text','text','text'],0,punc)}
$('boqadd').onclick=()=>{boq.push(['','',0,0]);drawBoq()};$('boqdel').onclick=()=>{if(boq.length>1){boq.pop();drawBoq()}};
$('scadd').onclick=()=>{tasks.push(['',tdy,1,0]);drawSch()};$('scdel').onclick=()=>{if(tasks.length>1){tasks.pop();drawSch()}};
$('logadd').onclick=()=>{slog.push([tdy,'',0,'']);drawLog()};$('logdel').onclick=()=>{if(slog.length>1){slog.pop();drawLog()}};
$('pladd').onclick=()=>{punch.push(['','','','Open']);drawLog()};$('pldel').onclick=()=>{if(punch.length>1){punch.pop();drawLog()}};

/* Gap fixes: point files, photos, branding */
['imp','exo','rlg','phf'].forEach(x=>skip.add(x));
let photos=[];
const splitRow=l=>l.trim().split(/[,;\t]+|\s+/).filter(x=>x!=='');
$('impb').onclick=()=>{const f=$('impf').value,L=$('imp').value.split(/\r?\n/).filter(l=>l.trim()),out=[];let n=0;
L.forEach(l=>{const a=splitRow(l);let id,e,nn,z;if(f==='IENZ')[id,e,nn,z]=a;else if(f==='INEZ')[id,nn,e,z]=a;else if(f==='ENZ'){[e,nn,z]=a;id='P'+(++n)}else{[nn,e,z]=a;id='P'+(++n)}
if(isFinite(parseFloat(e))&&isFinite(parseFloat(nn)))out.push([id,e,nn,isFinite(parseFloat(z))?z:''].join(','))});
addPts(out);$('impm').textContent=out.length+' points added to the list.'+(L.length>out.length?' Some lines were skipped (headers or bad numbers).':'')};
$('expb').onclick=()=>{const f=$('expf').value,sep=f==='sp'?' ':f==='tab'?'\t':',';$('exo').value=getPts().map(p=>{const z=isFinite(parseFloat(p[3]))?p[3]:'';return(f==='pnez'?[p[0],p[2],p[1],z]:[p[0],p[1],p[2],z]).join(sep)}).join('\n')};
function shrink(file,max,type,q){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);res(c.toDataURL(type,q))};im.onerror=rej;im.src=r.result};r.onerror=rej;r.readAsDataURL(file)})}
function drawPh(){const g=$('phgrid');g.innerHTML='';photos.forEach((p,i)=>{const d=document.createElement('div'),im=document.createElement('img'),c=document.createElement('div'),b=document.createElement('button');d.style.width='150px';im.src=p.d;im.style.cssText='width:150px;height:110px;object-fit:cover;border-radius:8px;display:block';c.className='note';c.textContent=p.c||('Photo '+(i+1));b.className='btn noprint';b.textContent='Remove';b.style.cssText='padding:4px 10px;font-size:12px;margin-top:4px';b.onclick=()=>{photos.splice(i,1);drawPh()};d.append(im,c,b);g.appendChild(d)});$('o-ph').innerHTML=line('Photos',photos.length+(pro?'':' (free limit 5)'))}
$('phf').onchange=async e=>{for(const f of [...e.target.files]){if(!pro&&photos.length>=5){$('phm').textContent='The free version keeps 5 photos. Pro allows unlimited photos.';break}try{photos.push({d:await shrink(f,640,'image/jpeg',.6),c:$('phc').value.trim()});$('phm').textContent=''}catch(x){$('phm').textContent='Could not read that photo.'}}e.target.value='';drawPh()};
const bget=()=>{try{return JSON.parse(SiteworkStorage.getItem('fst-brand')||'{}')}catch(e){return{}}},bset=o=>{try{SiteworkStorage.setItem('fst-brand',JSON.stringify(o))}catch(e){}};
(()=>{const b=bget();$('rco').value=b.co||'';$('rct').value=b.ct||''})();
['rco','rct'].forEach(i=>$(i).addEventListener('input',()=>{const b=bget();b.co=$('rco').value;b.ct=$('rct').value;bset(b)}));
$('rlg').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const b=bget();b.lg=await shrink(f,260,'image/png');bset(b);$('rm').textContent='Logo saved.'}catch(x){$('rm').textContent='Could not read that image.'}};

/* Simple home screen and plain language */
const FR={home:'Home',coord:'Convert coordinates',inv:'Distance and direction',trav:'Check a survey loop',lev:'Check levels',ts:'Total station',res:'Find my position',cur:'Road curve',misc:'Area and units',xf:'Change datum',vc:'Vertical curve',ew:'Cut and fill',bk:'Angle booking',job:'Save and licence',dt:'My points',rp:'Make a report',gps:'GPS and compass',ex:'Save to file',qt:'How much material?',bq:'Cost estimate',sc:'Progress tracker',lg:'Daily log and defects',wt:'Stairs, roof, pipe'};
const HELP={coord:'Change a position between WGS84 latitude and longitude and the coordinate system chosen at the top of the page: UTM, PRS92 Philippines zones or Luzon 1911 zones.',inv:'Find how far apart two points are, and which way to face to go from one to the other.',trav:'Check that a survey loop closes properly. Type the direction and length of each side. The app shows the error and shares it out.',lev:'Check a run of levels. Type each back reading and front reading. The app tells you if the error is inside the allowed limit.',ts:'Turn total station readings into map coordinates, check the instrument, and find the angle and distance to mark a design point.',res:'Find where your instrument is by measuring to points you already know.',cur:'Lay out a curved road or kerb. Gives the numbers to mark each stake along the curve.',misc:'Work out the area of a plot, change units like feet and metres, and find where two lines cross.',xf:'Change coordinates between two map systems (datums), and between GPS height and sea-level height.',vc:'Work out ground levels along a smooth hump or dip in a road.',ew:'Add up how much soil to cut away and how much to fill, from cross-section areas.',bk:'Record readings taken with the instrument facing both ways and get the averaged result.',job:'Save your work as a job, load it later, and enter your licence key.',dt:'Keep a list of points in one place. Bring points in from your instrument or send them out.',rp:'Build a clean report of your results to print or save as a PDF. This is a Pro feature.',gps:'See where you are, and get an arrow pointing to the point you need to reach.',ex:'Save your results and points as a spreadsheet file (CSV).',qt:'Work out how much material to order: concrete, steel bars, blocks, paint, tiles and trench soil.',bq:'Turn quantities into a price. Type the amount and the rate for each item.',sc:'List your tasks with start dates and how many days each takes. Update the percent done to see if you are on time.',lg:'Write down what happened on site each day, list defects to fix, and add photos.',wt:'Check stair sizes, roof rafter length and how much water a pipe can carry.'};
const ROLES={W:{n:'Site worker',t:['home','qt','lg','wt','gps','misc','job']},S:{n:'Surveyor',t:['home','ts','lev','trav','coord','inv','gps','res','cur','vc','ew','bk','xf','dt','ex','job']},E:{n:'Estimator',t:['home','qt','bq','sc','ew','misc','rp','ex','job']},M:{n:'Manager',t:['home','sc','lg','bq','rp','ex','qt','job']},A:{n:'Everything',t:null}};
const ORD=[...$('tabs').children];ORD.forEach(b=>{const k=b.dataset.id.slice(2);if(FR[k])b.textContent=FR[k]});
Object.keys(HELP).forEach(k=>{const s=$('t-'+k);if(s)s.insertAdjacentHTML('afterbegin',"<button class='btn back' data-go='home'>&larr; Home</button><div class='help'><b>What is this?</b> "+HELP[k]+'</div>')});
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{show('t-'+b.dataset.go);window.scrollTo({top:0})});
function applyRole(r){const Rr=ROLES[r]||ROLES.W,ok=k=>!Rr.t||Rr.t.includes(k);const kids=ORD.slice();if(Rr.t)kids.sort((a,b)=>{const ia=Rr.t.indexOf(a.dataset.id.slice(2)),ib=Rr.t.indexOf(b.dataset.id.slice(2));return(ia<0?99:ia)-(ib<0?99:ib)});kids.forEach(b=>{$('tabs').appendChild(b);b.style.display=ok(b.dataset.id.slice(2))?'':'none'});document.querySelectorAll('.tile').forEach(t=>t.style.display=ok(t.dataset.go)?'':'none');document.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed',c.dataset.r===r));$('hrole').textContent=r==='A'?'Showing every tool.':'Showing the tools for: '+Rr.n+'. Tap another job above, or Show all tools.';try{SiteworkStorage.setItem('fst-role',r)}catch(e){}}
document.querySelectorAll('.chip').forEach(c=>c.onclick=()=>applyRole(c.dataset.r));
$('allt').onclick=()=>applyRole('A');
let big=false;try{big=SiteworkStorage.getItem('fst-big')==='1'}catch(e){}
const setBig=v=>{big=v;document.documentElement.style.setProperty('--fs',v?'22px':'18px');$('bigt').textContent=v?'Normal text':'Larger text';try{SiteworkStorage.setItem('fst-big',v?'1':'0')}catch(e){}};
$('bigt').onclick=()=>setBig(!big);setBig(big);
let r0='W';try{r0=SiteworkStorage.getItem('fst-role')||'W'}catch(e){}applyRole(r0);

/* Philippine and other coordinate systems */
const CL=[6378206.4,1/294.978698213898],WG=[6378137,1/298.257223563];
const DT={wgs84:{n:'WGS84',e:WG,p:[0,0,0,0,0,0,0]},prs92:{n:'PRS92',e:CL,p:[-127.62195,-67.24478,-47.04305,3.06762,-4.90291,-1.5779,-1.06002]},luzon:{n:'Luzon 1911',e:CL,p:[-133,-77,-51,0,0,0,0]},luzonm:{n:'Luzon 1911 (Mindanao)',e:CL,p:[-133,-79,-72,0,0,0,0]}};
const ZN=['I','II','III','IV','V'],CMS=[117,119,121,123,125];
const CRSL=[['wgs84','WGS84 latitude and longitude (GPS)','wgs84',null,'World'],['utm','WGS84 / UTM, zone found automatically','wgs84',{t:'utm'},'World'],['utm50','WGS84 / UTM zone 50N','wgs84',{t:'utm',z:50},'World'],['utm51','WGS84 / UTM zone 51N','wgs84',{t:'utm',z:51},'World'],['utm52','WGS84 / UTM zone 52N','wgs84',{t:'utm',z:52},'World'],
['prs92g','PRS92 latitude and longitude','prs92',null,'Philippines: PRS92 (current standard)'],['ptm','PRS92 / Philippines zone, found automatically','prs92',{t:'ptm'},'Philippines: PRS92 (current standard)'],
...ZN.map((n,i)=>['ptm'+(i+1),'PRS92 / Philippines zone '+n+' ('+CMS[i]+'°E)','prs92',{t:'ptm',z:i+1},'Philippines: PRS92 (current standard)']),
['lzg','Luzon 1911 latitude and longitude','luzon',null,'Philippines: Luzon 1911 (older surveys)'],['lzp','Luzon 1911 / Philippines zone, found automatically','luzon',{t:'ptm'},'Philippines: Luzon 1911 (older surveys)'],
...ZN.map((n,i)=>['lz'+(i+1),'Luzon 1911 / Philippines zone '+n+' ('+CMS[i]+'°E)','luzon',{t:'ptm',z:i+1},'Philippines: Luzon 1911 (older surveys)']),
['local','Local or assumed grid (no conversion)','wgs84',{t:'local'},'Other']];
const crsSel=$('crs');[...new Set(CRSL.map(c=>c[4]))].forEach(g=>{const og=document.createElement('optgroup');og.label=g;CRSL.filter(c=>c[4]===g).forEach(c=>{const o=document.createElement('option');o.value=c[0];o.textContent=c[1];og.appendChild(o)});crsSel.appendChild(og)});
try{crsSel.value=SiteworkStorage.getItem('fst-crs')||'ptm'}catch(e){crsSel.value='ptm'}
function cur(){const c=CRSL.find(x=>x[0]===crsSel.value)||CRSL[6];let dk=c[2];if(dk==='luzon'&&$('lzr').value==='M')dk='luzonm';return{id:c[0],name:c[1],dk,d:DT[dk],pr:c[3]}}
function helm(X,p,inv){const s=1+p[6]*1e-6,as=Math.PI/648000,rx=p[3]*as,ry=p[4]*as,rz=p[5]*as,F=v=>[p[0]+s*v[0]-rz*v[1]+ry*v[2],p[1]+rz*v[0]+s*v[1]-rx*v[2],p[2]-ry*v[0]+rx*v[1]+s*v[2]];if(!inv)return F(X);let v=X.slice();for(let i=0;i<6;i++){const f=F(v);v=[v[0]-(f[0]-X[0]),v[1]-(f[1]-X[1]),v[2]-(f[2]-X[2])]}return v}
const toWgs=(la,lo,h,d)=>{const g=xyz2geo(helm(geo2xyz(la,lo,h,d.e),d.p,false),WG);return[g.lat,g.lon,g.h]};
const fromWgs=(la,lo,h,d)=>{const g=xyz2geo(helm(geo2xyz(la,lo,h,WG),d.p,true),d.e);return[g.lat,g.lon,g.h]};
function tmFwd(la,lo,[a,f],k0,l0,fe,fn){const e2=f*(2-f),ep=e2/(1-e2),p=la*R,s=Math.sin(p),c=Math.cos(p),t=Math.tan(p)**2,C=ep*c*c,A_=(lo-l0)*R*c,N=a/Math.sqrt(1-e2*s*s),M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p-(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*p)+(15*e2**2/256+45*e2**3/1024)*Math.sin(4*p)-(35*e2**3/3072)*Math.sin(6*p));
return{x:fe+k0*N*(A_+(1-t+C)*A_**3/6+(5-18*t+t*t+72*C-58*ep)*A_**5/120),y:fn+k0*(M+N*Math.tan(p)*(A_*A_/2+(5-t+9*C+4*C*C)*A_**4/24+(61-58*t+t*t+600*C-330*ep)*A_**6/720))}}
function tmInv(x,y,[a,f],k0,l0,fe,fn){const e2=f*(2-f),ep=e2/(1-e2),M=(y-fn)/k0,mu=M/(a*(1-e2/4-3*e2**2/64-5*e2**3/256)),e1=(1-Math.sqrt(1-e2))/(1+Math.sqrt(1-e2)),xx=x-fe,
p1=mu+(3*e1/2-27*e1**3/32)*Math.sin(2*mu)+(21*e1**2/16-55*e1**4/32)*Math.sin(4*mu)+(151*e1**3/96)*Math.sin(6*mu)+(1097*e1**4/512)*Math.sin(8*mu),s=Math.sin(p1),c=Math.cos(p1),C=ep*c*c,T=Math.tan(p1)**2,N=a/Math.sqrt(1-e2*s*s),Rr=a*(1-e2)/Math.pow(1-e2*s*s,1.5),D=xx/(N*k0);
const lat=p1-(N*Math.tan(p1)/Rr)*(D*D/2-(5+3*T+10*C-4*C*C-9*ep)*D**4/24+(61+90*T+298*C+45*T*T-252*ep-3*C*C)*D**6/720),lon=l0*R+(D-(1+2*T+C)*D**3/6+(5-2*C+28*T-3*C*C+8*ep+24*T*T)*D**5/120)/c;return{lat:lat/R,lon:lon/R}}
function zoneOf(pr,lon,zin){if(pr.t==='utm'){const z=pr.z||(+zin)||Math.floor((lon+180)/6)+1;return{z,cm:(z-1)*6-177,k:.9996,lab:z+''}}const i=pr.z?pr.z-1:(zin>=1&&zin<=5?Math.round(zin)-1:CMS.reduce((b,c,j)=>Math.abs(lon-c)<Math.abs(lon-CMS[b])?j:b,0));return{z:i+1,cm:CMS[i],k:.99995,lab:'Zone '+ZN[i]}}
function projFwd(la,lo,h){const c=cur(),g=fromWgs(la,lo,h,c.d);if(!c.pr)return{geo:true,lat:g[0],lon:g[1],c,la,lo};if(c.pr.t==='local')return{local:true,c};
const zz=zoneOf(c.pr,g[1]),e=c.d.e,e2=e[1]*(2-e[1]),ep=e2/(1-e2),p=tmFwd(g[0],g[1],e,zz.k,zz.cm,5e5,c.pr.t==='utm'&&g[0]<0?1e7:0),dl=(g[1]-zz.cm)*R,cs=Math.cos(g[0]*R);
return{x:p.x,y:p.y,lab:zz.lab,z:zz.z,cm:zz.cm,conv:Math.sin(g[0]*R)*(g[1]-zz.cm),sf:zz.k*(1+(dl*cs)**2*(1+ep*cs*cs)/2),lat:g[0],lon:g[1],c,la,lo}}
function toUTM(la,lo){const r=projFwd(la,lo,0);if(r.x!==undefined)return{z:r.lab,x:r.x,y:r.y,h:r.c.pr.t==='utm'?(la<0?'S':'N'):'',cm:r.cm};const z=Math.floor((lo+180)/6)+1,p=tmFwd(la,lo,WG,.9996,(z-1)*6-177,5e5,la<0?1e7:0);return{z:z,x:p.x,y:p.y,h:la<0?'S':'N',cm:(z-1)*6-177}}
function coord(){const la=num('lat'),lo=num('lon'),c=cur();let r=projFwd(la,lo,0),o='';const shift=(g)=>{const dN=(g[0]-la)*110574,dE=(g[1]-lo)*111320*Math.cos(la*R);return line('Shift from WGS84',f(Math.hypot(dE,dN),2)+' m')};
if(r.local)o=line('Local grid','No conversion needed. Type your own coordinates.');
else if(r.geo)o=line('System',c.name)+line('Latitude',f(r.lat,8)+'°')+line('Longitude',f(r.lon,8)+'°')+line('Lat (DMS)',dms(r.lat))+line('Lon (DMS)',dms(r.lon))+(c.dk!=='wgs84'?shift([r.lat,r.lon]):'');
else o=line('System',c.name)+line('Zone',r.lab)+line('Central meridian',r.cm+'°E')+line('Easting',f(r.x)+' m')+line('Northing',f(r.y)+' m')+line('Grid convergence',dms(r.conv))+line('Point scale factor',r.sf.toFixed(7))+(c.dk!=='wgs84'?shift([r.lat,r.lon]):'');
$('o-fwd').innerHTML=o;
let rr='';if(!c.pr||c.pr.t==='local')rr=line('Result','Choose a UTM or Philippines zone system at the top of the page.','warn');
else{const e=num('ue'),n=num('un'),zin=num('uz'),hs=$('uh').value;let cm,k,fn=0;if(c.pr.t==='utm'){const z=c.pr.z||zin;cm=(z-1)*6-177;k=.9996;fn=hs==='S'?1e7:0}else{const i=Math.round(c.pr.z||zin)-1;cm=CMS[i];k=.99995}
if(!isFinite(cm))rr=line('Result','Enter a valid zone number','warn');else{const g=tmInv(e,n,c.d.e,k,cm,5e5,fn),w=toWgs(g.lat,g.lon,0,c.d);rr=line('WGS84 latitude',f(w[0],8)+'°')+line('WGS84 longitude',f(w[1],8)+'°')+line('Lat (DMS)',dms(w[0]))+line('Lon (DMS)',dms(w[1]));if(c.dk!=='wgs84')rr+=line(c.d.n+' latitude',f(g.lat,8)+'°')+line(c.d.n+' longitude',f(g.lon,8)+'°')}}
$('o-inv').innerHTML=rr;crsNote()}
function crsNote(){const c=cur(),z=c.pr&&c.pr.t==='ptm'?(c.pr.z?'Zone '+ZN[c.pr.z-1]+', central meridian '+CMS[c.pr.z-1]+'°E.':'The zone is found from the longitude (zones are 2° wide, 117°E to 125°E).'):c.pr&&c.pr.t==='utm'?'UTM, scale factor 0.9996.':'';$('lzrl').style.display=c.id.startsWith('lz')?'':'none';$('crsn').textContent='Datum: '+c.d.n+' ('+(c.d.e===CL?'Clarke 1866':'WGS84')+' ellipsoid). '+z+' Results, GPS and points follow this system.'+(c.dk!=='wgs84'?' Positions in this datum are about 200 m from WGS84, so the app applies the official datum shift. Latitude and longitude on the Inverse tab are read in this datum.':'')}
const vinc0=vinc,vincE=new Function('A','F','R','norm','return '+vinc0.toString());
vinc=(p1,l1,p2,l2)=>{const e=cur().d.e;return vincE(e[0],e[1],R,norm)(p1,l1,p2,l2)};
crsSel.addEventListener('change',()=>{try{SiteworkStorage.setItem('fst-crs',crsSel.value)}catch(e){}coord();inverse();if(gp){gp.u=toUTM(gp.coords.latitude,gp.coords.longitude);gtrk=[[gp.u.x,gp.u.y]]}gdraw()});
$('lzr').addEventListener('change',()=>{coord();inverse();if(gp){gp.u=toUTM(gp.coords.latitude,gp.coords.longitude);gtrk=[[gp.u.x,gp.u.y]]}gdraw()});
const qbr=(az,sec)=>{az=norm(az);const q4=Math.round(az*3600);if(q4%324000===0)return['due North','due East','due South','due West'][(q4/324000)%4];let a,b,c;if(az<90){a='N';c='E';b=az}else if(az<180){a='S';c='E';b=180-az}else if(az<270){a='S';c='W';b=az-180}else{a='N';c='W';b=360-az}let d=Math.floor(b),m=Math.floor((b-d)*60),s=Math.round(((b-d)*60-m)*60);if(!sec){m=Math.round((b-d)*60);s=0}if(s===60){s=0;m++}if(m===60){m=0;d++}return a+'. '+d+'°'+String(m).padStart(2,'0')+'′'+(sec?String(s).padStart(2,'0')+'″':'')+' '+c+'.'};
function qbc(e){let az=num('qaz');if(e&&e.target.id==='qbt'){const m=$('qbt').value.toUpperCase().match(/^\s*([NS])\.?\s*([\d.\s°'′″"-]+?)\s*([EW])\.?\s*$/);if(m){const t=pas(m[2]);az=m[1]==='N'?(m[3]==='E'?t:360-t):(m[3]==='E'?180-t:180+t);$('qaz').value=+az.toFixed(6)}}else if(isFinite(az))$('qbt').value=qbr(az);
$('o-qb').innerHTML=isFinite(az)?line('Azimuth',dms(norm(az)))+line('Quadrant bearing (minutes)',qbr(az))+line('Quadrant bearing (seconds)',qbr(az,true))+line('Back bearing',qbr(norm(az+180))):line('Result','Check the bearing','warn')}
['qaz','qbt'].forEach(i=>$(i).addEventListener('input',qbc));
$('tdb').onclick=()=>{const lot=$('tdl').value.trim()||'___',loc=$('tdo').value.trim()||'___',tie0=$('tdt').value.trim()||'___';const be=parseFloat($('tdme').value),bn=parseFloat($('tdmn').value);let tie=tie0;if(isFinite(be)&&isFinite(bn)){const dE=num('tE')-be,dN=num('tN')-bn;tie=qbr(norm(Math.atan2(dE,dN)/R))+', '+Math.hypot(dE,dN).toFixed(2)+' m. from '+($('tdm').value.trim()||'the BLLM')}let s='A parcel of land, Lot '+lot+', situated in '+loc+'.\n\nBeginning at a point marked "1" on plan, being '+tie+';\n\n';
let sE=0,sN=0,P=0;const dd=legs.map(([a,l])=>{const dE=l*Math.sin(a*R),dN=l*Math.cos(a*R);sE+=dE;sN+=dN;P+=l;return[dE,dN,l]});
legs.forEach(([az,d],i)=>{s+='thence '+qbr(az)+', '+(+d).toFixed(2)+' meters to '+(i===legs.length-1?'point 1, the point of beginning':'point '+(i+2))+';\n'});
s+='\ncontaining an area of '+areaAdj(dd,sE,sN,P)+', more or less.';$('tdx').value=s};
skip.add('tdx');qbc();crsNote();

/* Survey type, BLLM tie, converting points, local transformation */
$('tcl').addEventListener('change',trav);
function c2w(c,e,n,zin,hs){let cm,k,fn=0;if(c.pr.t==='utm'){const z=c.pr.z||zin;cm=(z-1)*6-177;k=.9996;fn=hs==='S'?1e7:0}else{const i=Math.round(c.pr.z||zin)-1;cm=CMS[i];k=.99995}if(!isFinite(cm))return null;const g=tmInv(e,n,c.d.e,k,cm,5e5,fn);return toWgs(g.lat,g.lon,0,c.d)}
const mkc=id=>{const c=CRSL.find(x=>x[0]===id);let dk=c[2];if(dk==='luzon'&&$('lzr').value==='M')dk='luzonm';return{id,name:c[1],dk,d:DT[dk],pr:c[3]}};
CRSL.filter(c=>c[3]&&c[3].t!=='local').forEach(c=>{const o=document.createElement('option');o.value=c[0];o.textContent=c[1];$('cvf').appendChild(o)});
let lastCrs=crsSel.value;$('cvf').value=CRSL.some(x=>x[0]===lastCrs&&x[3]&&x[3].t!=='local')?lastCrs:'ptm';
crsSel.addEventListener('change',()=>{if(CRSL.some(x=>x[0]===lastCrs&&x[3]&&x[3].t!=='local'))$('cvf').value=lastCrs;lastCrs=crsSel.value});
$('cvb').onclick=()=>{const c1=mkc($('cvf').value),c2=cur(),zin=num('cvz');if(!c2.pr||c2.pr.t==='local'){$('cvm').textContent='Choose a Philippines zone or UTM system at the top first.';return}
let n=0,bad=0;$('pts').value=$('pts').value.split(/\r?\n/).map(l=>{const a=l.split(',').map(s=>s.trim());if(a.length<3||!isFinite(parseFloat(a[1]))||!isFinite(parseFloat(a[2])))return l;const w=c2w(c1,+a[1],+a[2],zin,'N');if(!w){bad++;return l}const r=projFwd(w[0],w[1],0);n++;return[a[0],r.x.toFixed(3),r.y.toFixed(3)].concat(a.slice(3)).join(',')}).join('\n');
pl();$('cvm').textContent=n+' points converted from '+c1.name+' to '+c2.name+'.'+(bad?' '+bad+' could not be converted. Check the zone.':'')+' The list now holds the new coordinates.';$('cvf').value=c2.id;lastCrs=c2.id};
let lt=[[1000,1000,501000,1601000],[1200,1050,501200,1601050],[1150,1250,501150,1601250],[980,1180,500980,1601180]],ltf=null;
function drawLt(){itab('lttab',['Local E','Local N','PRS92 E','PRS92 N','Residual m'],lt,['number','number','number','number'],1,ltc)}
function ltc(){const n=lt.length,tb=$('lttab').tBodies[0];if(n<2){$('o-lt').innerHTML=line('Result','Add at least 2 common points','warn');return}
const mean=j=>lt.reduce((s,r)=>s+(+r[j]||0),0)/n,aE=mean(0),aN=mean(1),kE=mean(2),kN=mean(3);let re=0,im=0,dn=0;
lt.forEach(r=>{const x=r[0]-aE,y=r[1]-aN,u=r[2]-kE,v=r[3]-kN;re+=x*u+y*v;im+=x*v-y*u;dn+=x*x+y*y});
const mr=re/dn,mi=im/dn,s1=kE-(mr*aE-mi*aN),s2=kN-(mr*aN+mi*aE);let ss=0,mx=0;
lt.forEach((r,i)=>{const vE=r[2]-(s1+mr*r[0]-mi*r[1]),vN=r[3]-(s2+mr*r[1]+mi*r[0]),d=Math.hypot(vE,vN);ss+=d*d;mx=Math.max(mx,d);tb.rows[i].cells[4].textContent=f(d,3)+(d>1?' leave out':'')});
ltf={mr,mi,s1,s2};$('o-lt').innerHTML=line('Scale',f(Math.hypot(mr,mi),8))+line('Rotation',dms(Math.atan2(mi,mr)/R))+line('Shift E / N',f(s1,3)+' / '+f(s2,3)+' m')+line('RMS residual',n>2?f(Math.sqrt(ss/(2*n-4)),3)+' m':'needs 3 or more points')+line('Largest residual',f(mx,3)+' m',mx>1?'warn':'ok')}
$('ltadd').onclick=()=>{lt.push([0,0,0,0]);drawLt()};$('ltdel').onclick=()=>{if(lt.length>2){lt.pop();drawLt()}};
$('ltapp').onclick=()=>{if(!ltf){$('ltm').textContent='Add at least 2 common points first.';return}let n=0;$('pts').value=$('pts').value.split(/\r?\n/).map(l=>{const a=l.split(',').map(s=>s.trim());if(a.length<3||!isFinite(parseFloat(a[1]))||!isFinite(parseFloat(a[2])))return l;const e=+a[1],nn=+a[2];n++;return[a[0],(ltf.s1+ltf.mr*e-ltf.mi*nn).toFixed(3),(ltf.s2+ltf.mi*e+ltf.mr*nn).toFixed(3)].concat(a.slice(3)).join(',')}).join('\n');pl();$('ltm').textContent=n+' points converted. Check them against a known point before using them.'};
mkf('g-cp',[['cpe1','Theoretical E (m)',500100],['cpn1','Theoretical N (m)',1600100],['cpe2','Observed E (m)',500100.04],['cpn2','Observed N (m)',1600099.97]]);
function cpc(){const dE=num('cpe2')-num('cpe1'),dN=num('cpn2')-num('cpn1'),d=Math.hypot(dE,dN),lim=+($('cpt')?$('cpt').value:0.1)||0.1,ok=d<=lim;$('o-cp').innerHTML=line('Difference E / N',f(dE,3)+' / '+f(dN,3)+' m')+line('Distance',f(d,3)+' m')+line('DENR common point limit ('+Math.round(lim*100)+' cm)',ok?'Within the limit':'More than '+Math.round(lim*100)+' cm',ok?'ok':'warn')}
$('g-cp').insertAdjacentHTML('beforeend',"<label>Land use<select id='cpt'><option value='0.10'>Residential (10 cm)</option><option value='0.30'>Agricultural (30 cm)</option></select></label>");$('cpt').addEventListener('change',cpc);
['cpe1','cpn1','cpe2','cpn2'].forEach(i=>$(i).addEventListener('input',cpc));cpc();

/* Wire up */
["lat","lon","ue","un","uz","uh"].forEach(i=>$(i).addEventListener("input",coord));
["dd","dms"].forEach(i=>$(i).addEventListener("input",ang));
["p1","l1","p2","l2","e1","n1","e2","n2","faz","fd"].forEach(i=>$(i).addEventListener("input",inverse));
["tE","tN"].forEach(i=>$(i).addEventListener("input",trav));
["lRL","lEnd","lK","lC"].forEach(i=>$(i).addEventListener("input",lev));
all();
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
 
})();
