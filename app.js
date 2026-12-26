const $=id=>document.getElementById(id), say=t=>{$('msg').textContent=t;$('msg').hidden=!t};
const towns=[['Bruneck',11.9365,46.7963],['San Vigilio',11.9333,46.7027],['Corvara',11.8736,46.5503],['Selva di Val Gardena',11.7603,46.5553],['Cortina d’Ampezzo',12.1357,46.5405],['Dobbiaco',12.223,46.7343],['Kronplatz',11.955,46.7386]];
const home={center:[11.95,46.66],zoom:9.8,pitch:0,bearing:0};
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',maxPitch:75,attributionControl:false,...home});
map.addControl(new maplibregl.AttributionControl({compact:true}),'bottom-right');
let skiMode=false, kind='downhill', drones=true, skiData=null;
const fc=f=>({type:'FeatureCollection',features:f});
const ft=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}});
const xy=g=>g.map(p=>[p.lon,p.lat]);

function go(name,c){
  if(name==='Kronplatz') return openSki();
  if(skiMode) closeSki(false);
  map.flyTo({center:name==='San Vigilio'?[11.9305,46.7052]:c,zoom:name==='San Vigilio'?15.3:13.5});
}
function marker(label,c,cls,fn){
  const b=document.createElement('button');b.className=cls;b.textContent=label;b.onclick=e=>{e.stopPropagation();fn()};
  return new maplibregl.Marker({element:b,anchor:'bottom'}).setLngLat(c).addTo(map);
}
for(const [n,x,y] of towns){
  const b=document.createElement('button');b.textContent=n;b.onclick=()=>go(n,[x,y]);$('towns').append(b);
  marker(n,[x,y],'town',()=>go(n,[x,y]));
}
const pois=[['Ciasa Fordi',[11.9308,46.7103],'Str. Ras Costa 16 (pozycja przybliżona)'],['Gondola Miara',[11.9301,46.7041],'Str. Plan de Corones 76 (pozycja przybliżona)']]
 .map(([n,c,a])=>marker(n,c,'town poi',()=>new maplibregl.Popup().setLngLat(c).setText(a).addTo(map)));
const showPois=()=>pois.forEach(m=>m.getElement().hidden=map.getZoom()<13);
map.on('zoom',showPois);showPois();

async function osm(key,q){
  for(const url of ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']){
    try{
      const r=await fetch(url,{method:'POST',body:new URLSearchParams({data:'[out:json][timeout:60];'+q}),signal:AbortSignal.timeout(65000)});
      if(!r.ok) continue;
      const d=await r.json(); if(d.remark) continue;
      try{localStorage.setItem(key,JSON.stringify(d))}catch{}
      return d.elements;
    }catch{}
  }
  try{const s=JSON.parse(localStorage.getItem(key));if(s){say('Brak połączenia z OSM — pokazuję dane zapisane wcześniej.');return s.elements}}catch{}
  throw Error('overpass');
}

async function parks(){
  const names={'Fanes-Sennes-Braies':/fanes/i,'Puez-Odle':/puez/i,'Tre Cime':/tre cime|drei zinnen/i,'Dolomiti d’Ampezzo':/ampezz/i,'Vedrette di Ries-Aurina':/vedrette|rieserferner/i};
  try{
    const els=await osm('parks','nwr["boundary"~"protected_area|national_park"]["name"~"Fanes|Puez|Tre Cime|Drei Zinnen|Ampezz|Vedrette|Rieserferner",i](46.3,11.5,47.1,12.6);out geom;');
    const fill=[],line=[],found=new Set();
    for(const e of els){
      const n=Object.keys(names).find(k=>names[k].test(e.tags?.name||'')); if(!n) continue;
      const seg=role=>e.type==='way'?(role==='outer'?[xy(e.geometry)]:[]):(e.members||[]).filter(m=>m.geometry&&(m.role||'outer')===role).map(m=>xy(m.geometry));
      const out=stitch(seg('outer')), inn=stitch(seg('inner'));
      if(!out.rings.length&&!out.open.length) continue;
      found.add(n);
      [...out.rings,...out.open,...inn.rings,...inn.open].forEach(l=>line.push(ft('LineString',l,{n})));
      // wypełnienie: otwory przypisane do pierścienia, który je zawiera
      for(const r of out.rings) fill.push(ft('Polygon',[r,...inn.rings.filter(h=>inside(h[0],r))],{n}));
    }
    map.getSource('pf').setData(fc(fill));map.getSource('pl').setData(fc(line));
    const miss=Object.keys(names).filter(n=>!found.has(n));
    say(miss.length?'Brak granic w OSM dla: '+miss.join(', ')+'. Nie dorysowuję ich.':'');
  }catch{say('Nie udało się pobrać granic parków. Odśwież stronę. Brak warstwy nie oznacza, że wolno latać.')}
}
function inside([x,y],r){let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[a,b]=r[i],[d,e]=r[j];if((b>y)!==(e>y)&&x<(d-a)*(y-b)/(e-b)+a)c=!c}return c}

