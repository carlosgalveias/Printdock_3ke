const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./OrbitControls-Hq_oNYPB.js","./three.module-Dljb2UHm.js"])))=>i.map(i=>d[i]);
(function(){const s=document.createElement("link").relList;if(s&&s.supports&&s.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))e(o);new MutationObserver(o=>{for(const i of o)if(i.type==="childList")for(const a of i.addedNodes)a.tagName==="LINK"&&a.rel==="modulepreload"&&e(a)}).observe(document,{childList:!0,subtree:!0});function n(o){const i={};return o.integrity&&(i.integrity=o.integrity),o.referrerPolicy&&(i.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?i.credentials="include":o.crossOrigin==="anonymous"?i.credentials="omit":i.credentials="same-origin",i}function e(o){if(o.ep)return;o.ep=!0;const i=n(o);fetch(o.href,i)}})();const Tt="printdock.v1",rt={filaments:[{name:"PLA",price:20,density:1.24},{name:"PETG",price:25,density:1.27},{name:"TPU",price:35,density:1.21},{name:"ABS",price:22,density:1.04},{name:"PP",price:30,density:.91},{name:"Nylon (PA)",price:45,density:1.14}],pricePerKwh:.25,powerWatts:300,currency:"EUR",printerUrl:"ws://192.168.1.101:9999",history:[],materialOverrides:{},calc:{filament:"PETG",grams:1e3,mm:0,timeMin:0,timeH:4}};function Yt(){try{const t=localStorage.getItem(Tt);if(!t)return structuredClone(rt);const s=JSON.parse(t);return{...structuredClone(rt),...s}}catch(t){return console.warn("store load failed",t),structuredClone(rt)}}function Zt(t){try{localStorage.setItem(Tt,JSON.stringify(t))}catch(s){console.warn("store save failed",s)}}function At(t,s){if(!s)return null;const n=s.trim().toLowerCase();return t.filaments.find(e=>e.name.trim().toLowerCase()===n)||null}function Xt(t,s){return t<=0||!s?0:t*(Math.PI/4)*Math.pow(1.75,2)*(s/1e3)}function Vt(t,s){return t<=0||!s?0:t/(Math.PI/4*Math.pow(1.75,2)*(s/1e3))}function Qt(t,s){return t*(s||0)/1e3}function te(t,s){return t/1e3*(s||0)}function ee(t,s){return t*(s||0)}function Mt({grams:t,mm:s,timeH:n,filament:e,state:o}){const i=t>0?t:Xt(s,e?.density),a=Qt(n,o.powerWatts),r=te(i,e?.price),c=ee(a,o.pricePerKwh);return{grams:i,kwh:a,filament:r,power:c,total:r+c}}const ne=new Set(["PLA","PETG","PET","ABS","TPU","PP","ASA","PA","NYLON","PC","PCTG","CPLA","MABS","FLEX","WOOD","SILK","TRAN","NATURAL","BLACK","WHITE","GLASS","CF","GF","CARBON"]);function It(t){const e=(String(t||"").replace(/\.gcode$/,"").replace(/\\/g,"/").split("/").pop()||"").split("_").filter(Boolean);for(const o of e)if(ne.has(o.toUpperCase()))return o.toUpperCase();for(let o=e.length-1;o>=0;o--)if(/^\d+(?:\.\d+)?(?:[hm]|\b)(?:\d+[sm])?$/.test(e[o])||/^\d+(?:h\d*m|\d*m\d*s|\d+s|H\d*M|MM)$/.test(e[o])){const i=e[o-1];if(i&&i.length<=12)return i.toUpperCase()}return""}function ht(t,s){if(!t)return null;const n=t.toLowerCase(),e=s.filaments||[];for(const o of e){const i=o.name.toLowerCase();if(i===n||i.startsWith(n)||n.startsWith(i))return o}return null}function Bt(t){return new URL(t).host.split(":")[0]}function se(t){return Bt(t)}function it(t){return`http://${Bt(t)}:80`}function gt(t,s){const e=String(s||"").replace(/\\/g,"/").split("/").pop()||"";if(!e)return null;const o=e.replace(/\.gcode$/i,"");return`${t}/downloads/humbnail/${o}.png`}function oe(t,s){const e=String(s||"").replace(/\\/g,"/").split("/").pop()||"";return e?`${t}/downloads/gcode/${e}`:null}async function ie(t,s){const n=oe(t,s);if(!n)return null;try{const e=await fetch(n,{mode:"cors"});return e.ok?await e.text():null}catch{return null}}function ae(t,s=5e3){return new Promise(n=>{let e=!1,o,i;const a=t.startsWith("ws")?t:"ws://"+t,r=c=>{if(!e){e=!0,clearTimeout(i);try{o&&o.close()}catch{}n(c)}};try{o=new WebSocket(a)}catch{r(!1);return}i=setTimeout(()=>r(!1),s),o.onopen=()=>r(!0),o.onerror=()=>r(!1),o.onclose=()=>r(!1)})}async function re(t,s){const n=t.startsWith("ws")?t:"ws://"+t,e=new WebSocket(n);await new Promise((o,i)=>{const a=setTimeout(()=>{try{e.close()}catch{}i(new Error("delete: timed out"))},8e3);e.onerror=()=>{clearTimeout(a),i(new Error("delete: socket error (CORS/host/port)"))},e.onopen=()=>{e.send(JSON.stringify({method:"set",params:{opGcodeFile:"deleteprt:"+s}})),setTimeout(()=>{clearTimeout(a),o()},700)}});try{e.close()}catch{}return!0}async function le(t,s=6e3){const n=t.startsWith("ws")?t:"ws://"+t,e=new WebSocket(n);let o=!1;const a=await new Promise((r,c)=>{const m=setTimeout(()=>{try{e.close()}catch{}c(new Error("status: timed out"))},s);e.onerror=()=>{o||(o=!0,clearTimeout(m),c(new Error("status: socket error (CORS/host/port)")))},e.onclose=()=>{o||(o=!0,clearTimeout(m),c(new Error("status: socket closed")))},e.onopen=()=>{e.send(JSON.stringify({method:"get",params:{ReqPrinterPara:1}}))},e.onmessage=d=>{let u;try{u=typeof d.data=="string"?JSON.parse(d.data):d.data}catch{return}if(!(!u||typeof u!="object")&&(u.state!==void 0||u.printState!==void 0)){if(o)return;o=!0,clearTimeout(m);try{e.close()}catch{}r(u)}}});try{e.close()}catch{}return a}async function ce(t,s){const n=t.startsWith("ws")?t:"ws://"+t,e=new WebSocket(n);await new Promise((o,i)=>{const a=setTimeout(()=>{try{e.close()}catch{}i(new Error("print: timed out"))},8e3);e.onerror=()=>{clearTimeout(a),i(new Error("print: socket error (CORS/host/port)"))},e.onopen=()=>{e.send(JSON.stringify({method:"set",params:{opGcodeFile:"printprt:"+s}})),setTimeout(()=>{clearTimeout(a),o()},700)}});try{e.close()}catch{}return!0}async function Ot(t,s){const n=gt(t,s);if(!n)return null;try{const e=await fetch(n,{mode:"cors"});if(!e.ok)return null;const o=await e.blob();return o.type.startsWith("image/")?o:null}catch{return null}}const Dt=(t,s)=>new Promise((n,e)=>setTimeout(()=>e(new Error(s+": timed out")),t));async function Ft(t,{onProgress:s}={}){const n=t.startsWith("ws")?t:"ws://"+t,e=it(n),o=new WebSocket(n);let i=null;const a=new Promise((c,m)=>{o.onopen=()=>{s&&s({step:"open"}),o.send(JSON.stringify({method:"get",params:{reqGcodeFile:1}}))},o.onerror=()=>m(new Error("WebSocket error (CORS/host/port)")),o.onclose=()=>{i||m(new Error("socket closed"))},o.onmessage=d=>{let u;try{u=typeof d.data=="string"?JSON.parse(d.data):d.data}catch{return}!u||typeof u!="object"||u.retGcodeFileInfo&&(i=u.retGcodeFileInfo,s&&s({step:"parsed"}),c())}});try{await Promise.race([a,Dt(12e3,"printer")])}finally{try{o.close()}catch{}}const r=de(i||{},e);return{base:e,files:r}}function de(t,s){const n=[];for(const e of(t.fileInfo||"").split(";")){if(!e)continue;const o=e.split(":");if(o.length<7)continue;const[i,a,r,c,m,d,u]=o;n.push({filename:(i?i+"/":"")+a,gcodeName:a,delPath:i?i+"/"+a:a,start:+m||0,timeSec:0,materialMm:+d||0,source:"file",thumbUrl:gt(s,i+"/"+a)})}return n.sort((e,o)=>(o.start||0)-(e.start||0)),n}async function ue(t,{onProgress:s}={}){const n=t.startsWith("ws")?t:"ws://"+t,e=it(n),o=new WebSocket(n),i={history:null,files:null},a=new Promise((c,m)=>{o.onopen=()=>{s&&s({step:"open"}),o.send(JSON.stringify({method:"get",params:{reqHistory:1}})),o.send(JSON.stringify({method:"get",params:{reqGcodeFile:1}}))},o.onerror=()=>m(new Error("WebSocket error (CORS/host/port)")),o.onclose=()=>{i.history||m(new Error("socket closed"))},o.onmessage=d=>{let u;try{u=typeof d.data=="string"?JSON.parse(d.data):d.data}catch{return}!u||typeof u!="object"||(Array.isArray(u.historyList)&&!i.history&&(i.history=u),u.retGcodeFileInfo&&!i.files&&(i.files=u),i.history&&i.files&&(s&&s({step:"parsed"}),c()))}});try{await Promise.race([a,Dt(12e3,"printer")])}finally{try{o.close()}catch{}}const r=me(i.history||{},e);return{base:e,jobs:r,fileCount:i.files?.retGcodeFileInfo?.totalNum||0}}function me(t,s){const n=[];for(const e of t.historyList||[])n.push({id:e.id,filename:e.filename||"",gcodeName:(e.filename||"").split("/").pop()||"",start:e.starttime||0,timeSec:e.usagetime||0,materialMm:e.usagematerial||0,finished:e.printfinish?1:0,thumbUrl:gt(s,e.filename)});return n.sort((e,o)=>(o.start||0)-(e.start||0)),n}const pe="modulepreload",fe=function(t,s){return new URL(t,s).href},Pt={},Lt=function(s,n,e){let o=Promise.resolve();if(n&&n.length>0){let m=function(d){return Promise.all(d.map(u=>Promise.resolve(u).then(f=>({status:"fulfilled",value:f}),f=>({status:"rejected",reason:f}))))};const a=document.getElementsByTagName("link"),r=document.querySelector("meta[property=csp-nonce]"),c=r?.nonce||r?.getAttribute("nonce");o=m(n.map(d=>{if(d=fe(d,e),d in Pt)return;Pt[d]=!0;const u=d.endsWith(".css"),f=u?'[rel="stylesheet"]':"";if(e)for(let p=a.length-1;p>=0;p--){const h=a[p];if(h.href===d&&(!u||h.rel==="stylesheet"))return}else if(document.querySelector(`link[href="${d}"]${f}`))return;const g=document.createElement("link");if(g.rel=u?"stylesheet":pe,u||(g.as="script"),g.crossOrigin="",g.href=d,c&&g.setAttribute("nonce",c),document.head.appendChild(g),u)return new Promise((p,h)=>{g.addEventListener("load",p),g.addEventListener("error",()=>h(new Error(`Unable to preload CSS for ${d}`)))})}))}function i(a){const r=new Event("vite:preloadError",{cancelable:!0});if(r.payload=a,window.dispatchEvent(r),!r.defaultPrevented)throw a}return o.then(a=>{for(const r of a||[])r.status==="rejected"&&i(r.reason);return s().catch(i)})},he=6e4;function ge(t){const s=t.split(/\r?\n/),n=s.length;let e=0,o=0,i=0,a=!1,r=0,c=0,m="";const d=[];for(let u=0;u<n;u++){let f=s[u];const g=f.charCodeAt(0)===59?1:f.indexOf(";");if(g>=0){if(u<80){const v=f.slice(g+1).trim();/generated by/i.test(v)?m=v.replace(/^.*?by\s*/i,""):/layer number/i.test(v)?r=parseInt(v.replace(/[^0-9]/g,""),10)||0:/max_z_height/i.test(v)&&(c=parseFloat(v.replace(/[^0-9.]/g,""))||0)}g===1?f=f.slice(1):f=f.slice(0,g)}let p=null,h=null,$=null,E=null,w;const X=/([XYZEG])([-+]?\d*\.?\d+)/g;for(;w=X.exec(f);){const v=w[1],A=parseFloat(w[2]);v==="X"?p=A:v==="Y"?h=A:v==="Z"?$=A:v==="E"&&(E=A)}if(p==null&&h==null&&$==null&&E==null)continue;E!=null&&(p!=null||h!=null)&&a&&d.push(e,o,i,p??e,h??o,$??i),p!=null&&(e=p),h!=null&&(o=h),$!=null&&(i=$),a=!0}return{segs:d,layers:r,slicer:m,zmax:c}}function ve(t,s){const n=t.length/6;if(n<=s)return t;const e=Math.ceil(n/s),o=[];for(let i=0;i<n;i+=e){const a=i*6;o.push(t[a],t[a+1],t[a+2],t[a+3],t[a+4],t[a+5])}return o}function be(t,s,n){const e=n>0?Math.min(1,s/n):0,o=new t.Color;return o.setHSL(.55*(1-e),.72,.42+.22*e),o}function ye(t,s,n,{segs:e,layers:o,slicer:i,zmax:a}){const r=n.clientWidth||600,c=n.clientHeight||380,m=new t.Scene;m.background=new t.Color(790552);let d=1e9,u=1e9,f=1e9,g=-1e9,p=-1e9,h=-1e9;for(let b=0;b<e.length;b+=6){const k=e[b],L=e[b+1],q=e[b+2],U=e[b+3],D=e[b+4],M=e[b+5];k<d&&(d=k),k>g&&(g=k),L<u&&(u=L),L>p&&(p=L),q<f&&(f=q),q>h&&(h=q),U<d&&(d=U),U>g&&(g=U),D<u&&(u=D),D>p&&(p=D),M<f&&(f=M),M>h&&(h=M)}const $=a||h,E=(d+g)/2,w=(u+p)/2,X=(f+h)/2,B=Math.max(g-d,p-u,1),v=new t.GridHelper(B,Math.max(4,Math.round(B/10)),2767428,1713456);v.position.set(E,f,w),m.add(v);const A=new Float32Array(e.length*2),V=new Float32Array(e.length*2);new t.Color;for(let b=0;b<e.length;b+=6)for(let k=0;k<2;k++){const L=b/6*2+k,q=e[b+k*3],U=e[b+k*3+1],D=e[b+k*3+2];A[L*3]=q,A[L*3+1]=D,A[L*3+2]=U;const M=be(t,D,$);V[L*3]=M.r,V[L*3+1]=M.g,V[L*3+2]=M.b}const Q=new t.BufferGeometry;Q.setAttribute("position",new t.BufferAttribute(A,3)),Q.setAttribute("color",new t.BufferAttribute(V,3));const Et=new t.LineBasicMaterial({vertexColors:!0,linewidth:1}),Kt=new t.LineSegments(Q,Et);m.add(Kt);const J=new t.PerspectiveCamera(50,r/c,.1,B*8);J.position.set(E+B*.9,X+B*.85,w+B*.7);const x=new t.WebGLRenderer({antialias:!0,alpha:!0,preserveDrawingBuffer:!0});x.setPixelRatio(Math.min(2,window.devicePixelRatio||1)),x.setSize(r,c),n.appendChild(x.domElement);const O=new s(J,x.domElement);O.target.set(E,X,w),O.enableDamping=!0,O.dampingFactor=.08,O.touches={ONE:t.TOUCH.ROTATE,TWO:t.TOUCH.DOLLY_PAN},O.update();let kt=0;const Ct=()=>{kt=requestAnimationFrame(Ct),O.update(),x.render(m,J)};Ct();const Nt=()=>{const b=n.clientWidth||r,k=n.clientHeight||c;J.aspect=b/k,J.updateProjectionMatrix(),x.setSize(b,k)};window.addEventListener("resize",Nt);const jt={segs:Math.round(e.length/6),layers:o,slicer:i,zmax:a,bbox:{x:[d,g],y:[u,p],z:[f,h]}};return{scene:m,close:()=>{cancelAnimationFrame(kt),window.removeEventListener("resize",Nt),O.dispose(),Q.dispose(),Et.dispose(),v.geometry&&v.geometry.dispose(),v.material&&v.material.dispose(),x.dispose(),x.domElement.parentNode&&x.domElement.parentNode.removeChild(x.domElement)},info:jt}}async function we({base:t,gcodePath:s,gcodeName:n,el:e,onStatus:o},i){o(`downloading ${n}…`);let a=await i(t,s);if(a==null)throw new Error("could not download the gcode from the printer");const r=a.length;o(`parsing ${(r/1048576).toFixed(1)} MB…`),await new Promise(w=>requestAnimationFrame(()=>w()));const{segs:c,layers:m,slicer:d,zmax:u}=ge(a),f=ve(c,he);a=null,o("loading 3D engine…");const g=await Lt(()=>import("./three.module-Dljb2UHm.js"),[],import.meta.url),{OrbitControls:p}=await Lt(async()=>{const{OrbitControls:w}=await import("./OrbitControls-Hq_oNYPB.js");return{OrbitControls:w}},__vite__mapDeps([0,1]),import.meta.url),h=document.createElement("canvas");if(!(h.getContext("webgl2")||h.getContext("webgl")))throw new Error("this device can not run WebGL (3D)");o("building 3D…"),await new Promise(w=>requestAnimationFrame(()=>w()));const E=ye(g,p,e,{segs:f,layers:m,slicer:d,zmax:u});return{close:E.close,info:E.info,bytes:r,layers:m,slicer:d,zmax:u}}const $e=document.getElementById("app");let l=Yt();const K=(t,s,n)=>{const e=document.createElement(t);return s&&(e.className=s),n!=null&&(e.innerHTML=n),e},Gt={EUR:"€",USD:"$",GBP:"£",BRL:"R$",PLN:"zł",SEK:"kr",DKK:"kr",NOK:"kr",CHF:"Fr",AUD:"A$",CAD:"C$",TRY:"₺",JPY:"¥",INR:"₹"},C=t=>t==null||isNaN(t)?"—":t.toFixed(2)+" "+Se();function Se(){return Gt[(l.currency||"EUR").toUpperCase()]||"€"}const qt=t=>{if(!t)return"—";const s=Math.floor(t/3600),n=Math.round(t%3600/60);return s?`${s}h ${n}m`:`${n}m`},Ee=t=>t?new Date(t*1e3).toLocaleString():"",xt=t=>{t=Math.max(0,Math.floor(+t||0));const s=Math.floor(t/3600),n=Math.floor(t%3600/60),e=t%60,o=s?String(n).padStart(2,"0"):String(n),i=s||n?String(e).padStart(2,"0"):String(e);return s?`${s}:${o}:${i}`:`${o}:${i}`},I=t=>t===""?0:parseFloat(t);function at(t){return t?t.toFixed(0)+" mm":"—"}function dt(t){return String(t??"").replace(/[&<>"]/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[s])}function S(t,s=!0){const n=K("div","toast "+(s?"ok":"err"),t);document.body.appendChild(n),setTimeout(()=>n.remove(),2600)}function y(){Zt(l)}const et=t=>t.gcodeName;function Ut(t){return new Promise((s,n)=>{const e=new FileReader;e.onload=()=>s(e.result),e.onerror=n,e.readAsDataURL(t)})}let G="status";const j=t=>l.history.map((s,n)=>({j:s,i:n})).filter(({j:s})=>t==="gcode"?s.source==="file":s.source!=="file");function Y(t){G=t,document.querySelectorAll("[data-tab]").forEach(n=>n.classList.toggle("on",n.dataset.tab===t));const s=document.getElementById("btn-cog");s&&s.classList.toggle("on",t==="settings"),document.querySelectorAll(".tabview").forEach(n=>n.classList.toggle("on",n.id==="view-"+t)),N.clear(),(t==="history"||t==="gcode")&&zt(),t==="groups"&&yt(),t==="status"&&st(),t==="settings"&&pt()}const N=new Set;function W(){const t=l.calc,s=At(l,t.filament)||l.filaments[0],n=I(t.grams),e=n>0&&s?Vt(n,s.density):0,o=I(t.timeH)+I(t.timeMin)/60,i=Mt({grams:n,mm:e,timeH:o,filament:s,state:l}),a=document.getElementById("calc-stats");a&&(a.innerHTML=`
    <div class="stat"><div class="k">Filament</div><div class="v">${n?n.toFixed(1)+" g":e?at(e):"—"}</div></div>
    <div class="stat"><div class="k">Energy</div><div class="v">${i.kwh.toFixed(3)} kWh</div></div>
    <div class="stat"><div class="k">Filament cost</div><div class="v">${C(i.filament)}</div></div>
    <div class="stat"><div class="k">Power cost</div><div class="v">${C(i.power)}</div></div>
    <div class="stat total"><div class="k">Total cost</div><div class="v big">${C(i.total)}</div></div>`)}function Wt(){const t=l.calc;At(l,t.filament)||l.filaments[0];const s=document.getElementById("calc");s.innerHTML=`
    <div class="card">
      <div class="row">
        <label>Material
          <select id="f-sel">${l.filaments.map(o=>`<option ${o.name===t.filament?"selected":""}>${o.name}</option>`).join("")}</select>
        </label>
      </div>
      <div class="row three">
        <label>Grams<input type="number" id="f-grams" min="0" step="any" value="${t.grams||""}"></label>
        <label>Time (h)<input type="number" id="f-h" min="0" step="any" value="${t.timeH||""}"></label>
        <label>Time (min)<input type="number" id="f-m" min="0" step="any" value="${t.timeMin||""}"></label>
      </div>
      <div class="grid" id="calc-stats"></div>
    </div>`,W();const n=(o,i)=>{const a=document.getElementById(o);a&&(a.oninput=r=>i(r.target.value))};n("f-sel",o=>{t.filament=o,y(),W()}),n("f-h",o=>{t.timeH=o,y(),W()}),n("f-m",o=>{t.timeMin=o,y(),W()});const e=document.getElementById("f-grams");e.oninput=o=>{t.grams=o.target.value,y(),W()},["f-sel","f-grams","f-h","f-m"].forEach(o=>{const i=document.getElementById(o);i&&(i.onblur=()=>y()&&Wt(),i.onkeydown=a=>{a.key==="Enter"&&i.blur()})})}function vt(t){const s=ht(t.material,l);return Mt({grams:0,mm:t.materialMm,timeH:(t.timeSec||0)/3600,filament:s,state:l})}function bt(t){const s=Math.round(I(t.qty));return isFinite(s)&&s>=1?s:1}function ke(){const t=new Set;return l.history.forEach(s=>{s.group&&t.add(s.group)}),[...t]}function ut(t,s){const n=s==="gcode",e=document.getElementById(t),o=j(s);if(!o.length){e.innerHTML=`<div class="card empty">
      ${n?"<p>No gcode files imported yet.</p><p><b>Import ALL gcode files</b> pulls the <b>entire SD library</b> — every gcode with its time + filament mm — into this tab.</p>":"<p>No measured prints imported yet.</p><p><b>Import (last 50)</b> pulls the measured recent prints into this tab.</p>"}
    </div>`;return}e.innerHTML=`
    <div class="summarize">
      ${o.map(({j:i,i:a})=>Rt(i,a,n)).join("")}
    </div>`,_t(o,e)}function zt(){ut(G==="gcode"?"jobs-g":"jobs-h",G)}function yt(){const t=document.getElementById("jobs-grp");if(!t)return;const s=Ce();if(!s.length){t.innerHTML=`<div class="card empty">
      <p>No groups yet.</p>
      <p>Set a <b>grp</b> on one or more rows (History or Gcode) and every piece in a group shows up here — parts, units, filament, power and the total.</p>
    </div>`;return}t.innerHTML=`
    <div class="card aggs">
      <div class="aggs-head">Groups</div>
      ${s.map(n=>{const e=mt.has(n.name);return`
        <div class="agg">
          <button class="agg-toggle" data-grp="${dt(n.name)}" aria-expanded="${e}" title="Show/hide components">
            <span class="agg-caret">${e?"▾":"▸"}</span>
            <span class="agg-name">${n.name}</span>
            <span class="agg-sub">${n.count} part(s) · ${n.units} unit(s) · ${at(n.mm)} · ${qt(n.sec)} · ${n.grams.toFixed(0)} g</span>
          </button>
          <div class="agg-body${e?" open":""}" data-grp="${dt(n.name)}">
            <div class="job-cost agg-cost">
              <span class="chip">fil ${C(n.fil)}</span>
              <span class="chip">pow ${C(n.pow)}</span>
              <span class="chip total">Σ ${C(n.total)}</span>
            </div>
            ${n.parts.map(o=>Rt(o,0,!1)).join("")}
          </div>
        </div>`}).join("")}
    </div>`,s.forEach(n=>{const e=t.querySelector(`.agg[data-grp="${CSS.escape(n.name)}"] > .agg-body`);e&&_t(n.parts,e)}),Ne(t)}function z(){G==="groups"?yt():zt()}function _t(t,s){const n=e=>s.querySelectorAll(e);n(".job-mat").forEach(e=>{e.onchange=o=>{const i=o.target.value,a=e.dataset.nm;l.history.forEach(r=>{r.gcodeName===a&&(r.material=i)}),i?l.materialOverrides[a]=i:delete l.materialOverrides[a],y(),z(),S(i?"Material set.":"Material cleared.")}}),n(".job-grp").forEach(e=>{e.onchange=o=>{const i=e.dataset.nm;let a=o.target.value;if(a==="__new__"){const r=l.history.find(m=>m.gcodeName===i),c=prompt('Group name (e.g. "Helmet v2"):',(r&&r.gcodeName||"").slice(0,30));if(!c||!c.trim())return;a=c.trim()}l.history.forEach(r=>{r.gcodeName===i&&(r.group=a)}),y(),z(),a&&S("Grouped: "+a)}}),n(".job-qty").forEach(e=>{const o=e.dataset.nm;e.oninput=()=>{const a=l.history.find(d=>d.gcodeName===o);a&&(a.qty=e.value);const r=bt(a);ht(a.material,l);const c=vt(a),m=e.closest(".job").querySelectorAll(".job-cost .chip");m.length&&(m[0].textContent="fil "+C(c.filament),m[1].textContent="pow "+C(c.power),m[2].textContent="Σ "+C(c.total)+(r>1?` (${r}× → ${C(c.total/r)}/u)`:""))};const i=()=>{l.history.forEach(a=>{a.gcodeName===o&&(a.qty=e.value)}),y(),z()};e.onblur=i,e.onkeydown=a=>{a.key==="Enter"&&e.blur()}}),n(".job-del").forEach(e=>{e.onclick=()=>{const o=e.dataset.nm,i=l.history.find(a=>a.gcodeName===o);i&&$t([i])}}),n(".job-img").forEach(e=>{e.onclick=()=>{const o=l.history.find(i=>i.gcodeName===e.dataset.nm);o&&De(o)}}),n(".sel-box").forEach(e=>{e.onchange=()=>{e.checked?N.add(e.dataset.nm):N.delete(e.dataset.nm),wt(t)}}),n(".job-playbtn").forEach(e=>{e.onclick=()=>{if(P)return;const o=e.dataset.nm,i=l.history.find(a=>a.gcodeName===o);i&&Te([i])}})}function Rt(t,s,n){const e=ht(t.material,l),o=vt(t),i=bt(t),a=t.thumb?`<img src="${t.thumb}" alt="">`:t.thumbUrl?`<img loading="lazy" src="${t.thumbUrl}" data-lazy>`:"",r=e?e.name:l.filaments.some(g=>g.name===t.material)?t.material:"",c=l.filaments.map(g=>`<option value="${g.name}" ${g.name===r?"selected":""}>${g.name}</option>`).join(""),d=ke().map(g=>`<option value="${g}" ${t.group===g?"selected":""}>${g}</option>`).join(""),u=N.has(t.gcodeName),f=t.gcodeName;return`
  <div class="job ${e?"":"nofil"}">
    <div class="job-left">
      <div class="job-img" data-nm="${f}" title="Tap for 3D">${a}</div>
      <div class="job-actions">
        ${n?`<input type="checkbox" class="sel-box" data-nm="${f}" ${u?"checked":""} title="Select for delete">`:""}
        <button class="job-playbtn" data-nm="${f}" title="${P?"Printer is busy":"Send to printer"}" ${P?"disabled":""}>▶</button>
      </div>
    </div>
    <div class="job-meta">
      <div class="job-name" title="${f}">${f}</div>
      <div class="job-sub">${Ee(t.start)} · ${qt(t.timeSec)} · ${at(t.materialMm)}</div>
      <div class="job-matrow">
        <label class="jcell" title="Material override">
          <span class="fk">mat</span>
          <select class="job-mat" data-nm="${f}" aria-label="Material">
            <option value="" ${r===""?"selected":""}>material…</option>
            ${c}
          </select>
        </label>
        <label class="jcell" title="Group">
          <span class="fk">grp</span>
          <select class="job-grp" data-nm="${f}" aria-label="Group">
            <option value="" ${t.group?"":"selected"}>——</option>
            ${d}
            <option value="__new__">＋ new group…</option>
          </select>
        </label>
        <label class="jcell" title="Copies — cost per unit divides by this">
          <span class="fk">qnt</span>
          <input type="number" min="1" step="1" class="job-qty" data-nm="${f}" value="${i===1?"":i}" ${i>1?"":'placeholder="1"'}>
        </label>
      </div>
      <div class="job-cost">
        <span class="chip">fil ${C(o.filament)}</span>
        <span class="chip">pow ${C(o.power)}</span>
        <span class="chip total">Σ ${C(o.total)}${i>1?` <small>(${i}× → ${C(o.total/i)}/u)</small>`:""}</span>
        <button class="job-del" data-nm="${f}" title="Delete…">✕</button>
      </div>
    </div>
  </div>`}function wt(t){const s=document.getElementById("sel-count"),n=document.getElementById("btn-del-sel"),e=document.getElementById("sel-all");if(s&&(s.textContent=N.size),n&&(n.disabled=N.size===0,n.textContent=`Delete selected (${N.size})`),e&&t){const o=t.length;e.checked=o>0&&t.every(({j:i})=>N.has(i.gcodeName))}}function Ce(){const t={};l.history.forEach(n=>{if(!n.group)return;const e=t[n.group]||(t[n.group]={name:n.group,count:0,mm:0,sec:0,grams:0,fil:0,pow:0,units:0,parts:[]});e.count++,e.mm+=n.materialMm||0,e.sec+=n.timeSec||0,e.units+=bt(n);const o=vt(n);e.grams+=o.grams||0,e.fil+=o.filament,e.pow+=o.power,e.parts.push(n)});const s=Object.values(t).map(n=>({...n,total:n.fil+n.pow}));return s.sort((n,e)=>n.name.localeCompare(e.name)),s}const mt=new Set;function Ne(t){t.querySelectorAll(".agg-toggle").forEach(s=>{s.onclick=()=>{const n=s.dataset.grp,e=s.nextElementSibling;if(!e)return;const o=e.classList.toggle("open");o?mt.add(n):mt.delete(n),s.setAttribute("aria-expanded",o);const i=s.querySelector(".agg-caret");i&&(i.textContent=o?"▾":"▸")}})}let T=null,P=!1,nt=0;const Pe={1:"Printing"};function st(){xe()}function Le(t){if(t==null)return"—";const s=+t;return Math.round(s*100)/100+"%"}function xe(){P=!!(T&&T.state===1);const t=document.getElementById("status");if(!t)return;if(!nt||!T){t.innerHTML=`<div class="card status-card notconn"><div class="status-head">
      <span class="status-badge bad"></span><span class="status-state notconn">Not connected.</span></div>
      <p class="hint">The printer's socket (${dt(l.printerUrl||"")}) won't open. On the printer's LAN it shows live — tap the pill up top to re-check.</p></div>`;return}const s=T||{},n=P,e=(s.printFileName||"").split("/").pop()||"";let o=null;if(e){const a=l.history.find(r=>r.gcodeName===e)||l.history.find(r=>(r.filename||"").split("/").pop()===e);a&&a.thumb&&(o=a.thumb)}if(!o){const a=l.history.slice().sort((r,c)=>(r.start||0)-(c.start||0)).pop();a&&a.thumb&&(o=a.thumb)}const i=Math.round(Math.min(100,Math.max(0,Number(s.printProgress)||0)));t.innerHTML=`
    <div class="card status-card ${n?"printing":"idle"}">
      <div class="status-head">
        <span class="status-badge ${n?"bad":"busy"}"></span>
        <span class="status-state ${n?"printing":"idle"}">${n?Pe[1]:"idle"}</span>
        <span class="status-updated">· updated ${new Date(nt).toLocaleTimeString()}</span>
      </div>
      ${n&&o?`<img class="status-img" src="${o}" alt="current print">`:""}
      ${n?`<div class="status-name" title="${e}">${e||"…"}</div>`:""}
      ${n?`<div class="stat-progress"><i style="width:${i}%"></i></div>`:""}
      ${n?`<div class="stat-rows">
        <div class="stat"><div class="k">time</div><div class="v">${i}%</div></div>
        <div class="stat"><div class="k">nozzle</div><div class="v">${s.nozzleTemp!=null?Math.round(+s.nozzleTemp):"—"} °C</div></div>
        <div class="stat"><div class="k">bed</div><div class="v">${s.bedTemp0!=null?Math.round(+s.bedTemp0):"—"} °C</div></div>
        <div class="stat"><div class="k">part fan</div><div class="v">${Le(s.modelFanPct)}</div></div>
        <div class="stat"><div class="k">elapsed</div><div class="v">${xt(+s.printJobTime||0)}</div></div>
        <div class="stat"><div class="k">time to finish</div><div class="v">${xt(+s.printLeftTime||0)}</div></div>
      </div>`:""}
      ${n?"":`<div class="status-idle-hint">
        Printer is idle. Hit <b>▶</b> on a Gcode or History item to send it to the printer.
      </div>`}
    </div>`}async function Te(t,s){if(t=(t||[]).filter(o=>o&&(o.delPath||o.filename)),!t.length){S("No printable path for that item.",!1);return}const n=t.length>1?`Start a REAL print of ${t.length} part(s)? They'll print one after another.`:`Start a REAL print of "${t[0].gcodeName}"?`;if(!confirm(n))return;const e=t[0];try{await ce(l.printerUrl,e.delPath||e.filename)}catch(o){S("Print start failed: "+(o.message||o),!1)}setTimeout(()=>{Ht()},1500)}async function Ht(){if(!l.printerUrl){T=null,P=!1,_=!1,R(),st();return}const t=++lt;let s=!1;try{const n=await le(l.printerUrl);if(t!==lt)return;T=n,nt=Date.now(),s=!0}catch{if(t!==lt)return;T=null,nt=Date.now()}_=s,R(),P=!!(T&&T.state===1),s&&P?F("printing","● printing","Printer is busy — a print is running."):s?F("ok","● printer","Connected — live status, Import, 3D and delete-from-SD work."):F("bad","○ printer","Printer not reachable — check you’re on its LAN."),Jt(),st()}let lt=0;function Ae(){if(!l.printerUrl){T=null,P=!1,st(),Jt();return}Ht()}function Me(){window.__statusPoll||(window.__statusPoll=setInterval(()=>{Ae()},5e3))}function $t(t){if(!t.length)return;const s=t.filter(a=>a.delPath||a.filename),n=K("div","v3d-modal on");n.id="del-modal",n.innerHTML=`
    <div class="del-card">
      <div class="del-head"><b>Delete ${t.length} file${t.length>1?"s":""}</b>
        <button class="v3d-x" title="Cancel">✕</button></div>
      <div class="del-body">
        <p class="hint">Pick how to delete:</p>
        <div class="del-list">
          ${t.slice(0,40).map(a=>`<div title="${a.gcodeName}">${a.gcodeName}</div>`).join("")}
          ${t.length>40?`<div>… and ${t.length-40} more</div>`:""}
        </div>
        <div class="del-opt">
          <button data-mode="list" class="picked">Remove from list only<small>File stays on the Ender 3 SD.</small></button>
          ${s.length?`<button data-mode="sd">Also delete from SD<small>Permanently erases ${s.length} file${s.length>1?"s":""} from the printer.</small></button>`:""}
        </div>
        ${s.length?'<p class="del-note">“Also delete from SD” is permanent — the file is gone from the printer, not just this list.</p>':""}
      </div>
    </div>`,document.body.appendChild(n);const e=()=>n.remove();n.querySelector(".v3d-x").onclick=e,n.onclick=a=>{a.target===n&&e()};const o=async a=>{e();const r=new Set(t.map(p=>p.gcodeName));if(l.history=l.history.filter(p=>!r.has(p.gcodeName)),N.clear(),y(),z(),wt(j(G)),!a){S(`Removed ${r.size} from the list (SD untouched).`);return}const c=s.length,m=performance.now(),d=K("div","toast ok");d.id="delprog",document.body.appendChild(d);for(let p=0;p<c;p++){const h=s[p],$=h.delPath||h.filename,E=(h.gcodeName||$).split("/").pop();d.textContent=`Erasing ${p+1}/${c}… ${E}`;try{await re(l.printerUrl,$)}catch{}await new Promise(w=>setTimeout(w,250))}d.remove();const u=new Set;let f=null;try{const{files:p}=await Ft(l.printerUrl,{});f=p}catch{f=null}if(f){const p=new Set(f.map(h=>h.gcodeName));for(const h of s)p.has(h.gcodeName)&&u.add(h.gcodeName)}const g=((performance.now()-m)/1e3).toFixed(0);if(u.size){const p=s.filter(E=>u.has(E.gcodeName)),h=K("div","toast err del-retry");document.body.appendChild(h),h.textContent=`Still on the SD: ${p.length}/${c} — `;const $=K("button","re","Re-erase");$.onclick=()=>{h.remove(),$t(p)},h.appendChild($),setTimeout(()=>h.remove(),9e3)}else S(`Erased ${c} from the SD in ${g}s.`,!0)};n.querySelector('[data-mode="list"]').onclick=()=>o(!1);const i=n.querySelector('[data-mode="sd"]');i&&(i.onclick=()=>{confirm("Erase "+s.length+" file(s) from the Ender 3 SD? This is permanent.")&&o(!0)})}let ot=0,_=!1,Z=!1;function R(){const t=document.getElementById("btn-import"),s=document.getElementById("btn-importall"),n=_&&!Z;t&&(t.disabled=!n),s&&(s.disabled=!n)}function F(t,s,n){const e=document.getElementById("net-pill");e&&(e.className="net-pill "+t,e.textContent=s,e.title=n)}function Jt(){document.querySelectorAll(".job-playbtn").forEach(t=>{t.disabled!==P&&(t.disabled=P,t.title=P?"Printer is busy":"Send to printer")})}async function H(){const t=l.printerUrl||"";let s=!1;if(t)try{s=await ae(t)}catch{s=!1}++ot===ot&&(_=s,R(),s?F("ok","● printer","Connected — Import, 3D and delete-from-SD work."):F("bad","○ printer","Printer not reachable. On the printer's LAN (http://192.168.1.104:8099/) the green dot means the WebSocket opens — Import, 3D and delete-from-SD need it."))}function pt(){const t=document.getElementById("settings");t.innerHTML=`
    <div class="card">
      <div class="row">
        <label>Printer URL
          <input id="s-printer" value="${l.printerUrl}">
        </label>
      </div>
      <div class="row">
        <button id="btn-getthumbs" class="primary">Get missing thumbnails (save locally)</button>
        <span class="hint" id="getthumbs-status">Fetches every missing printer thumbnail and stores it in this device (data URLs in local storage), so images show offline and anywhere. 404 prints just stay without an image.</span>
      </div>
      <div class="row two">
        <label>€ / kWh<input type="number" step="any" min="0" id="s-kwh" value="${l.pricePerKwh}"></label>
        <label>Printer power (W)<input type="number" step="any" min="0" id="s-w" value="${l.powerWatts}"></label>
      </div>
      <div class="row two">
        <label>Currency
          <select id="s-cur">
            ${Object.entries(Gt).map(([i,a])=>`<option value="${i}" ${l.currency===i?"selected":""}>${i} — ${a}</option>`).join("")}
          </select>
        </label>
        <label class="cur-hint"><span class="hint">Changes the symbol everywhere (calc, history, gcode).</span></label>
      </div>
      <p class="hint">Phone must be on the printer's LAN. <b>History</b> = measured recent prints (last 50). <b>Gcode</b> = the whole SD library. One row per gcode — ✕ deletes (list only, or also from SD), × sets copies (cost/unit).</p>
      <div class="row">
        <label>Imported data
          <button id="btn-clear" class="danger">Clear imported data</button>
        </label>
        <span class="hint">Removes every imported print (History + Gcode) and its material overrides. Your filaments, prices, currency and printer URL stay.</span>
      </div>
    </div>
    <div class="card mats">
      <div class="row"><b>Filaments</b> <span class="hint">(name · €/kg · density g/cm³)</span></div>
      ${l.filaments.map((i,a)=>`
        <div class="mrow">
          <input data-m="n" data-i="${a}" value="${i.name}">
          <input type="number" step="any" data-m="p" data-i="${a}" value="${i.price}">
          <input type="number" step="any" data-m="d" data-i="${a}" value="${i.density}">
          <button data-delf="${a}" class="iconbtn">✕</button>
        </div>`).join("")}
      <button id="add-mat" class="ghost">+ add material</button>
    </div>`;const s=(i,a)=>{const r=document.querySelector(i);r&&(r.oninput=c=>{l[a]=c.target.value,y()})};s("#s-printer","printerUrl"),s("#s-kwh","pricePerKwh"),l.pricePerKwh=I(document.getElementById("s-kwh").value),s("#s-w","powerWatts"),l.powerWatts=I(document.getElementById("s-w").value);const n=document.getElementById("s-cur");n.onchange=i=>{l.currency=i.target.value,y(),W(),ut("jobs-h","history"),ut("jobs-g","gcode"),G==="groups"&&yt()};const e=document.getElementById("btn-getthumbs");e&&(e.onclick=async()=>{e.disabled=!0,e.textContent="Fetching from the printer…";const i=document.getElementById("getthumbs-status");i&&(i.textContent="Fetching…");let a=0;try{a=await St()}catch{}e.disabled=!1,e.textContent="Get missing thumbnails (save locally)";const r=l.history.filter(c=>c.thumb).length;S(`Thumbnails saved: ${a}. (${r}/${l.history.length} now have an image.)`,a>0||r>0),i&&(i.textContent=(a?`Saved ${a}. `:"Nothing new (all missing prints are 404 on the printer, or it’s not reachable right now). ")+"The bytes are in this device — they show offline and anywhere.")});const o=document.getElementById("btn-clear");o&&(o.onclick=()=>{const i=l.history.length;if(!i){S("Nothing imported to clear.");return}confirm("Clear all "+i+" imported print(s) and their material overrides? Settings, filaments, currency and printer URL are kept.")&&(l.history=[],l.materialOverrides={},y(),z(),S("Imported data cleared."))}),document.querySelectorAll("[data-m]").forEach(i=>i.oninput=a=>{const r=+i.dataset.i,c=i.dataset.m;c==="n"&&(l.filaments[r].name=a.target.value),c==="p"&&(l.filaments[r].price=I(a.target.value)),c==="d"&&(l.filaments[r].density=I(a.target.value)),y()}),document.querySelectorAll("[data-delf]").forEach(i=>i.onclick=()=>{l.filaments.splice(+i.dataset.delf,1),y(),pt()}),document.getElementById("add-mat").onclick=()=>{l.filaments.push({name:"New",price:20,density:1.24}),y(),pt()}}function Ie(t){const s=String(t).replace(/\.gcode$/i,"");let n=s.match(/(\d+)h(\d+)m/);return n?+n[1]*3600+ +n[2]*60:(n=s.match(/(\d+)m(\d+)s/),n?+n[1]*60+ +n[2]:(n=s.match(/(\d+)m$/),n?+n[1]*60:0))}let tt=null;function Be(){const t=l.printerBase;if(t)return t;try{return it(l.printerUrl)}catch{return"http://"+(se(l.printerUrl)||l.printerUrl).replace(/:\d+$/,"")}}function Oe(){let t=document.getElementById("v3d-modal");if(t)return t;t=document.createElement("div"),t.id="v3d-modal",t.className="v3d-modal",t.innerHTML=`
    <div class="v3d-card">
      <div class="v3d-head">
        <span class="v3d-title"></span>
        <button class="v3d-x" title="Close">✕</button>
      </div>
      <div class="v3d-scene"></div>
      <div class="v3d-info"></div>
    </div>`,document.body.appendChild(t);const s=t.querySelector(".v3d-x");return s.onclick=ft,t.onclick=n=>{n.target===t&&ft()},t}function ft(){const t=document.getElementById("v3d-modal");if(t&&(t.classList.remove("on"),setTimeout(()=>t&&t.remove(),250),tt)){try{tt()}catch{}tt=null}}async function De(t,s){if(!t)return;const n=Oe(),e=n.querySelector(".v3d-title"),o=n.querySelector(".v3d-scene"),i=n.querySelector(".v3d-info");e.textContent=t.gcodeName,i.textContent="Opening… (downloading gcode from the printer)",n.classList.add("on");const a=Be();try{const r=await we({base:a,gcodePath:t.filename||t.gcodeName,gcodeName:t.gcodeName,el:o,onStatus:d=>{i.textContent=d}},ie);tt=r.close,i.innerHTML=`
      <div class="v3d-stat">Z height</div>
      <div class="v3d-stat">segments</div>
      <div class="v3d-stat">layers</div>
      <div class="v3d-stat">slicer</div>
      <div class="v3d-sub">${at(t.materialMm)} filament · drag to orbit, pinch to zoom</div>`;const c=r.info,m=i.querySelectorAll(".v3d-stat");m[0].textContent=Math.round(c.bbox.z[1]-c.bbox.z[0])+" mm",m[1].textContent=c.segs.toLocaleString(),m[2].textContent=c.layers||"—",m[3].textContent=c.slicer||"—"}catch(r){i.textContent="3D failed: "+(r.message||r),setTimeout(ft,2200)}}let ct=!1;async function St(){if(ct)return 0;const t=l.printerBase||(l.printerUrl?it(l.printerUrl):null);if(!t)return 0;const s=l.history.filter(e=>!e.thumb&&e.thumbUrl&&e.filename);if(!s.length)return 0;ct=!0;let n=0;for(const e of s){const o=await Ot(t,e.filename);o&&(e.thumb=await Ut(o),n++)}return ct=!1,n&&(y(),z()),n}async function Fe(t,s){const n=l.materialOverrides[t.gcodeName];if(t.material=n||It(t.gcodeName),!t.thumb&&t.thumbUrl){const e=await Ot(s,t.filename);e&&(t.thumb=await Ut(e))}}async function Ge(){const t=document.getElementById("btn-import"),s=document.getElementById("import-status-h");if(!_){S("Printer not reachable — check you're on its LAN.",!1),H();return}ot=0,F("busy","… printer","Contacting the printer…"),Z=!0,R(),t.disabled=!0;try{const{base:n,jobs:e}=await ue(l.printerUrl,{onProgress:c=>s.textContent="… "+c.step});s.textContent=`got ${e.length} jobs — fetching thumbnails…`;let o=0;for(const c of e)await Fe(c,n);const i=new Map;l.history.forEach(c=>i.set(et(c),c));let a=0;for(const c of e){const m=et(c);if(!i.has(m))i.set(m,c),a++;else{const d=i.get(m);!d.timeSec&&c.timeSec&&(d.timeSec=c.timeSec),!d.thumb&&c.thumb&&(d.thumb=c.thumb)}}l.history=[...i.values()].sort((c,m)=>m.start-c.start),l.printerBase=n;const r=await St();s.textContent=`imported +${a} new · ${r} thumb(s) saved (list ${l.history.length})`,S(`+${a} new — list ${l.history.length}.`),Y("history")}catch(n){s.textContent="failed: "+(n.message||n),S("Import failed: "+(n.message||n),!1)}finally{Z=!1,H()}}async function qe(){const t=document.getElementById("btn-importall"),s=document.getElementById("import-status-g");if(!_){S("Printer not reachable — check you're on its LAN.",!1),H();return}ot=0,F("busy","… printer","Contacting the printer…"),Z=!0,R(),t.disabled=!0;try{const{base:n,files:e}=await Ft(l.printerUrl,{onProgress:r=>s.textContent="… "+r.step});s.textContent=`got ${e.length} gcode files…`,l.printerBase=n;const o=new Set(l.history.map(et));let i=0;for(const r of e)o.has(et(r))||(r.source="file",r.timeSec=r.timeSec||Ie(r.gcodeName),r.material=l.materialOverrides[r.gcodeName]||It(r.gcodeName),l.history.push(r),i++);l.history.sort((r,c)=>c.start-r.start);const a=await St();y(),s.textContent=`imported +${i} gcode · ${a} thumb(s) saved (tab ${j("gcode").length})`,S(`+${i} gcode files.`),Y("gcode")}catch(n){s.textContent="failed: "+(n.message||n),S("Import all failed: "+(n.message||n),!1)}finally{Z=!1,H()}}function Ue(){$e.innerHTML=`
    <header class="top">
      <div class="top-row">
        <div class="brand">
          <img class="brand-ic" src="icon-192.png" alt="" width="28" height="28">
          <h1>PrintDock 3KE</h1>
        </div>
        <div class="top-actions">
          <span id="net-pill" class="net-pill" title="">…</span>
          <button id="btn-cog" class="cog" title="Settings" aria-label="Settings">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M19.4 13.5c0-.32.02-.64-.02-.94l1.8-1.15c.15-.09.21-.25.18-.43a10 10 0 01-.32-.94.68.68 0 01-.15-.16l-2.12-.86a.66.66 0 01-.44-.1l-1.13-1.95a.62.62 0 01-.44-.27h-1.21a.62.62 0 01-.44-.14l-1.13-1.95a.6.6 0 01-.44-.27h-1.03a.62.62 0 01-.44.14l-1.13 1.95a.62.62 0 01-.44.14H9.02a.62.62 0 01-.44.14l-1.13-1.95a.6.6 0 01-.44-.14H6.02a.6.6 0 01-.44.14L4.45 7.98a.66.66 0 01-.44.1L1.89 8.94c-.15.09-.21.25-.18.43l.02.03a10 10 0 01.32.94.68.68 0 01.15.16l2.12.86a.66.66 0 01.44.1l1.13 1.95a.62.62 0 01.44.27h.9a.62.62 0 01.44-.14l1.13 1.95a.62.62 0 01.44.27h.44l-1.13 1.95a.62.62 0 01-.44.27H7.6a.62.62 0 01-.44-.14l-2.12-.86a.68.68 0 01-.15-.16 10 10 0 01-.32-.94c-.03-.18-.18-.26-.36-.2l-.35.06a10 10 0 010 1.96c.12 0 .22.08.36.2l2.12.86a.66.66 0 01.44.1l1.13 1.95a.62.62 0 01.44.27h.9a.62.62 0 01.44-.14l1.13-1.95a.62.62 0 01.44-.27h.44a.62.62 0 01.44.14l1.13 1.95a.62.62 0 01.44.14h.44a.62.62 0 01.44-.14l1.13-1.95a.62.62 0 01.44-.14l2.12.86a.68.68 0 01.15.16 10 10 0 01.32.94c.03.18.18.26.36.2l.35-.06a10 10 0 010-1.96zM12 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/></svg>
          </button>
        </div>
      </div>
      <nav>
        <button data-tab="status">Status</button>
        <button data-tab="history">History</button>
        <button data-tab="gcode">Gcode</button>
        <button data-tab="groups">Groups</button>
        <button data-tab="calc">Calc</button>
      </nav>
    </header>
    <main>
      <section id="view-status" class="tabview"><div id="status"></div></section>
      <section id="view-calc" class="tabview"><div id="calc"></div></section>
      <section id="view-history" class="tabview">
        <div class="bar">
          <button id="btn-import" class="primary">⟳ Import (last 50)</button>
          <span id="import-status-h" class="hint"></span>
        </div>
        <div id="jobs-h"></div>
      </section>
      <section id="view-groups" class="tabview"><div id="jobs-grp"></div></section>
      <section id="view-gcode" class="tabview">
        <div class="bar">
          <button id="btn-importall" class="primary">Import ALL gcode files</button>
          <span id="import-status-g" class="hint"></span>
        </div>
        <div class="sel-bar">
          <label class="sel-all"><input type="checkbox" id="sel-all" aria-label="Select all"> select all</label>
          <span class="cnt" id="sel-count">0</span>
          <button id="btn-del-sel" class="danger" disabled>Delete selected (0)</button>
        </div>
        <div id="jobs-g"></div>
      </section>
      <section id="view-settings" class="tabview"><div id="settings"></div></section>
    </main>
  `,document.querySelectorAll("[data-tab]").forEach(n=>n.onclick=()=>Y(n.dataset.tab)),document.getElementById("btn-cog").onclick=()=>{Y(G==="settings"?"calc":"settings")},document.getElementById("btn-import").onclick=Ge,document.getElementById("btn-importall").onclick=qe;const t=document.getElementById("sel-all");t.onchange=()=>{const n=j("gcode");t.checked?n.forEach(({j:e})=>N.add(e.gcodeName)):n.forEach(({j:e})=>N.delete(e.gcodeName)),document.querySelectorAll(".sel-box").forEach(e=>{e.checked=N.has(e.dataset.nm)}),wt(n)},document.getElementById("btn-del-sel").onclick=()=>{const n=j("gcode").filter(({j:e})=>N.has(e.gcodeName)).map(({j:e})=>e);n.length&&$t(n)},Wt(),R(),H();const s=document.getElementById("net-pill");s&&(s.onclick=()=>{s.classList.add("busy"),s.textContent="… ",H()})}window.addEventListener("load",()=>{document.querySelectorAll("img[data-lazy]").forEach(t=>{t.addEventListener("load",()=>{},{once:!0})})});Ue();Y("status");Me();"serviceWorker"in navigator&&navigator.serviceWorker.register("sw.js").catch(console.warn);
