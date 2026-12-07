import { AccessoryShoeEngine } from './engine/js/vestia_engine.js';
import { WeatherService } from './engine/js/vestia_weather-geo.js';
import { enhanceEngine } from './engine/js/vestia_vision-feedback.js';
import { ProfileManager, StyleNLP, exportOutfitPDF } from './engine/js/vestia_profiles-nlp.js';
import './engine/js/vestia_pwa.js';

let wardrobe = JSON.parse(localStorage.getItem('vestia_wardrobe') || 'null') || [];
if (!wardrobe.length) { const res = await fetch('./engine/vestia_sample-wardrobe-test.json'); wardrobe = await res.json(); localStorage.setItem('vestia_wardrobe', JSON.stringify(wardrobe)); }

const weatherService = new WeatherService();
const profileManager = new ProfileManager();
const styleNLP = new StyleNLP();
const daysEl=document.getElementById('days');
let currentEngine = null;

function addDay(){
  const d=document.createElement('div');d.className='day';
  d.innerHTML=`<div class="grid">
  <label>Località<input class="loc" value="Milano" aria-label="Località"></label>
  <label>Data<input class="date" type="date" aria-label="Data"></label>
  <label>Temp (°C)<input class="temp" type="number" value="10" aria-label="Temperatura"></label>
  <label>Min<input class="tmin" type="number" value="5" aria-label="Temperatura minima"></label>
  <label>Max<input class="tmax" type="number" value="14" aria-label="Temperatura massima"></label>
  <label>Vento km/h<input class="wind" type="number" value="12" aria-label="Vento"></label>
  <label>Pioggia %<input class="rain" type="number" value="20" aria-label="Probabilità pioggia"></label>
  <label>Attività giorno<select class="evDay" aria-label="Attività giorno"><option>travel</option><option>work</option><option>casual</option><option>active</option></select></label>
  <label>Attività sera<select class="evEve" aria-label="Attività sera"><option value="">Nessuna</option><option>eveningOut</option><option>date</option><option>casual</option></select></label>
  </div><button class="rm" aria-label="Rimuovi giornata">Rimuovi</button>`;
  d.querySelector('.rm').onclick=()=>d.remove();
  daysEl.appendChild(d);
}
document.getElementById('addDay').onclick=addDay;addDay();

document.getElementById('useLocation').onclick = async () => {
  try {
    const { position, forecast } = await weatherService.getWeatherForCurrentLocation(7);
    const first = daysEl.querySelector('.day');
    if (first && forecast[0]) {
      first.querySelector('.temp').value = forecast[0].tempC ?? '';
      first.querySelector('.tmin').value = forecast[0].tempMin ?? '';
      first.querySelector('.tmax').value = forecast[0].tempMax ?? '';
      first.querySelector('.wind').value = forecast[0].windKmh ?? '';
      first.querySelector('.rain').value = forecast[0].rainProb ?? '';
      first.querySelector('.date').value = forecast[0].date ?? '';
    }
    window.__vestiaForecast = forecast;
    window.__vestiaPosition = position;
    alert(`Posizione e meteo aggiornati per ${forecast.length} giorni.`);
  } catch (e) {
    alert('Impossibile ottenere posizione o meteo: ' + e.message);
  }
};

document.getElementById('garmentPhoto').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file || !currentEngine) return;
  const { colors, analysis } = await currentEngine.analyzeGarmentPhoto(file);
  document.getElementById('gColor').value = colors[0] || document.getElementById('gColor').value;
  alert(`Colori rilevati: ${colors.join(', ')}\nAnalisi: ${analysis.suggestion}`);
});

document.getElementById('styleInput').addEventListener('input', (e) => {
  const tags = styleNLP.parse(e.target.value);
  window.__vestiaStyleTags = tags;
});

document.getElementById('saveProfile').onclick = () => {
  const name = document.getElementById('profileName').value || 'default';
  const weights = {
    thermal: Number(document.getElementById('wThermal').value),
    style: Number(document.getElementById('wStyle').value),
    color: Number(document.getElementById('wColor').value),
    sustainability: Number(document.getElementById('wSustainability').value)
  };
  profileManager.saveProfile(name, weights);
  alert(`Profilo "${name}" salvato`);
};

document.getElementById('loadProfile').onclick = () => {
  const name = document.getElementById('profileName').value || 'default';
  const w = profileManager.getProfile(name);
  if (!w) { alert('Profilo non trovato'); return; }
  document.getElementById('wThermal').value = w.thermal;
  document.getElementById('wStyle').value = w.style;
  document.getElementById('wColor').value = w.color;
  document.getElementById('wSustainability').value = w.sustainability;
  alert(`Profilo "${name}" caricato`);
};