async function loadSki(){
  const bb='(46.66,11.85,46.80,12.03)';
  const els=await osm('ski',`(way["piste:type"~"downhill|nordic"]${bb};relation["piste:type"~"downhill|nordic"]${bb};way["aerialway"~"cable_car|gondola|mixed_lift|chair_lift|drag_lift|t-bar|platter|rope_tow|magic_carpet"]${bb};);out geom;`);
  const ways=new Map();
  for(const e of els.filter(e=>e.type==='way')) ways.set(e.id,{g:e.geometry,t:{...e.tags}});
  for(const r of els.filter(e=>e.type==='relation')) for(const m of r.members||[]){
    if(m.type!=='way'||!m.geometry) continue;
    const w=ways.get(m.ref)||{g:m.geometry,t:{}};w.t={...r.tags,...w.t};ways.set(m.ref,w);
  }
  const col={novice:'#1769e0',easy:'#1769e0',intermediate:'#e0242b',advanced:'#111',expert:'#111',freeride:'#111'};
  return [...ways.values()].map(({g,t})=>{
    const type=t.aerialway?'lift':t['piste:type']; const ref=t['piste:ref']||t.ref||'', name=t['piste:name']||t.name||'';
    return ft('LineString',xy(g),{type,label:[ref,name].filter(Boolean).join(' '),color:type==='nordic'?'#a23bd1':col[t['piste:difficulty']]||'#777',diff:t['piste:difficulty']||'brak danych'});
  });
}
function filterSki(){
  const f=['in',['get','type'],['literal',[kind,...(kind==='downhill'?['lift']:[])]]];
  ['skic','ski','skil'].forEach(id=>map.setFilter(id,f));
  document.querySelectorAll('[data-k]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===kind));
  if(skiData){const n=skiData.filter(x=>x.properties.type===kind).length;
    say(n?`Odcinki z OSM: ${n}. Szary = brak trudności. Nie porównano z oficjalną mapą Kronplatzu.`:'OSM nie zwrócił tras tego typu w tym obszarze.')}
}
function skiVisible(v){['skic','ski','skil'].forEach(id=>map.setLayoutProperty(id,'visibility',v?'visible':'none'))}
async function openSki(){
  if(!map.getSource('ski')) return;
  skiMode=true;$('ski').hidden=false;$('tools').hidden=true;
  map.setTerrain({source:'dem',exaggeration:1.2});droneVisible();skiVisible(true);
  map.flyTo({center:[11.945,46.727],zoom:12.8,pitch:65,bearing:-20});
  if(!skiData){say('Pobieram trasy i wyciągi…');
    try{skiData=await loadSki();map.getSource('ski').setData(fc(skiData))}catch{return say('Nie udało się pobrać tras. Kliknij Kronplatz ponownie.')}}
  if(skiMode) filterSki();
}
function closeSki(fly=true){
  skiMode=false;$('ski').hidden=true;$('tools').hidden=false;say('');
  map.setTerrain(null);skiVisible(false);droneVisible();if(fly)map.flyTo(home);else map.jumpTo({pitch:0,bearing:0});
}
function droneVisible(){['pfl','pll'].forEach(id=>map.setLayoutProperty(id,'visibility',drones&&!skiMode?'visible':'none'))}

map.on('load',()=>{
  map.addSource('dem',{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],encoding:'terrarium',tileSize:256,maxzoom:14,attribution:'Teren: Mapzen Terrain Tiles / AWS Open Data (<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">źródła</a>)'});
  map.addSource('eox',{type:'raster',tiles:['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'],tileSize:256,maxzoom:14,attribution:'<a href="https://s2maps.eu">Sentinel-2 cloudless 2016</a> © EOX, CC BY 4.0 (zmodyfikowane dane Copernicus Sentinel 2016)'});
  map.addSource('bz',{type:'raster',tiles:['https://geoservices.buergernetz.bz.it/mapproxy/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=p_bz-Orthoimagery:Aerial-2020-RGB&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true'],tileSize:256,minzoom:12,attribution:'Ortofoto 2020: Autonomiczna Prowincja Bolzano, CC0'});
  for(const id of ['eox','bz']) map.addLayer({id,type:'raster',source:id,minzoom:id==='bz'?12:0,layout:{visibility:'none'}});
  for(const id of ['pf','pl','ski']) map.addSource(id,{type:'geojson',data:fc([])});
  map.addLayer({id:'pfl',type:'fill',source:'pf',paint:{'fill-color':'#e53935','fill-opacity':.14}});
  map.addLayer({id:'pll',type:'line',source:'pl',paint:{'line-color':'#e53935','line-width':2.5}});
  map.addLayer({id:'skic',type:'line',source:'ski',paint:{'line-color':'#fff','line-width':['case',['==',['get','type'],'lift'],0,6]}});
  map.addLayer({id:'ski',type:'line',source:'ski',paint:{'line-color':['case',['==',['get','type'],'lift'],'#333',['get','color']],'line-width':['case',['==',['get','type'],'lift'],2,3.5]}});
  map.addLayer({id:'skil',type:'symbol',source:'ski',layout:{'symbol-placement':'line','text-field':['get','label'],'text-font':['Noto Sans Regular'],'text-size':13},paint:{'text-color':'#111','text-halo-color':'#fff','text-halo-width':2}});
  skiVisible(false);
  map.on('click','ski',e=>{const p=e.features[0].properties;new maplibregl.Popup().setLngLat(e.lngLat).setText((p.label||'Bez nazwy w OSM')+(p.type==='lift'?' (wyciąg)':', trudność: '+p.diff)).addTo(map)});
  map.on('click','pfl',e=>{if(map.getZoom()<13)new maplibregl.Popup().setLngLat(e.lngLat).setText(e.features[0].properties.n).addTo(map)});
  say('Pobieram granice parków…');parks();
});
$('sat').onclick=e=>{const on=e.target.getAttribute('aria-pressed')!=='true';e.target.setAttribute('aria-pressed',on);for(const id of ['eox','bz'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none')};
$('drone').onclick=e=>{if(!map.getLayer('pfl'))return;drones=!drones;e.target.setAttribute('aria-pressed',drones);e.target.textContent='Strefy dronowe: '+(drones?'wł.':'wył.');droneVisible()};
document.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{kind=b.dataset.k;filterSki()});
$('back').onclick=()=>closeSki();
$('info').onclick=()=>$('dInfo').showModal();
$('sos').onclick=()=>$('dSos').showModal();
$('loc').onclick=()=>{
  if(!navigator.geolocation) return $('pos').textContent='To urządzenie nie udostępnia lokalizacji.';
  $('pos').textContent='Ustalam pozycję…';
  navigator.geolocation.getCurrentPosition(p=>{const c=p.coords;$('pos').textContent=`Szer. ${c.latitude.toFixed(5)}, dł. ${c.longitude.toFixed(5)} (dokładność ok. ${Math.round(c.accuracy)} m)`},
    ()=>$('pos').textContent='Nie udało się pobrać pozycji. Sprawdź zgodę na lokalizację i GPS.',{enableHighAccuracy:true,timeout:15000});
};
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
