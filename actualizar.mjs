// Baja alturas (INA), lluvia y clima (Open-Meteo), ajusta el modelo y escribe data.json
const EST={concepcion:81,concordia:79,colon:80,sgabajo:78,libres:72,caseros:74,santotome:68,soberbio:61,sanjavier:65,boca:84};
const ZONAS={alta:[[-27.8,-50.3],[-27.1,-52.6],[-27.6,-52.3],[-28.3,-52.4]],media:[[-28.3,-54.3],[-29.7,-53.8],[-29.8,-55.8]],baja:[[-29.75,-57.1],[-31.4,-58.0]]};
const DIAS=15,TZ="America%2FArgentina%2FBuenos_Aires";
const add=(d,n)=>new Date(Date.parse(d+"T12:00:00Z")+n*864e5).toISOString().slice(0,10);
const json=async u=>{for(let i=0;;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw new Error(r.status+" "+u);return await r.json()}catch(e){if(i>=2)throw e;await new Promise(z=>setTimeout(z,15000))}}};
function resolver(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}const w=Array(n);for(let i=n-1;i>=0;i--){let s=b[i];for(let c=i+1;c<n;c++)s-=A[i][c]*w[c];w[i]=s/A[i][i]}return w}
function ajustar(rows){const n=rows[0].x.length,A=[...Array(n)].map(()=>Array(n).fill(0)),b=Array(n).fill(0);for(const r of rows)for(let i=0;i<n;i++){b[i]+=r.x[i]*r.y;for(let j=0;j<n;j++)A[i][j]+=r.x[i]*r.x[j]}for(let i=1;i<n;i++)A[i][i]+=1;return resolver(A,b)}
const punto=(w,x)=>w.reduce((s,v,i)=>s+v*x[i],0);

export async function generar(){
 const ahora=new Date(),hoy=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(ahora);
 const S={};let ultima;
 for(const [k,id] of Object.entries(EST)){
  const j=await json(`https://alerta.ina.gob.ar/a5/getObservaciones?tipo=puntual&series_id=${id}&timestart=2012-01-01&timeend=${add(hoy,1)}&format=json`);
  const a=Array.isArray(j)?j:(j.observaciones||j.data||[]);const d={};
  for(const o of a){const f=o.timestart.slice(0,10);(d[f]=d[f]||[]).push(+o.valor)}
  S[k]={};for(const f in d)S[k][f]=d[f].reduce((p,q)=>p+q,0)/d[f].length;
  if(k=="concepcion"){const u=a.reduce((p,q)=>q.timestart>p.timestart?q:p);ultima={fecha:u.timestart.slice(0,10),valor:+u.valor}}
 }
 if(ultima.fecha<add(hoy,-3))throw new Error("La última altura de Concepción es vieja: "+ultima.fecha);
 const t0=ultima.fecha;
 for(const k in EST)for(let i=2;i>=0;i--){const f=add(t0,-i);if(S[k][f]==null)for(let n=1;n<=3;n++){const v=S[k][add(f,-n)];if(v!=null){S[k][f]=v;break}}}
 const pts=Object.values(ZONAS).flat(),la=pts.map(p=>p[0]).join(),lo=pts.map(p=>p[1]).join();
 // El historial de lluvia pesa mucho en la cuota de Open-Meteo: se guarda y se baja una vez por semana
 const fs=typeof process!="undefined"?await import("node:fs"):null;
 let hist;try{hist=JSON.parse(fs.readFileSync("hist.json","utf8"))}catch(e){}
 if(!hist){hist=await json(`https://archive-api.open-meteo.com/v1/archive?latitude=${la}&longitude=${lo}&start_date=2012-01-01&end_date=${add(hoy,-7)}&daily=precipitation_sum&timezone=${TZ}`);fs?.writeFileSync("hist.json",JSON.stringify(hist))}
 const prev=await json(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&daily=precipitation_sum&past_days=14&forecast_days=16&timezone=${TZ}`);
 const R=pts.map((_,i)=>{const m={};for(const src of [hist[i],prev[i]])src.daily.time.forEach((d,n)=>{const v=src.daily.precipitation_sum[n];if(v!=null&&(src===hist[i]||!(d in m)))m[d]=v});return m});
 const idx={};let k=0;for(const z in ZONAS)idx[z]=ZONAS[z].map(()=>k++);
 const lluvia=(z,a,b,d)=>{let s=0;for(let i=a;i<=b;i++){const f=add(d,i);let t=0,c=0;for(const n of idx[z]){const v=R[n][f];if(v!=null){t+=v;c++}}if(!c)return null;s+=t/c}return s};
 const rasgos=(d,h)=>{const x=[1];for(const e in EST){const a=S[e][d],b=S[e][add(d,-2)];if(a==null||b==null)return null;x.push(a,a-b)}for(const z in ZONAS)for(const [a,b] of [[-2,0],[-6,-3],[-14,-7],[-29,-15],[1,h]]){const v=lluvia(z,a,b,d);if(v==null)return null;x.push(v/100)}return x};
 const fechas=Object.keys(S.concepcion).sort(),rio=[];
 for(let h=1;h<=DIAS+1;h++){
  const rows=[];for(const d of fechas){const f=add(d,h),y=S.concepcion[f];if(y==null||f>t0)continue;const x=rasgos(d,h);if(x)rows.push({d,x,y:y-S.concepcion[d]})}
  const w0=ajustar(rows.filter(r=>r.d<"2023-01-01"));
  const err=rows.filter(r=>r.d>="2023-01-01"&&S.concepcion[r.d]>=3.5).map(r=>Math.abs(punto(w0,r.x)-r.y)).sort((a,b)=>a-b);
  const x=rasgos(t0,h);if(!x)break;
  const v=S.concepcion[t0]+punto(ajustar(rows),x),e=err[Math.floor(err.length*.8)];
  rio.push({fecha:add(t0,h),v,e});
 }
 const w=await json(`https://api.open-meteo.com/v1/forecast?latitude=-32.484&longitude=-58.232&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_gusts_10m_max,weather_code,uv_index_max&forecast_days=16&timezone=${TZ}`);
 const c=w.daily,n2=v=>+v.toFixed(2),m=v=>v.toFixed(2).replace(".",",");
 const dias=c.time.map((f,i)=>{
  const r=rio.find(z=>z.fecha==f);let v,e,nota;
  if(f<=t0){v=ultima.valor;e=0;nota="Última lectura de Prefectura ("+t0.slice(8)+"/"+t0.slice(5,7)+")."}
  else if(r){v=r.v;e=r.e;nota=`Modelo: probable entre ${m(v-e)} y ${m(v+e)} m.`}
  else return null;
  return {fecha:f,max:c.temperature_2m_max[i],min:c.temperature_2m_min[i],prob:c.precipitation_probability_max[i]??0,mm:c.precipitation_sum[i]??0,rafaga:c.wind_gusts_10m_max[i],codigo:c.weather_code[i],uv:c.uv_index_max[i]??0,tormenta:c.weather_code[i]>=95,rio:n2(v),desde:n2(v-e),hasta:n2(v+e),nota}
 }).filter(z=>z&&z.max!=null);
 const actualizado=ahora.toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).replace(",","");
 return {actualizado,iso:ahora.toISOString(),auto:false,dias};
}
if(typeof process!="undefined"&&process.argv[1]?.endsWith("actualizar.mjs")){const d=await generar();d.auto=true;(await import("node:fs")).writeFileSync("data.json",JSON.stringify(d));console.log("data.json:",d.dias.length,"días")}