document.getElementById('run').onclick=async()=>{
  currentEngine = enhanceEngine(new AccessoryShoeEngine({
    bodyShape:document.getElementById('bodyShape').value,
    colorSeason:document.getElementById('colorSeason').value||null,
    thermalSensitivity:Number(document.getElementById('thermalSensitivity').value),
    activityMet:1.4,
    minCooldownDays:3,
    maxAccessoriesPerOutfit:3,
    fitPreferences:'regular',
    coveragePreference:3,
    trendPreference:0.5,
    stylePreferences: window.__vestiaStyleTags || [],
    feedback:{likes:[],dislikes:[]}
  }));

  currentEngine.setWeight('thermal', Number(document.getElementById('wThermal').value));
  currentEngine.setWeight('style', Number(document.getElementById('wStyle').value));
  currentEngine.setWeight('color', Number(document.getElementById('wColor').value));
  currentEngine.setWeight('sustainability', Number(document.getElementById('wSustainability').value));

  const forecast = window.__vestiaForecast || [];
  const itinerary=[...daysEl.querySelectorAll('.day')].map((d,i)=>({
    name:d.querySelector('.loc').value,
    days:[{
      date:d.querySelector('.date').value||null,
      weather: forecast[i] || {
        tempC:+d.querySelector('.temp').value,
        tempMin:+d.querySelector('.tmin').value,
        tempMax:+d.querySelector('.tmax').value,
        windKmh:+d.querySelector('.wind').value,
        rainProb:+d.querySelector('.rain').value
      },
      activities:[{eventKey:d.querySelector('.evDay').value,timeOfDay:'day'},
        ...(d.querySelector('.evEve').value?[{eventKey:d.querySelector('.evEve').value,timeOfDay:'evening'}]:[])]
    }]
  }));
  const trip=currentEngine.planTrip({wardrobe: getWardrobe(),itinerary,luggage:{maxItems:+document.getElementById('maxItems').value,maxShoes:+document.getElementById('maxShoes').value,maxAccessories:+document.getElementById('maxAccessories').value},laundry:{available:document.getElementById('laundry').checked}});
  window.__lastTrip = trip;
  const out=document.getElementById('results');
  const renderOutfit=(o,label)=>o?`<div class="outfit" data-id="${o.id}" role="article" aria-label="${label} outfit">
    <b>${label}</b> — punteggio <span class="score">${o.score}</span>
    <ul>${o.layers.map(i=>`<li>${i.name} <small>(${i.slot})</small></li>`).join('')}</ul>
    <button class="like" data-id="${o.id}" aria-label="Mi piace">👍</button>
    <button class="dislike" data-id="${o.id}" aria-label="Non mi piace">👎</button>
    <details><summary>Dettagli motore</summary>
      <ul>${Object.entries(o.breakdown).map(([k,v])=>`<li><b>${k}</b>: ${v}</li>`).join('')}</ul>
      ${o.reasons?.length?`<p><b>Punti di forza:</b> ${o.reasons.join(' · ')}</p>`:''}
      ${o.risks?.length?`<p><b>Rischi:</b> ${o.risks.join(' · ')}</p>`:''}
    </details></div>`:'';
  out.innerHTML=`<p><b>${trip.totalItems}</b> capi · limite ${trip.luggageLimit}</p>`+
   (trip.warnings.length?`<ul>${trip.warnings.map(w=>`<li>${w}</li>`).join('')}</ul>`:'')+
   trip.itinerary.map(loc=>`<h3>${loc.location}</h3>`+loc.dailyPlans.map(day=>{
     return `<h4>${day.label||day.date||'Giornata'}</h4>`+renderOutfit(day.day,'Giorno')+renderOutfit(day.evening,'Sera');
   }).join('')).join('');

  out.querySelectorAll('.like').forEach(b=>b.onclick=()=>{
    const outfit = findOutfit(b.dataset.id, trip);
    if (outfit && currentEngine) { currentEngine.applyFeedback(outfit, 1); alert('Preferenza salvata'); }
  });
  out.querySelectorAll('.dislike').forEach(b=>b.onclick=()=>{
    const outfit = findOutfit(b.dataset.id, trip);
    if (outfit && currentEngine) { currentEngine.applyFeedback(outfit, -1); alert('Preferenza salvata'); }
  });
};

function findOutfit(id, trip){
  for (const loc of trip.itinerary) for (const o of loc.selectedOutfits) if (o.id === id) return o;
  return null;
}

function getWardrobe(){ return JSON.parse(localStorage.getItem('vestia_wardrobe')||'[]'); }
function saveWardrobe(w){ localStorage.setItem('vestia_wardrobe', JSON.stringify(w)); renderWardrobe(); }
function renderWardrobe(){
  const w=getWardrobe();
  document.getElementById('wardrobeList').innerHTML=w.map((i,idx)=>`<li>${i.name} <small>(${i.slot})</small> <button data-i="${idx}" class="del" aria-label="Rimuovi capo">✕</button></li>`).join('');
  document.querySelectorAll('#wardrobeList .del').forEach(b=>b.onclick=()=>{const w=getWardrobe();w.splice(+b.dataset.i,1);saveWardrobe(w);});
}
document.getElementById('addGarment').onclick=()=>{
  const w=getWardrobe();
  w.push({id:'g'+Date.now(),name:document.getElementById('gName').value||'Nuovo capo',slot:document.getElementById('gSlot').value,layerOrder:1,clo:+document.getElementById('gClo').value||0.2,formality:+document.getElementById('gFormality').value||2,mobilityScore:3,wrinkleResistance:3,colorHex:document.getElementById('gColor').value||'#2B3A4A',reusable:true,washable:true,status:'available'});
  saveWardrobe(w);
};
document.getElementById('resetWardrobe').onclick=async()=>{const r=await fetch('./engine/vestia_sample-wardrobe-test.json');saveWardrobe(await r.json());};
renderWardrobe();

document.getElementById('exportPdf').onclick=()=>{
  exportOutfitPDF(window.__lastTrip, currentEngine);
};
