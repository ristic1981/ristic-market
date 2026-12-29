let fxRates={},fxAt=0;
let technicalRequest=0, technicalSymbol="", technicalAt=0, technicalCharts=[];
const lang=localStorage.getItem("risticLanguage")==="en"?"en":"sv";
const dictionary={"MARKET DATA":"MARKNADSDATA","YOUR MARKET. YOUR WATCHLIST.":"DIN MARKNAD. DIN BEVAKNING.","Market overview":"Marknadsöversikt","Track the markets. Stay ahead of the move.":"Följ marknaderna och ligg steget före.","LAST FETCH":"SENASTE HÄMTNING","Waiting for data":"Väntar på data","↻ Refresh":"↻ Uppdatera","↻ Updating":"↻ Uppdaterar","Awaiting quote":"Väntar på kurs","MINA BEVAKNINGAR":"MINA BEVAKNINGAR","Bevakade värdepapper":"Bevakade värdepapper","PERSONAL TRACKER":"PERSONLIG BEVAKNING","My watchlist":"Min bevakningslista","＋ Add symbol":"＋ Lägg till","All":"Alla","Sweden":"Sverige","Norway":"Norge","Denmark":"Danmark","Finland":"Finland","Crypto":"Krypto","Other":"Övrigt","ASSET":"VÄRDEPAPPER","PRICE":"KURS","CHANGE":"FÖRÄNDRING","QUOTE TIME":"KURSTID","Loading your market workspace…":"Laddar marknadsöversikten…","PRICE NOTIFICATIONS":"KURSLARM","Price alerts":"Kurslarm","Rises above":"Stiger över","Falls below":"Sjunker under","Target price":"Målkurs","Create alert":"Skapa larm","No alerts yet.":"Inga larm ännu.","PORTFOLIO TRACKER":"PORTFÖLJ","My positions":"Mina innehav","＋ Add":"＋ Lägg till","No positions added.":"Inga innehav tillagda.","PRICE ACTION":"KURSUTVECKLING","Market chart":"Kursgraf","MARKET DISCOVERY":"HITTA VÄRDEPAPPER","Find an asset":"Hitta värdepapper","Search":"Sök","Search company or ticker (e.g. Volvo, Nvidia)":"Sök bolag eller symbol (t.ex. Volvo, Nvidia)","EXPAND YOUR WATCHLIST":"UTÖKA DIN BEVAKNING","Add a symbol":"Lägg till symbol","Enter a Yahoo Finance ticker symbol.":"Ange en symbol från Yahoo Finance.","Company name (optional)":"Bolagsnamn (valfritt)","Add to watchlist":"Lägg till i bevakningslistan","Loading":"Laddar","No data":"Ingen data","No symbols in this list.":"Inga värdepapper i listan.","Remove":"Ta bort","Above":"Över","Below":"Under","Waiting":"Väntar","Enter a ticker symbol":"Ange en börssymbol","Already in your watchlist":"Finns redan i bevakningslistan","Choose a symbol and target price":"Välj symbol och målkurs","Price alert created":"Kurslarm skapat","Ticker symbol (e.g. AAPL):":"Börssymbol (t.ex. AAPL):","Number of shares:":"Antal aktier:","Average purchase price (in quote currency):":"Genomsnittligt inköpspris (i kursvalutan):","Searching…":"Söker…","No results found.":"Inga resultat.","Search unavailable.":"Sökning är inte tillgänglig.","Toggle theme":"Byt tema","Independent market dashboard · Not investment advice":"Oberoende marknadsöversikt · Inte investeringsråd","Quotes from Yahoo Finance via an unofficial free endpoint. Data may be delayed. Change is relative to the preceding trading session close. Quote time is provider time or the start of the latest available price bar. Personal-use prototype.":"Kurser från Yahoo Finance via en inofficiell gratistjänst. Data kan vara fördröjda. Förändringen avser föregående handelsdags stängning. Kurstiden avser leverantörens tid eller början av senaste kursintervallet. Prototyp för privat bruk.","MY WATCHLIST":"MINA BEVAKNINGAR","Tracked symbols":"Bevakade värdepapper"};
Object.assign(dictionary,{"Quote provider temporarily unavailable":"Kursleverantören är tillfälligt otillgänglig","CHANGE":"UTV.","Previous close: ":"Föregående stängning: "});
const tr=s=>lang==="sv"?(dictionary[s]||s):s;

