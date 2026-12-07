/**
 * Vestia v4.4 - Profiles, NLP & Export
 * Aggiunge:
 * - A/B weight profiles (salvabili e commutabili)
 * - NLP leggero: testo libero -> styleTags / preferenze
 * - Export PDF arricchito con breakdown e motivazioni
 */

export class ProfileManager {
  constructor(key = 'vestia_profiles') {
    this.key = key;
  }

  load() {
    try { return JSON.parse(localStorage.getItem(this.key) || '{}'); } catch { return {}; }
  }

  save(profiles) { localStorage.setItem(this.key, JSON.stringify(profiles)); }

  saveProfile(name, weights) {
    const p = this.load();
    p[name] = weights;
    this.save(p);
    return p;
  }

  getProfile(name) {
    return this.load()[name] || null;
  }

  listProfiles() {
    return Object.keys(this.load());
  }
}

export class StyleNLP {
  constructor() {
    this.keywordMap = {
      "elegante": ["formal", "tailored"],
      "casual": ["casual", "relaxed"],
      "minimal": ["minimal", "clean"],
      "sportivo": ["active", "sport"],
      "colorato": ["colorful"],
      "sobrio": ["neutral", "minimal"],
      "comodo": ["comfort", "relaxed"],
      "viaggio": ["travel", "practical"],
      "ufficio": ["work", "smart-casual"],
      "sera": ["evening", "cocktail"]
    };
  }

  parse(text) {
    const t = (text || "").toLowerCase();
    const tags = [];
    Object.entries(this.keywordMap).forEach(([kw, tagList]) => {
      if (t.includes(kw)) tags.push(...tagList);
    });
    return Array.from(new Set(tags));
  }
}

export function exportOutfitPDF(trip, engine) {
  const w = window.open('', '_blank');
  if (!trip) { w.document.write('<h1>Nessun risultato</h1>'); return; }
  let html = `<html><head><title>Vestia — Itinerario</title><style>
    body{font-family:system-ui;padding:24px}
    .outfit{border:1px solid #ccc;padding:12px;margin-bottom:16px;border-radius:8px}
    .score{font-weight:bold;color:#2a7}
    ul{margin:4px 0}
  </style></head><body><h1>Vestia — Itinerario outfit</h1>`;
  trip.itinerary.forEach(loc => {
    html += `<h2>${loc.location}</h2>`;
    loc.dailyPlans.forEach(day => {
      html += `<h3>${day.label || day.date || 'Giornata'}</h3>`;
      const render = (o, label) => {
        if (!o) return '';
        return `<div class="outfit"><b>${label}</b> — punteggio <span class="score">${o.score}</span>
          <ul>${o.layers.map(i => `<li>${i.name} <small>(${i.slot})</small></li>`).join('')}</ul>
          <p><b>Punti di forza:</b> ${(o.reasons || []).join(' · ')}</p>
          <p><b>Rischi:</b> ${(o.risks || []).join(' · ')}</p>
          <p><b>Breakdown:</b> ${Object.entries(o.breakdown || {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>
        </div>`;
      };
      html += render(day.day, 'Giorno') + render(day.evening, 'Sera');
    });
  });
  html += `<script>window.onload=()=>window.print()</script></body></html>`;
  w.document.write(html);
  w.document.close();
}

export default { ProfileManager, StyleNLP, exportOutfitPDF };