const $=id=>document.getElementById(id);
const defaults=[["VOLV-B.ST","Volvo B","sweden"],["ERIC-B.ST","Ericsson B","sweden"],["INVE-B.ST","Investor B","sweden"],["HM-B.ST","H&M","sweden"],["AAPL","Apple","usa"],["NVDA","Nvidia","usa"],["MSFT","Microsoft","usa"],["TSLA","Tesla","usa"],["^OMX","OMXS30 Index","sweden"],["^GSPC","S&P 500","usa"],["^IXIC","Nasdaq Composite","usa"]];
let watch=JSON.parse(localStorage.watch||"null")||defaults.map(([symbol,name,market])=>({symbol,name,market}));
let alerts=JSON.parse(localStorage.alerts||"[]"), positions=JSON.parse(localStorage.positions||"[]"), quotes={}, filter="all", chart=null, theme=localStorage.theme||"dark";
document.documentElement.dataset.theme=theme;
const save=()=>{localStorage.watch=JSON.stringify(watch);localStorage.alerts=JSON.stringify(alerts);localStorage.positions=JSON.stringify(positions)};
const fmt=(n,c="USD")=>Number(n).toLocaleString(lang==="sv"?"sv-SE":"en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+(c==="SEK"?"kr":c==="pts"&&lang==="sv"?"poäng":c);
const pct=n=>Number(n).toLocaleString(lang==="sv"?"sv-SE":"en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
const marketOf=s=>s.endsWith(".ST")||s==="^OMX"?"sweden":s.endsWith(".OL")?"norway":s.endsWith(".CO")?"denmark":s.endsWith(".HE")?"finland":/-(USD|EUR|SEK|USDT)$/.test(s)?"crypto":s.includes(".")?"other":"usa";
watch.forEach(x=>x.market=marketOf(x.symbol));
const esc=s=>String(s??"").replace(/[&<>"\x27]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","\x27":"&#39;"}[c]));
const cls=n=>n>=0?"positive":"negative";
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)}
function time(ts){return ts?new Date(ts*1000).toLocaleString(lang==="sv"?"sv-SE":"en-US",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"—"}
async function getQuote(symbol){let r=await fetch("/api/quote/"+encodeURIComponent(symbol));if(!r.ok)throw Error((await r.json()).detail||tr("No data"));return r.json()}
let marketStatus={};
function renderMarketStatus(){
 const box=$("exchangeStatus");if(!box)return;
 box.replaceChildren();
 for(const [key,name] of [["sweden","Stockholm"],["usa","USA (NYSE)"],["norway","Oslo"],["denmark",lang==="sv"?"Köpenhamn":"Copenhagen"],["finland",lang==="sv"?"Helsingfors":"Helsinki"]]){
 const item=document.createElement("span"), state=marketStatus[key];
 item.className="exchange-chip";
 item.textContent=name+" · "+(state?.open===true?(lang==="sv"?"Öppet":"Open"):state?.open===false?(lang==="sv"?"Stängt":"Closed"):(lang==="sv"?"Okänd status":"Unknown"));
 if(state?.nextOpen&&!state.open)item.title=(lang==="sv"?"Nästa öppning: ":"Next open: ")+time(state.nextOpen);
 box.append(item);
 }
}
async function refreshMarketStatus(){try{const r=await fetch("/api/market-status");if(!r.ok)throw Error();marketStatus=await r.json()}catch{marketStatus={}}renderMarketStatus()}
let refreshing=false;
async function refresh(){
 if(refreshing)return;refreshing=true;refreshMarketStatus();refreshFX();
 $("refreshBtn").textContent=tr("↻ Updating");
 try{
 const symbols=[...new Set([...watch.map(x=>x.symbol),...alerts.map(x=>x.symbol),...positions.map(x=>x.symbol),"^OMX","^GSPC","^IXIC"])];
 let successes=0;
 for(let i=0;i<symbols.length;i+=4)await Promise.all(symbols.slice(i,i+4).map(async symbol=>{
 try{quotes[symbol]=await getQuote(symbol);successes++}
 catch(e){quotes[symbol]=quotes[symbol]&&!quotes[symbol].error?{...quotes[symbol],stale:true}:{error:e.message}}
 }));
 render();$("lastUpdate").textContent=(successes?new Date().toLocaleTimeString(lang==="sv"?"sv-SE":"en-US"):"—")+" · "+successes+"/"+symbols.length;
 checkAlerts();
 }finally{refreshing=false;$("refreshBtn").textContent=tr("↻ Refresh")}
}
function render(){let rows=watch.filter(x=>filter==="all"||x.market===filter);$("watchRows").innerHTML=rows.map(x=>{let q=quotes[x.symbol];return `<tr data-symbol="${esc(x.symbol)}"><td><span class="asset">${esc(x.symbol)}</span><small>${esc(x.name||"")}</small></td><td>${q&&!q.error?(x.symbol.startsWith("^")?fmt(q.price,"pts"):fmt(q.price,q.currency)):'<span class="muted">'+esc(tr(q?.error||"Loading"))+'</span>'}</td><td class="${q&&!q.error?cls(q.change):''}">${q&&!q.error?(q.change>=0?"+":"")+pct(q.changePct):"—"}</td><td class="muted">${q&&!q.error?time(q.timestamp)+(q.stale?(lang==="sv"?" · äldre kurs":" · stale"):"")+(q.timestampKind==="bar"?(lang==="sv"?" (kursintervall)":" (bar)"):q.timestampKind==="daily_bar"?(lang==="sv"?" (dagskurs)":" (daily bar)"):""):"—"}</td><td><button class="del" data-del="${esc(x.symbol)}" title="${esc(tr("Remove"))}">×</button></td></tr>`}).join("")||'<tr><td colspan="5" class="empty">No symbols in this list.</td></tr>';
$("watchCount").textContent=watch.length;
for(let [s,p,c] of [["^OMX","omxPrice","omxChange"],["^GSPC","spPrice","spChange"],["^IXIC","nasPrice","nasChange"]]){let q=quotes[s];$(p).textContent=q&&!q.error?Number(q.price).toLocaleString(lang==="sv"?"sv-SE":"en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+(lang==="sv"?" poäng":" pts"):"—";$(c).textContent=q&&!q.error?(q.changePct>=0?"+":"")+pct(q.changePct):tr("Awaiting quote");$(c).className=q&&!q.error?cls(q.change):"";$(c).title=q&&!q.error?tr("Previous close: ")+q.previous+" · "+time(q.timestamp):"";let stamp=$(p+"Time");if(stamp)stamp.textContent=q&&!q.error?time(q.timestamp)+(q.timestampKind==="bar"?(lang==="sv"?" · kursintervall":" · bar"):q.timestampKind==="session_close"?(lang==="sv"?" · stängning":" · close"):q.timestampKind==="daily_bar"?(lang==="sv"?" · dagskurs":" · daily bar"):""):tr("No data")}
renderMovers();renderEventOptions();let selectedChart=$("chartSymbol").value,selectedAlert=$("alertSymbol").value;let opts=watch.filter(x=>!x.symbol.startsWith("^")).map(x=>`<option value="${esc(x.symbol)}">${esc(x.symbol)}</option>`).join("");$("alertSymbol").innerHTML=opts;if([...$("alertSymbol").options].some(o=>o.value===selectedAlert))$("alertSymbol").value=selectedAlert;$("chartSymbol").innerHTML=opts;if([...$("chartSymbol").options].some(o=>o.value===selectedChart))$("chartSymbol").value=selectedChart;
if(!watch.some(x=>x.symbol===$("chartSymbol").value))$("chartSymbol").value=watch.find(x=>!x.symbol.startsWith("^"))?.symbol||"";
$("alertCount").textContent=alerts.length+(lang==="sv"?" AKTIVA":" ACTIVE");renderAlerts();renderPositions();drawChart($("chartSymbol").value)}
function renderAlerts(){$("alertsList").innerHTML=alerts.map((a,i)=>`<div class="alert-item"><div><b>${esc(a.symbol)}</b><small>${a.direction==="above"?tr("Above"):tr("Below")} ${a.price}</small></div><button class="del" data-alert="${i}">×</button></div>`).join("")||'<div class="empty">No alerts yet.</div>'}
async function refreshFX(){if(Date.now()-fxAt<900000)return;fxAt=Date.now();try{const r=await fetch("/api/fx");if(!r.ok)throw Error();fxRates=(await r.json()).rates;renderPositions()}catch{fxRates={};fxAt=0;renderPositions()}}
function renderPositions(){
 const totals=new Map();let missing=0;
 $("positionsList").innerHTML=positions.map((p,i)=>{
 const q=quotes[p.symbol],valid=q&&!q.error&&q.currency&&Number.isFinite(q.price)&&Number.isFinite(p.qty)&&Number.isFinite(p.avg);
 const val=valid?q.price*p.qty:0,cost=p.avg*p.qty;
 if(valid){const t=totals.get(q.currency)||{val:0,cost:0};t.val+=val;t.cost+=cost;totals.set(q.currency,t)}else missing++;
 return '<div class="position-item"><div><b>'+esc(p.symbol)+'</b><small>'+p.qty+(lang==="sv"?" st · snitt ":" shares · avg ")+p.avg+'</small></div><div class="'+(valid?cls(val-cost):"muted")+'">'+(valid?esc(fmt(val,q.currency)):"—")+'<small>'+(valid&&cost>0?pct((val-cost)/cost*100):"—")+'</small></div><button class="del" data-pos="'+i+'">×</button></div>';
 }).join("")||'<div class="empty">'+tr("No positions added.")+'</div>';
 $("portfolioSummary").textContent=positions.length?[...totals].map(([c,t])=>c+": "+fmt(t.val,c)+" · "+(lang==="sv"?"Resultat ":"P/L ")+fmt(t.val-t.cost,c)).concat(missing?[(lang==="sv"?"Innehav utan kurs: ":"Positions without quote: ")+missing]:[]).join(" | "):tr("No positions added.");
 if(positions.length){let sek=0,unconverted=missing;for(const [c,t] of totals){const rate=c==="SEK"?1:fxRates[c]?.rate;if(Number.isFinite(rate)&&rate>0)sek+=t.val*rate;else unconverted++;} $("portfolioSummary").textContent+=" | "+(lang==="sv"?"Marknadsvärde i SEK (indikativt): ":"Market value in SEK (indicative): ")+fmt(sek,"SEK")+(unconverted?(lang==="sv"?" · Ofullständig summa":" · Partial total"):"")+(lang==="sv"?" · Aktuella tillgängliga valutakurser, ej historiskt valutajusterad avkastning.":" · Latest available FX rates, not historical FX-adjusted returns.");}
}
function checkAlerts(){alerts=alerts.filter(a=>{if(a.pushId)return true;let q=quotes[a.symbol];if(!q||q.error||q.stale||q.timestampKind!=="bar"||Date.now()/1000-q.timestamp>1800)return true;let hit=a.direction==="above"?q.price>=a.price:q.price<=a.price;if(hit){let msg=`${esc(a.symbol)} reached ${fmt(q.price,q.currency)} (target ${a.price})`;toast(msg);if("Notification"in window&&Notification.permission==="granted"){navigator.serviceWorker?.ready.then(reg=>reg.showNotification("Ristic Market",{body:msg})).catch(()=>{});}return false}return true});save();renderAlerts();$("alertCount").textContent=alerts.length+(lang==="sv"?" AKTIVA":" ACTIVE")}
function drawChart(symbol){loadTechnical(symbol);let q=quotes[symbol];$("chartTitle").textContent=(watch.find(x=>x.symbol===symbol)?.name||symbol)+(lang==="sv"?" · Kurshistorik":" · Price history");if(!q||q.error||!window.Chart){if(chart){chart.destroy();chart=null}return;}let ctx=$("priceChart").getContext("2d");if(chart)chart.destroy();chart=new Chart(ctx,{type:"line",data:{labels:q.history.map(x=>new Date(x.time*1000).toLocaleString()),datasets:[{data:q.history.map(x=>x.close),borderColor:"#6ea8ff",backgroundColor:"#6ea8ff18",fill:true,tension:.25,pointRadius:0,borderWidth:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{ticks:{color:"#91a1b7",maxTicksLimit:7},grid:{display:false}},y:{ticks:{color:"#91a1b7"},grid:{color:"#26364d"}}}}})}
$("watchRows").addEventListener("click",e=>{let d=e.target.closest("[data-del]");if(d){watch=watch.filter(x=>x.symbol!==d.dataset.del);save();render();return}let tr=e.target.closest("tr[data-symbol]");if(tr){$("chartSymbol").value=tr.dataset.symbol;drawChart(tr.dataset.symbol)}});
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");filter=b.dataset.market;render()});
$("addBtn").onclick=()=>$("modal").classList.remove("hidden");$("closeModal").onclick=()=>$("modal").classList.add("hidden");
$("saveSymbol").onclick=()=>{let symbol=$("newSymbol").value.trim().toUpperCase(),name=$("newName").value.trim()||symbol;if(!symbol)return toast(tr("Enter a ticker symbol"));if(watch.some(x=>x.symbol===symbol))return toast(tr("Already in your watchlist"));watch.push({symbol,name,market:marketOf(symbol)});save();$("modal").classList.add("hidden");$("newSymbol").value="";$("newName").value="";refresh();toast((lang==="sv"?"Tillagd: ":"Added ")+symbol)};
$("createAlert").onclick=async()=>{let symbol=$("alertSymbol").value,price=Number($("alertPrice").value);if(!symbol||!price)return toast(tr("Choose a symbol and target price"));const alert={symbol,price,direction:$("alertDirection").value};if(price<=0||!Number.isFinite(price))return; if($("backgroundAlert")?.checked){try{alert.pushId=await registerBackgroundAlert(alert)}catch(e){return toast(lang==="sv"?"Bakgrundslarm kunde inte aktiveras.":"Background alert could not be enabled.")}} alerts.push(alert);save();$("alertPrice").value="";if("Notification"in window&&Notification.permission==="default")await Notification.requestPermission();renderAlerts();$("alertCount").textContent=alerts.length+(lang==="sv"?" AKTIVA":" ACTIVE");toast(tr("Price alert created"))};
$("alertsList").onclick=async e=>{let b=e.target.closest("[data-alert]");if(b){const a=alerts[+b.dataset.alert];if(a?.pushId){try{const r=await fetch("/api/push/alerts/"+encodeURIComponent(a.pushId),{method:"DELETE"});if(!r.ok)throw Error()}catch{return toast(lang==="sv"?"Kunde inte avbryta bakgrundslarm.":"Could not cancel background alert.")}}alerts.splice(+b.dataset.alert,1);save();renderAlerts();$("alertCount").textContent=alerts.length+(lang==="sv"?" AKTIVA":" ACTIVE")}};
$("addPosition").onclick=()=>{let symbol=prompt(tr("Ticker symbol (e.g. AAPL):"))?.trim().toUpperCase();if(!symbol)return;let qty=Number(prompt(tr("Number of shares:"))),avg=Number(prompt(tr("Average purchase price (in quote currency):")));if(qty>0&&avg>0){positions.push({symbol,qty,avg});if(!watch.some(x=>x.symbol===symbol))watch.push({symbol,name:symbol,market:marketOf(symbol)});save();refresh()}};
$("positionsList").onclick=e=>{let b=e.target.closest("[data-pos]");if(b){positions.splice(+b.dataset.pos,1);save();renderPositions()}};
$("chartSymbol").onchange=()=>drawChart($("chartSymbol").value);$("refreshBtn").onclick=refresh;
$("themeBtn").onclick=()=>{theme=theme==="dark"?"light":"dark";document.documentElement.dataset.theme=theme;localStorage.theme=theme};
$("searchBtn").onclick=async()=>{let q=$("searchInput").value.trim();if(!q)return;let box=$("searchResults");box.innerHTML='<div class="empty">Searching…</div>';try{let r=await fetch("/api/search?q="+encodeURIComponent(q)),data=await r.json();box.innerHTML=data.map(x=>`<div class="result-item"><div><b>${esc(x.symbol)}</b><small>${esc(x.name)} · ${esc(x.exchange)}</small></div><button class="smallbtn" data-add="${esc(x.symbol)}" data-name="${esc(x.name)}">＋ Add</button></div>`).join("")||'<div class="empty">No results found.</div>'}catch(e){box.innerHTML='<div class="empty">Search unavailable.</div>'}};
$("searchResults").onclick=e=>{let b=e.target.closest("[data-add]");if(!b)return;let s=b.dataset.add;if(!watch.some(x=>x.symbol===s))watch.push({symbol:s,name:b.dataset.name,market:marketOf(s)});save();refresh();toast((lang==="sv"?"Tillagd: ":"Added ")+s)};
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));

document.documentElement.lang=lang;
const translateStatic=()=>{const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){if(n.parentElement.closest("script,style,svg"))continue;let s=n.nodeValue.trim();if(dictionary[s])n.nodeValue=n.nodeValue.replace(s,tr(s));}document.querySelectorAll("[placeholder],[title]").forEach(el=>{for(const a of ["placeholder","title"])if(el.hasAttribute(a))el.setAttribute(a,tr(el.getAttribute(a)));});};
translateStatic();const languageButton=document.createElement("button");languageButton.className="iconbtn";languageButton.textContent=lang==="sv"?"EN":"SV";languageButton.title=lang==="sv"?"Switch to English":"Byt till svenska";languageButton.onclick=()=>{localStorage.setItem("risticLanguage",lang==="sv"?"en":"sv");location.reload();};document.querySelector(".top-actions").prepend(languageButton);
const translateDynamic=()=>{for(const el of document.querySelectorAll(".empty,.del,.result-item button")){if(lang==="sv"&&dictionary[el.textContent.trim()]&&el.textContent!==tr(el.textContent.trim()))el.textContent=tr(el.textContent.trim());if(el.title)el.title=tr(el.title);}};new MutationObserver(translateDynamic).observe(document.body,{childList:true,subtree:true});
render();refresh();setInterval(refresh,60000);


async function loadTechnical(symbol){
 if(!symbol||!$("technicalPanel"))return;
 if(symbol===technicalSymbol&&Date.now()-technicalAt<900000)return;
 technicalSymbol=symbol;technicalAt=Date.now();
 const request=++technicalRequest;
 $("technicalTitle").textContent=lang==="sv"?"Teknisk analys · dagskurser":"Technical analysis · daily prices";
 $("technicalSummary").textContent=tr("Loading");
 technicalCharts.forEach(c=>c.destroy());technicalCharts=[];
 try{
 const r=await fetch("/api/analysis/"+encodeURIComponent(symbol));if(!r.ok)throw Error();
 const data=await r.json();if(request!==technicalRequest)return;
 const p=data.points;if(!p.length||!window.Chart)throw Error();
 const last=p[p.length-1], f=v=>v==null?"—":Number(v).toLocaleString(lang==="sv"?"sv-SE":"en-US",{maximumFractionDigits:2});
 $("technicalSummary").textContent=last.date+" · RSI(14): "+f(last.rsi)+" · MA50: "+f(last.ma50)+" · MA200: "+f(last.ma200)+" · MACD: "+f(last.macd)+(lang==="sv"?" · Justerade dagskurser, dagens värde kan vara preliminärt.":" · Adjusted daily prices; current day may be provisional.");
 const ds=(key,label,color)=>({label,data:p.map(x=>x[key]),borderColor:color,pointRadius:0,borderWidth:1.5,spanGaps:false});
 const make=(id,datasets,limits={})=>new Chart($(id),{type:"line",data:{labels:p.map(x=>x.date),datasets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},scales:{x:{ticks:{maxTicksLimit:5}},y:limits}}});
 technicalCharts.push(make("technicalChart",[ds("close",lang==="sv"?"Kurs":"Price","#6ea8ff"),ds("ma50","MA50","#eab308"),ds("ma200","MA200","#e879f9")]));
 technicalCharts.push(make("rsiChart",[ds("rsi","RSI 14","#6ea8ff"),{label:"70",data:p.map(()=>70),borderColor:"#ef4444",pointRadius:0,borderDash:[4,4]},{label:"30",data:p.map(()=>30),borderColor:"#22c55e",pointRadius:0,borderDash:[4,4]}],{min:0,max:100}));
 technicalCharts.push(make("macdChart",[ds("macd","MACD","#6ea8ff"),ds("signal","Signal","#eab308")]));
 }catch{if(request===technicalRequest){$("technicalSummary").textContent=lang==="sv"?"Historiska data saknas tillfälligt.":"Historical data temporarily unavailable.";technicalAt=0;}}
}

function renderMovers(){
 if(!$("movers"))return;
 $("moversTitle").textContent=lang==="sv"?"Vinnare och förlorare":"Gainers and losers";
 $("moversNote").textContent=lang==="sv"?"Din bevakningslista, valt marknadsfilter. Senaste tillgängliga handelsdag; kurstider kan skilja sig.":"Your watchlist, selected market. Latest available session; quote times may differ.";
 const rows=watch.filter(x=>(filter==="all"||x.market===filter)&&!x.symbol.startsWith("^")&&Number.isFinite(quotes[x.symbol]?.changePct)).map(x=>({...x,q:quotes[x.symbol]}));
 const group=(positive)=>rows.filter(x=>positive?x.q.changePct>0:x.q.changePct<0).sort((a,b)=>positive?b.q.changePct-a.q.changePct:a.q.changePct-b.q.changePct).slice(0,5);
 $("movers").innerHTML=[true,false].map(p=>"<h3>"+(p?(lang==="sv"?"Vinnare":"Gainers"):(lang==="sv"?"Förlorare":"Losers"))+"</h3>"+(group(p).map(x=>'<div class="result-item"><div><b>'+esc(x.symbol)+'</b><small>'+esc(time(x.q.timestamp))+'</small></div><b class="'+cls(x.q.changePct)+'">'+(p?"+":"")+pct(x.q.changePct)+'</b></div>').join("")||"<p>—</p>")).join("");
}
function renderEventOptions(){
 const el=$("eventsSymbol");if(!el)return;
 const old=el.value;
 el.innerHTML=watch.filter(x=>!x.symbol.startsWith("^")).map(x=>'<option value="'+esc(x.symbol)+'">'+esc(x.symbol)+'</option>').join("");
 if([...el.options].some(o=>o.value===old))el.value=old;
}
async function loadEvents(){
 const symbol=$("eventsSymbol").value, box=$("eventsResult");if(!symbol)return;
 const button=$("eventsLoad");button.disabled=true;box.textContent=tr("Loading");
 try{
 const r=await fetch("/api/company-events/"+encodeURIComponent(symbol));if(!r.ok)throw Error();
 const d=await r.json();box.replaceChildren();
 const add=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;box.append(e);return e};
 add("h3",symbol+" · "+(lang==="sv"?"Rapportdatum (preliminära)":"Earnings dates (estimated)"));
 add("p",d.earnings.join(" – ")||(lang==="sv"?"Inget tillgängligt rapportdatum":"No available earnings date"));
 add("h3",lang==="sv"?"Nyheter":"News");
 for(const n of d.news){const url=new URL(n.url);if(url.protocol!=="https:")continue;const a=add("a",n.title);a.href=url.href;a.target="_blank";a.rel="noopener noreferrer";add("p",[n.publisher,typeof n.published==="number"?time(n.published):n.published].filter(Boolean).join(" · "));}
 if(!d.news.length)add("p",lang==="sv"?"Inga tillgängliga nyheter":"No available news");
 const extra=await fetch("/api/disclosures/"+encodeURIComponent(symbol)).then(r=>r.ok?r.json():null).catch(()=>null);
 add("h3",lang==="sv"?"Utdelningar":"Dividends");
 if(extra){
 for(const [k,v] of Object.entries(extra.upcoming))add("p",(lang==="sv"?(k==="Dividend Date"?"Utbetalningsdag":"X-dag"):k)+": "+v);
 for(const d of extra.dividends.slice(-8).reverse())add("p",d.date+" · "+d.amount.toLocaleString(lang==="sv"?"sv-SE":"en-US")+(lang==="sv"?" per aktie (kursvaluta)":" per share (quote currency)"));
 }
 if(!extra?.dividends.length)add("p",lang==="sv"?"Ingen tillgänglig utdelningshistorik":"No available dividend history");
 add("h3",lang==="sv"?"Insynstransaktioner":"Insider transactions");
 for(const i of extra?.insiders||[])add("p",[i["Start Date"],i.Insider,i.Transaction,i.Text,i.Shares].filter(Boolean).join(" · "));
 if(!extra?.insiders.length)add("p",lang==="sv"?"Inga tillgängliga uppgifter. Det betyder inte att transaktioner saknas.":"No available records. This does not mean there were no transactions.");
 add("small",lang==="sv"?"Källa: Yahoo Finance. Kontrollera rapportdatum hos bolaget.":"Source: Yahoo Finance. Verify earnings dates with the company.");
 }catch{box.textContent=lang==="sv"?"Data saknas tillfälligt.":"Data temporarily unavailable."}finally{button.disabled=false;}
}
if($("eventsLoad")){$("eventsTitle").textContent=lang==="sv"?"Bolagsnyheter och rapportkalender":"Company news and earnings";$("eventsLoad").textContent=lang==="sv"?"Hämta":"Load";$("eventsLoad").onclick=loadEvents;}

async function registerBackgroundAlert(alert){
 const config=await fetch("/api/push/config").then(r=>r.json());
 if(!config.enabled||!("serviceWorker"in navigator)||!("PushManager"in window))throw Error();
 if(await Notification.requestPermission()!=="granted")throw Error();
 const reg=await navigator.serviceWorker.ready;
 const raw=atob(config.publicKey.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(config.publicKey.length/4)*4,"="));
 const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});
 const r=await fetch("/api/push/alerts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...alert,subscription:sub.toJSON()})});
 if(!r.ok)throw Error();return (await r.json()).id;
}
if($("backgroundAlert")){
 $("backgroundLabel").textContent=lang==="sv"?"Bakgrundslarm (30 dagar)":"Background alert (30 days)";
 fetch("/api/push/config").then(r=>r.json()).then(c=>{$("backgroundAlert").disabled=!c.enabled;$("backgroundStatus").textContent=c.enabled?"":(lang==="sv"?"Bakgrundslarm kräver serverkonfiguration.":"Background alerts require server configuration.")}).catch(()=>{});
}
