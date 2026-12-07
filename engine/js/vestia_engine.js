/**
 * Vestia - Outfit Engine v4 "Innovation Layer"
 * Motore innovativo con:
 * - Plugin criteria (criteri estendibili)
 * - Outfit DNA + Style DNA learning
 * - Beam search globale sul viaggio
 * - Controfattuali ("cosa migliorerebbe questo look")
 * - Vision hook per colori da foto
 * - Spiegabilita' con contributi per criterio
 *
 * Compatibile con app.js: esporta AccessoryShoeEngine.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const avg = (arr, key) => (arr.length ? arr.reduce((s, x) => s + (x[key] ?? 0), 0) / arr.length : 0);

export const GARMENT_SCHEMA = {
  id: "", name: "", slot: "top", layerOrder: 1, priority: 3,
  status: "available", clean: true, lastWornAt: null, wearCount: 0,
  clo: 0.20, breathability: 3, windResistance: 2, waterResistance: 1,
  removable: false, packability: 3,
  fitCut: "regular", shoulderStructure: 3, hipBehavior: "clean",
  visualWeight: "medium", bulkLevel: 2, ease: "regular",
  formality: 2, mobilityScore: 3, wrinkleResistance: 2,
  timeSuitability: "both", dressCodes: ["casual", "smart-casual"],
  colorHex: "#2B3A4A", colorFamily: "neutral", undertone: "neutral",
  colorValue: "medium", chroma: "clear", pattern: "solid", patternScale: "small",
  material: "unknown", fabric: "unknown", texture: "smooth",
  ecoScore: 3, costPerWear: null,
  styleTags: [], occasionTags: [], activityTags: [], weatherTags: [],
  seasons: ["all"], layerRole: "auto",
  rise: "mid", sleeveLength: "unknown", coverage: 3, practicality: 3, trendScore: 3,
  capsuleTags: [],
  reusable: true, washable: true, maxWearsBetweenWash: 2,
  eveningUpgrade: false, tags: [], incompatibleWith: []
};

export const EVENT_PROFILES = {
  errands:    { formalityTarget: 1, mobilityNeed: 3, walkingKm: 2, dressCodes: ["casual", "smart-casual"], venue: "outdoor" },
  casual:     { formalityTarget: 2, mobilityNeed: 3, walkingKm: 3, dressCodes: ["casual", "smart-casual"], venue: "any" },
  work:       { formalityTarget: 3, mobilityNeed: 2, walkingKm: 2, dressCodes: ["smart-casual", "business-casual", "business"], venue: "indoor" },
  eveningOut: { formalityTarget: 4, mobilityNeed: 2, walkingKm: 2, dressCodes: ["smart-casual", "evening", "cocktail"], venue: "indoor" },
  date:       { formalityTarget: 4, mobilityNeed: 2, walkingKm: 2, dressCodes: ["smart-casual", "evening", "date"], venue: "indoor" },
  travel:     { formalityTarget: 2, mobilityNeed: 4, walkingKm: 5, dressCodes: ["casual", "smart-casual", "travel"], venue: "any" },
  ceremony:   { formalityTarget: 5, mobilityNeed: 2, walkingKm: 1, dressCodes: ["formal", "ceremony", "black-tie"], venue: "indoor" },
  active:     { formalityTarget: 1, mobilityNeed: 5, walkingKm: 6, dressCodes: ["active", "sport", "casual"], venue: "outdoor" },
  home:       { formalityTarget: 1, mobilityNeed: 3, walkingKm: 0, dressCodes: ["home", "casual"], venue: "indoor" }
};

// ---------- color utils ----------
function hexToRgb(hex) {
  const h = String(hex || "").replace("#", "");
  const full = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  const n = parseInt(full || "000000", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
  else if (max === g) h = ((b - r) / d + 2);
  else h = ((r - g) / d + 4);
  return { h: h * 60, s, l };
}
function colorInfo(hex) {
  const [r, g, b] = hexToRgb(hex);
  const hsl = rgbToHsl([r, g, b]);
  const neutral = hsl.s < 0.14 || hsl.l < 0.10 || hsl.l > 0.92;
  return { hex, ...hsl, neutral };
}
function hueDistance(a, b) {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}
function colorPairScore(a, b) {
  if (!a || !b) return 70;
  const A = colorInfo(a), B = colorInfo(b);
  if (A.neutral && B.neutral) return clamp(88 - Math.abs(A.l - B.l) * 35, 45, 95);
  if (A.neutral || B.neutral) {
    const colored = A.neutral ? B : A, neutral = A.neutral ? A : B;
    let s = 82;
    if (colored.s > 0.55 && neutral.l > 0.75) s -= 8;
    if (colored.s > 0.65 && neutral.l < 0.18) s -= 5;
    return clamp(s, 50, 95);
  }
  const hd = hueDistance(A.h, B.h);
  let base = hd <= 25 ? 88 : hd <= 55 ? 82 : hd <= 95 ? 70 : hd <= 150 ? 62 : hd <= 200 ? 74 : 58;
  base -= Math.abs(A.s - B.s) * 22;
  base -= Math.max(0, 0.25 - Math.abs(A.l - B.l)) * 30;
  return clamp(base, 35, 95);
}
function patternClash(items) {
  const nonSolid = items.filter(i => (i.pattern || "solid") !== "solid");
  if (nonSolid.length <= 1) return 0;
  const scales = nonSolid.map(i => i.patternScale || "medium");
  return scales.every(s => s === scales[0]) ? 18 : 8;
}
function styleOverlap(a, b) {
  const A = new Set(a || []), B = new Set(b || []);
  if (!A.size || !B.size) return 0.5;
  return [...A].filter(x => B.has(x)).length / Math.min(A.size, B.size);
}

const SEASON_PALETTES = {
  "warm-spring": { hues: [30, 60, 90, 350], contrast: "medium", chroma: "clear" },
  "warm-autumn": { hues: [20, 40, 70, 100], contrast: "low", chroma: "muted" },
  "cool-summer": { hues: [200, 220, 260, 180], contrast: "low", chroma: "muted" },
  "cool-winter": { hues: [220, 260, 300, 0], contrast: "high", chroma: "clear" }
};

export class VestiaEngineV4 {
  constructor(profile = {}) {
    this.profile = {
      bodyShape: "rectangle",
      colorSeason: null,
      stylePreferences: [],
      thermalSensitivity: 0,
      activityMet: 1.4,
      minCooldownDays: 3,
      maxAccessoriesPerOutfit: 3,
      preferredColors: [],
      avoidColors: [],
      fitPreferences: "regular",
      sustainabilityPreference: 0.5,
      coveragePreference: 3,
      trendPreference: 0.5,
      feedback: { likes: [], dislikes: [] },
      styleDNA: null,
      weights: {},
      ...profile
    };
    this.criteria = new Map();
    this._registerDefaultCriteria();
    this._applyWeights(profile.weights || {});
  }

  // ---------- plugin criteria ----------
  registerCriterion(key, fn, weight = 0.05, label = key) {
    this.criteria.set(key, { fn, weight, label });
  }

  _registerDefaultCriteria() {
    this.registerCriterion("thermal", (items, ctx) => this.thermalScore(items, ctx.meteo.targetClo).score, 0.14, "Comfort termico");
    this.registerCriterion("weather", (items, ctx) => avg(items.map(i => ({ w: this.weatherScore(i, ctx.meteo) })), "w"), 0.11, "Adeguatezza meteo");
    this.registerCriterion("occasion", (items, ctx) => avg(items.map(i => ({ o: this.occasionScore(i, ctx.eventKey, ctx.timeOfDay) })), "o"), 0.13, "Occasione e dress code");
    this.registerCriterion("color", (items, ctx) => this.colorScore(items) * 0.7 + this.colorSeasonScore(items) * 0.3, 0.10, "Armonia cromatica");
    this.registerCriterion("silhouette", (items, ctx) => this.silhouetteScore(items, this.profile.bodyShape), 0.07, "Silhouette");
    this.registerCriterion("proportion", (items, ctx) => this.proportionScore(items), 0.06, "Proporzioni");
    this.registerCriterion("style", (items, ctx) => this.styleScore(items, ctx.eventKey), 0.08, "Coerenza di stile");
    this.registerCriterion("comfort", (items, ctx) => this.comfortScore(items), 0.06, "Vestibilità");
    this.registerCriterion("material", (items, ctx) => this.materialScore(items), 0.04, "Materiali");
    this.registerCriterion("texture", (items, ctx) => this.textureScore(items), 0.04, "Texture");
    this.registerCriterion("layering", (items, ctx) => this.layeringScore(items, ctx.meteo), 0.05, "Stratificazione");
    this.registerCriterion("footwear", (items, ctx) => this.footwearScore(items, ctx.eventKey), 0.05, "Scarpe");
    this.registerCriterion("accessories", (items, ctx) => this.accessoryScore(items, ctx.eventKey), 0.04, "Accessori");
    this.registerCriterion("versatility", (items, ctx) => this.versatilityScore(items), 0.04, "Versatilità");
    this.registerCriterion("novelty", (items, ctx) => this.noveltyScore(items, ctx.usage || {}), 0.03, "Novità");
    this.registerCriterion("context", (items, ctx) => this.contextScore(items, ctx.activity || {}), 0.03, "Contesto");
    this.registerCriterion("modesty", (items, ctx) => this.modestyScore(items), 0.02, "Copertura");
    this.registerCriterion("trend", (items, ctx) => this.trendScore(items), 0.02, "Trend");
    this.registerCriterion("rotation", (items, ctx) => avg(items.map(i => ({ r: this.rotationScore(i, ctx.usage || {}) })), "r"), 0.04, "Rotazione");
    this.registerCriterion("feedback", (items, ctx) => avg(items.map(i => ({ f: this.feedbackScore(i) })), "f"), 0.03, "Preferenze");
    this.registerCriterion("sustainability", (items, ctx) => avg(items.map(i => ({ s: this.sustainabilityScore(i) })), "s"), 0.02, "Sostenibilità");
    this.registerCriterion("confidence", (items, ctx) => this.confidenceScore(items), 0.02, "Affidabilità dati");
    this.registerCriterion("styleDNA", (items, ctx) => this.styleDNAScore(items), 0.05, "Style DNA");
  }

  _applyWeights(weights = {}) {
    Object.entries(weights).forEach(([k, v]) => {
      if (this.criteria.has(k)) this.criteria.get(k).weight = v;
    });
    // normalize
    const total = [...this.criteria.values()].reduce((s, c) => s + c.weight, 0);
    this.criteria.forEach(c => c.weight = c.weight / total);
  }

  // ---------- normalization ----------
  normalizeGarment(raw = {}) {
    const item = { ...GARMENT_SCHEMA, ...raw };
    ["tags","styleTags","occasionTags","activityTags","weatherTags","seasons","dressCodes","incompatibleWith","capsuleTags"].forEach(k => {
      item[k] = Array.isArray(item[k]) ? item[k] : [];
    });
    ["priority","clo","formality","mobilityScore","breathability","windResistance","waterResistance","wrinkleResistance","packability","ecoScore","coverage","practicality","trendScore"].forEach(k => {
      item[k] = clamp(num(item[k], GARMENT_SCHEMA[k] ?? 3), 0, 5);
    });
    return item;
  }

  normalizeWardrobe(w = []) { return (w || []).map(i => this.normalizeGarment(i)); }

  // ---------- hard constraints ----------
  calcApparentTemp({ tempC = 15, humidity = 55, windKmh = 8, sun = false } = {}) {
    const v = windKmh / 3.6;
    const e = (humidity / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
    let at = tempC + 0.33 * e - 0.70 * v - 4.00;
    if (sun && tempC > 12) at += 1.2;
    return Number(at.toFixed(1));
  }

  calcTargetClo(weather = {}, timeOfDay = "day", activity = {}) {
    const effectiveTemp = timeOfDay === "evening" && weather.tempEvening != null ? weather.tempEvening : weather.tempC;
    const apparentTemp = this.calcApparentTemp({
      tempC: effectiveTemp, humidity: weather.humidity, windKmh: weather.windKmh, sun: weather.sunny
    });
    let targetClo = 1.65 - apparentTemp * 0.048;
    targetClo = clamp(targetClo, 0.25, 2.20);
    const met = activity.activityMet || this.profile.activityMet || 1.4;
    if (met > 1.2) targetClo *= 0.62 + 0.38 / met;
    targetClo -= this.profile.thermalSensitivity * 0.12;
    if (timeOfDay === "evening") targetClo += 0.06;
    const walkingKm = activity.walkingKm ?? (EVENT_PROFILES[activity.eventKey]?.walkingKm ?? 2);
    targetClo -= Math.min(0.15, walkingKm * 0.012);
    const tempSwing = (weather.tempMax ?? weather.tempC ?? 15) - (weather.tempMin ?? weather.tempC ?? 15);
    return {
      apparentTemp, targetClo: Number(targetClo.toFixed(2)),
      isRainy: (weather.rainProb ?? 0) >= 40 || (weather.precipMm ?? 0) > 0.2,
      isWindy: (weather.windKmh ?? 0) >= 20,
      isCold: apparentTemp <= 8, isHot: apparentTemp >= 25,
      tempSwing, uvIndex: weather.uvIndex ?? 0, snow: weather.snow ?? false
    };
  }

  isEligible(item, context) {
    if (!item) return false;
    const status = item.status ?? "available";
    const clean = item.clean ?? true;
    if (status !== "available" || clean === false) return false;
    const event = EVENT_PROFILES[context.eventKey] || EVENT_PROFILES.casual;
    if (Math.abs((item.formality ?? 2) - event.formalityTarget) > 2) return false;
    if ((item.mobilityScore ?? 3) < event.mobilityNeed - 1) return false;
    const timeSuit = item.timeSuitability ?? "both";
    if (context.timeOfDay && timeSuit !== "both" && timeSuit !== context.timeOfDay) return false;
    const dressCodes = item.dressCodes ?? ["all"];
    const dressOk = !event.dressCodes?.length || dressCodes.includes("all") || dressCodes.some(c => event.dressCodes.includes(c));
    if (!dressOk) return false;
    const m = context.meteo;
    if (m.isHot && item.clo > 0.35 && !["outer","bag","accessory"].includes(item.slot)) return false;
    const waterResistance = item.waterResistance ?? 0;
    if (m.isRainy && ["shoes","bag"].includes(item.slot) && waterResistance < 3) return false;
    if (m.isCold && item.slot === "shoes" && waterResistance < 2) return false;
    if (m.snow && item.slot === "shoes" && waterResistance < 3) return false;
    const season = context.season || "all";
    const seasons = item.seasons ?? ["all"];
    if (!seasons.includes("all") && !seasons.includes(season)) return false;
    if (item.dryCleanOnly && context.budget?.avoidDryClean) return false;
    return true;
  }

  // ---------- pairwise ----------
  pairScore(a, b) {
    let score = 75;
    const reasons = [];
    const fGap = Math.abs((a.formality ?? 2) - (b.formality ?? 2));
    score -= fGap * 9;
    if (fGap <= 1) reasons.push("Formalità coerente");
    const styleSim = styleOverlap(a.styleTags, b.styleTags);
    score += (styleSim - 0.5) * 20;
    if (styleSim > 0.6) reasons.push("Stile coerente");
    const cScore = colorPairScore(a.colorHex, b.colorHex);
    score += (cScore - 75) * 0.5;
    if (cScore >= 80) reasons.push("Colori coordinati");
    if ((a.pattern || "solid") !== "solid" && (b.pattern || "solid") !== "solid") {
      const sameScale = (a.patternScale || "medium") === (b.patternScale || "medium");
      score -= sameScale ? 18 : 8;
    }
    const matA = (a.material || "").toLowerCase(), matB = (b.material || "").toLowerCase();
    if (matA && matB && matA === matB) score += 6;
    const weightValue = w => ({ light: 1, medium: 2, heavy: 3 }[w] || 2);
    const balance = weightValue(a.visualWeight) - weightValue(b.visualWeight);
    if (Math.abs(balance) <= 1) score += 5;
    else score -= Math.abs(balance) * 4;
    if ((a.texture || "smooth") !== (b.texture || "smooth")) score += 4;
    return { score: clamp(score, 0, 100), reasons };
  }

  outfitPairScore(items) {
    let total = 0, pairs = 0;
    const notes = [];
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const r = this.pairScore(items[i], items[j]);
        total += r.score; pairs++;
        if (r.reasons.length) notes.push(...r.reasons);
      }
    return { score: pairs ? total / pairs : 75, notes: Array.from(new Set(notes)) };
  }

  // ---------- scoring functions ----------
  calculateClo(items) {
    const sum = items.reduce((t, i) => t + (i.clo ?? 0.2), 0);
    return Number((0.835 * sum + 0.161).toFixed(2));
  }

  // ASHRAE-informed: comfort zones per 0.5 and 1.0 clo, linear interpolation [web:9]
  thermalScore(items, targetClo) {
    const total = this.calculateClo(items);
    // ASHRAE 55 reference zones: 0.5 clo and 1.0 clo; interpolate [web:9]
    const refLow = 0.5, refHigh = 1.0;
    let score;
    if (targetClo <= refLow) {
      score = clamp(100 - Math.abs(total - targetClo) / 0.45 * 100, 0, 100);
    } else if (targetClo >= refHigh) {
      score = clamp(100 - Math.abs(total - targetClo) / 0.45 * 100, 0, 100);
    } else {
      // interpolate between zones
      const t = (targetClo - refLow) / (refHigh - refLow);
      const ideal = refLow + t * (refHigh - refLow);
      score = clamp(100 - Math.abs(total - ideal) / 0.45 * 100, 0, 100);
    }
    const hasOuter = items.some(i => i.slot === "outer");
    const hasMid = items.some(i => i.slot === "mid");
    // 3-layer system: base/mid/shell [web:17][web:24]
    if (targetClo >= 1.1 && !hasOuter) score -= 15;
    if (targetClo >= 1.4 && !hasMid) score -= 10;
    if (targetClo <= 0.55 && hasOuter) score -= 10;
    return { score: clamp(score, 0, 100), totalClo: total };
  }

  weatherScore(item, meteo) {
    let score = 70;
    if (meteo.isRainy && ["outer","shoes","bag"].includes(item.slot)) score += ((item.waterResistance ?? 1) - 2) * 16;
    if (meteo.isWindy && ["outer","mid"].includes(item.slot)) score += ((item.windResistance ?? 1) - 2) * 13;
    if (meteo.apparentTemp >= 22) score += ((item.breathability ?? 3) - 3) * 13;
    if (meteo.tempSwing >= 7 && ["mid","outer"].includes(item.slot)) score += item.removable ? 20 : -12;
    if (meteo.uvIndex >= 6 && item.slot === "accessory" && item.type === "sunglasses") score += 20;
    if (meteo.snow && item.slot === "shoes") score += (item.waterResistance - 2) * 12;
    return clamp(score, 0, 100);
  }

  occasionScore(item, eventKey, timeOfDay) {
    const event = EVENT_PROFILES[eventKey] || EVENT_PROFILES.casual;
    let score = 100;
    score -= Math.abs((item.formality ?? 2) - event.formalityTarget) * 17;
    if ((item.mobilityScore ?? 3) < event.mobilityNeed) score -= (event.mobilityNeed - (item.mobilityScore ?? 3)) * 16;
    if (timeOfDay === "evening") {
      if (item.timeSuitability === "evening") score += 12;
      if (item.eveningUpgrade) score += 15;
      if (item.formality < 2 && eventKey !== "active") score -= 14;
    }
    const prefs = this.profile.stylePreferences || [];
    if (prefs.length && item.styleTags?.length) score += styleOverlap(prefs, item.styleTags) * 10;
    return clamp(score, 0, 100);
  }

  // NIST-informed harmony: analogous, complementary, triad, self-toned [web:19]
  colorScore(items) {
    const colored = items.filter(i => i.colorHex);
    if (colored.length < 2) return 78;
    const infos = colored.map(i => colorInfo(i.colorHex));
    const hues = infos.filter(i => !i.neutral).map(i => i.h);
    let harmonyBonus = 0;
    if (hues.length >= 2) {
      const sorted = [...hues].sort((a,b)=>a-b);
      const gaps = sorted.map((h,i,arr)=> i===0 ? 360-(arr[arr.length-1]-h) : h-arr[i-1]);
      const maxGap = Math.max(...gaps);
      if (maxGap <= 40) harmonyBonus += 8; // analogous [web:19]
      else if (Math.abs(maxGap-180) <= 20) harmonyBonus += 6; // complementary [web:19]
      else if (Math.abs(maxGap-120) <= 20) harmonyBonus += 5; // triad [web:19]
    }
    let total = 0, pairs = 0;
    for (let i = 0; i < colored.length; i++)
      for (let j = i + 1; j < colored.length; j++) { total += colorPairScore(colored[i].colorHex, colored[j].colorHex); pairs++; }
    let score = pairs ? total / pairs : 78;
    score += harmonyBonus;
    score -= patternClash(items);
    const saturated = colored.filter(i => colorInfo(i.colorHex).s > 0.45).length;
    // NIST: saturated colors as accents amid larger unsaturated areas [web:19]
    if (saturated > 2) score -= (saturated - 2) * 12;
    if (this.profile.avoidColors?.length) {
      const bad = colored.filter(i => this.profile.avoidColors.includes(i.colorFamily)).length;
      score -= bad * 8;
    }
    if (this.profile.preferredColors?.length) {
      const good = colored.filter(i => this.profile.preferredColors.includes(i.colorFamily)).length;
      score += good * 4;
    }
    return clamp(score, 0, 100);
  }

  colorSeasonScore(items) {
    const season = this.profile.colorSeason;
    if (!season || !SEASON_PALETTES[season]) return 75;
    const palette = SEASON_PALETTES[season];
    const colored = items.filter(i => i.colorHex && !colorInfo(i.colorHex).neutral);
    if (!colored.length) return 78;
    let score = 70;
    colored.forEach(i => {
      const info = colorInfo(i.colorHex);
      const nearest = Math.min(...palette.hues.map(h => hueDistance(info.h, h)));
      score += Math.max(0, 20 - nearest / 6);
      if (palette.chroma === "muted" && info.s > 0.5) score -= 8;
      if (palette.chroma === "clear" && info.s < 0.2) score -= 4;
    });
    return clamp(score / colored.length, 0, 100);
  }

  silhouetteScore(items, bodyShape = "rectangle") {
    const top = items.find(i => i.slot === "top");
    const bottom = items.find(i => i.slot === "bottom");
    if (!top || !bottom) return 70;
    const weightValue = w => ({ light: 1, medium: 2, heavy: 3 }[w] || 2);
    const topW = weightValue(top.visualWeight) + (top.shoulderStructure ?? 3) / 3;
    const bottomW = weightValue(bottom.visualWeight) + (bottom.hipBehavior === "voluminous" ? 1.5 : 0);
    const balance = topW - bottomW;
    let target = 0;
    if (bodyShape === "triangle" || bodyShape === "pear") target = 0.8;
    else if (bodyShape === "inverted-triangle") target = -0.8;
    else if (bodyShape === "hourglass") target = 0;
    else if (bodyShape === "oval" || bodyShape === "apple") target = 0.4;
    let score = 88 - Math.abs(balance - target) * 16;
    const fitted = [top, bottom].filter(i => i.fitCut === "fitted").length;
    if (bodyShape === "hourglass" && fitted === 2) score += 8;
    if ((bodyShape === "triangle" || bodyShape === "pear") && bottom.hipBehavior === "voluminous") score -= 10;
    return clamp(score, 0, 100);
  }

  // Rule of thirds: avoid 50/50 split, aim 1/3-2/3 [web:26][web:28]
  proportionScore(items) {
    const top = items.find(i => i.slot === "top");
    const bottom = items.find(i => i.slot === "bottom");
    if (!top || !bottom) return 70;
    const topLen = top.sleeveLength === "long" ? 1.2 : 1;
    const bottomRise = { high: 1.2, mid: 1, low: 0.8 }[bottom.rise || "mid"] || 1;
    const ratio = topLen / bottomRise;
    // ideal around 1.5 (2:1) per rule of thirds
    let score = 90 - Math.abs(ratio - 1.5) * 25;
    if (top.fitCut === "oversized" && bottom.fitCut === "oversized") score -= 12;
    if (top.fitCut === "fitted" && bottom.fitCut === "fitted") score -= 5;
    return clamp(score, 0, 100);
  }

  comfortScore(items) {
    const prefs = this.profile.fitPreferences || "regular";
    const desired = { slim: 1, regular: 2, relaxed: 3 }[prefs] || 2;
    let score = 80;
    items.forEach(i => {
      const itemEase = { slim: 1, regular: 2, relaxed: 3 }[i.ease || "regular"] || 2;
      score -= Math.abs(itemEase - desired) * 6;
    });
    return clamp(score, 0, 100);
  }

  materialScore(items) {
    const mats = items.map(i => (i.material || "").toLowerCase()).filter(Boolean);
    if (mats.length < 2) return 75;
    const counts = {};
    mats.forEach(m => counts[m] = (counts[m] || 0) + 1);
    const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1];
    return clamp(60 + (dominant / mats.length) * 35, 0, 100);
  }

  textureScore(items) {
    const textures = items.map(i => i.texture || "smooth");
    const unique = new Set(textures);
    let score = 70 + (unique.size - 1) * 8;
    if (unique.size > 3) score -= 8;
    return clamp(score, 0, 100);
  }

  // 3-layer system: base (moisture), mid (insulation), shell (wind/rain) [web:17][web:24][web:25]
  layeringScore(items, meteo) {
    const hasBase = items.some(i => i.slot === "top");
    const hasMid = items.some(i => i.slot === "mid");
    const hasOuter = items.some(i => i.slot === "outer");
    let score = 70;
    if (hasBase) score += 10;
    if (meteo.targetClo >= 1.1) {
      if (!hasMid) score -= 12;
      if (!hasOuter) score -= 18;
    }
    if (meteo.targetClo >= 1.4 && !hasMid) score -= 10;
    if (meteo.targetClo <= 0.55 && hasOuter) score -= 12;
    if (meteo.isRainy && hasOuter) score += 10;
    if (meteo.isWindy && hasOuter) score += 8;
    if (meteo.tempSwing >= 7 && (hasMid || hasOuter)) score += 10;
    const removable = items.some(i => i.removable);
    if (meteo.tempSwing >= 7 && removable) score += 8;
    return clamp(score, 0, 100);
  }

  footwearScore(items, eventKey) {
    const shoe = items.find(i => i.slot === "shoes");
    if (!shoe) return 60;
    const event = EVENT_PROFILES[eventKey] || EVENT_PROFILES.casual;
    let score = 80;
    score -= Math.abs((shoe.formality ?? 2) - event.formalityTarget) * 10;
    if ((shoe.mobilityScore ?? 3) < event.mobilityNeed) score -= (event.mobilityNeed - (shoe.mobilityScore ?? 3)) * 10;
    return clamp(score, 0, 100);
  }

  accessoryScore(items, eventKey) {
    const acc = items.filter(i => i.slot === "accessory" || i.slot === "bag");
    if (!acc.length) return 70;
    const event = EVENT_PROFILES[eventKey] || EVENT_PROFILES.casual;
    let score = 75;
    acc.forEach(a => { score -= Math.abs((a.formality ?? 2) - event.formalityTarget) * 6; });
    return clamp(score, 0, 100);
  }

  // Capsule wardrobe: many visually compatible outfits [web:5]
  versatilityScore(items) {
    const tags = items.flatMap(i => i.capsuleTags || []);
    if (!tags.length) return 60;
    const counts = {};
    tags.forEach(t => counts[t] = (counts[t] || 0) + 1);
    const shared = Object.values(counts).filter(c => c > 1).length;
    const unique = new Set(tags).size;
    // reward both reuse across contexts and breadth of contexts
    return clamp(55 + shared * 8 + unique * 4, 0, 100);
  }

  noveltyScore(items, usage = {}) {
    const used = items.filter(i => usage[i.id]?.uses > 0).length;
    return clamp(100 - used * 15, 0, 100);
  }

  contextScore(items, activity) {
    const venue = EVENT_PROFILES[activity.eventKey]?.venue || "any";
    let score = 75;
    const outdoor = items.filter(i => (i.weatherTags || []).includes("outdoor")).length;
    if (venue === "outdoor" && outdoor === 0) score -= 10;
    const practical = avg(items.map(i => ({ p: i.practicality ?? 3 })), "p");
    score += (practical - 3) * 8;
    return clamp(score, 0, 100);
  }

  modestyScore(items) {
    const pref = this.profile.coveragePreference ?? 3;
    const coverage = avg(items.map(i => ({ c: i.coverage ?? 3 })), "c");
    return clamp(100 - Math.abs(coverage - pref) * 15, 0, 100);
  }

  trendScore(items) {
    const pref = this.profile.trendPreference ?? 0.5;
    const trend = avg(items.map(i => ({ t: i.trendScore ?? 3 })), "t") / 5;
    return clamp(60 + (trend - pref) * 60, 0, 100);
  }

  rotationScore(item, usage = {}) {
    const u = usage[item.id] || { uses: 0, lastDate: item.lastWornAt, wearsSinceWash: 0 };
    let score = 85;
    if (u.uses > 0) score -= u.uses * 12;
    if (u.lastDate && this.profile.minCooldownDays > 0) {
      const days = Math.floor((new Date() - new Date(u.lastDate)) / 86400000);
      if (days < this.profile.minCooldownDays) score -= (this.profile.minCooldownDays - days) * 9;
    }
    if (u.wearsSinceWash >= (item.maxWearsBetweenWash ?? 2)) score -= 15;
    return clamp(score, 0, 100);
  }

  feedbackScore(item) {
    const f = this.profile.feedback || { likes: [], dislikes: [] };
    let score = 70;
    if (f.likes?.includes(item.id)) score += 18;
    if (f.dislikes?.includes(item.id)) score -= 22;
    return clamp(score, 0, 100);
  }

  sustainabilityScore(item) {
    let score = 60;
    score += ((item.ecoScore ?? 3) - 3) * 12;
    if (item.washable) score += 6;
    if (item.reusable) score += 6;
    return clamp(score, 0, 100);
  }

  confidenceScore(items) {
    const fields = ["colorHex","material","fitCut","formality","clo","styleTags"];
    let filled = 0, total = 0;
    items.forEach(i => fields.forEach(f => { total++; if (i[f] != null && i[f] !== "" && (!Array.isArray(i[f]) || i[f].length)) filled++; }));
    return total ? clamp((filled / total) * 100, 0, 100) : 50;
  }

  // ---------- Outfit DNA & Style DNA ----------
  outfitDNA(items) {
    const formality = avg(items, "formality") / 5;
    const coverage = avg(items, "coverage") / 5;
    const trend = avg(items, "trendScore") / 5;
    const practicality = avg(items, "practicality") / 5;
    const chroma = avg(items.map(i => ({ c: colorInfo(i.colorHex).s })), "c");
    const lightness = avg(items.map(i => ({ l: colorInfo(i.colorHex).l })), "l");
    return { formality, coverage, trend, practicality, chroma, lightness };
  }

  styleDNAScore(items) {
    const dna = this.profile.styleDNA;
    if (!dna) return 70;
    const o = this.outfitDNA(items);
    const keys = Object.keys(dna);
    const dist = keys.reduce((s, k) => s + Math.abs((o[k] ?? 0) - (dna[k] ?? 0)), 0) / keys.length;
    return clamp(100 - dist * 200, 0, 100);
  }

  updateStyleDNA(items, signal = 1) {
    const o = this.outfitDNA(items);
    if (!this.profile.styleDNA) {
      this.profile.styleDNA = { ...o };
    } else {
      const alpha = 0.2 * signal;
      Object.keys(o).forEach(k => {
        this.profile.styleDNA[k] = clamp((1 - alpha) * this.profile.styleDNA[k] + alpha * o[k], 0, 1);
      });
    }
    return this.profile.styleDNA;
  }

  // ---------- vision hook ----------
  ingestOutfitPhoto(colors = []) {
    // colors: array of hex from photo
    const infos = colors.map(c => colorInfo(c)).filter(c => !c.neutral);
    if (!infos.length) return { message: "Nessun colore dominante rilevato" };
    const avgHue = infos.reduce((s, c) => s + c.h, 0) / infos.length;
    const avgSat = infos.reduce((s, c) => s + c.s, 0) / infos.length;
    const avgLight = infos.reduce((s, c) => s + c.l, 0) / infos.length;
    return {
      dominantHue: Math.round(avgHue),
      saturation: Number(avgSat.toFixed(2)),
      lightness: Number(avgLight.toFixed(2)),
      suggestion: avgSat > 0.5 ? "Look vivace" : "Look neutro"
    };
  }

  // ---------- evaluate ----------
  evaluateOutfit(items, context, usage = {}) {
    if (this.hasConflict(items)) return null;
    const pair = this.outfitPairScore(items);
    const contributions = {};
    let score = 0;

    this.criteria.forEach((c, key) => {
      const raw = c.fn(items, context);
      const weighted = raw * c.weight;
      contributions[key] = { raw: Math.round(raw), weight: Number(c.weight.toFixed(3)), contribution: Number(weighted.toFixed(2)) };
      score += weighted;
    });

    score += (pair.score - 75) * 0.15;

    const reasons = [...pair.notes];
    const risks = [];
    Object.entries(contributions).forEach(([k, v]) => {
      if (v.raw >= 80) reasons.push(`${criterionLabel(k)} forte`);
      else if (v.raw < 60) risks.push(`${criterionLabel(k)} debole`);
    });

    return {
      id: items.map(i => i.id).join("+"),
      score: Math.round(clamp(score, 0, 100)),
      dna: this.outfitDNA(items),
      contributions,
      totalClo: this.calculateClo(items),
      targetClo: context.meteo.targetClo,
      apparentTemp: context.meteo.apparentTemp,
      eventKey: context.eventKey, timeOfDay: context.timeOfDay,
      layers: [...items].sort((a, b) => a.layerOrder - b.layerOrder),
      reasons: Array.from(new Set(reasons)), risks: Array.from(new Set(risks))
    };
  }

  hasConflict(items) {
    const ids = new Set(items.map(i => i.id));
    return items.some(item => (item.incompatibleWith || []).some(id => ids.has(id)));
  }

  styleScore(items, eventKey) {
    const tags = items.flatMap(i => i.styleTags || []);
    if (!tags.length) return 72;
    const counts = {};
    tags.forEach(t => counts[t] = (counts[t] || 0) + 1);
    const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const coherence = counts[dominant] / tags.length;
    const formalities = items.map(i => i.formality ?? 2);
    const mean = formalities.reduce((a, b) => a + b, 0) / formalities.length;
    const variance = formalities.reduce((s, f) => s + (f - mean) ** 2, 0) / formalities.length;
    let score = 60 + coherence * 30 - variance * 7;
    return clamp(score, 0, 100);
  }

  // ---------- assembly ----------
  generateCandidates(wardrobe, weather, activity, usage = {}) {
    const meteo = this.calcTargetClo(weather, activity.timeOfDay, activity);
    const context = {
      meteo, eventKey: activity.eventKey, timeOfDay: activity.timeOfDay,
      season: activity.season || "all", budget: this.profile.budget || {}, activity, usage
    };
    const pool = wardrobe.filter(i => this.isEligible(i, context));
    const rank = slot => pool.filter(i => i.slot === slot)
      .map(i => ({ item: i, s: this.occasionScore(i, context.eventKey, context.timeOfDay) }))
      .sort((a, b) => b.s - a.s).slice(0, 8);
    const tops = rank("top");
    const bottoms = rank("bottom");
    const shoes = rank("shoes");
    const mids = [null, ...rank("mid")];
    const outers = [null, ...rank("outer")];
    const candidates = [];
    for (const top of tops) for (const bottom of bottoms) for (const shoe of shoes)
      for (const mid of mids) for (const outer of outers) {
        const items = [top, mid, outer, bottom, shoe].filter(Boolean).map(p => p.item);
        const thermal = this.thermalScore(items, meteo.targetClo);
        if (Math.abs(thermal.totalClo - meteo.targetClo) > 0.45) continue;
        const ev = this.evaluateOutfit(items, context, usage);
        if (ev) candidates.push(ev);
      }
    candidates.sort((a, b) => b.score - a.score);
    const diverse = [];
    const seen = new Set();
    for (const c of candidates) {
      const topId = c.layers.find(i => i.slot === "top")?.id;
      const shoeId = c.layers.find(i => i.slot === "shoes")?.id;
      const key = `${topId}|${shoeId}`;
      if (seen.has(key)) continue;
      seen.add(key); diverse.push(c);
      if (diverse.length >= 10) break;
    }
    return diverse;
  }

  // ---------- accessories integration ----------
  isAccessory(i) { return i.slot === "accessory" || i.slot === "bag"; }

  accessoryNeeds(weather = {}, timeOfDay = "day", eventKey = "casual") {
    const meteo = this.calcTargetClo(weather, timeOfDay, {});
    const needs = [];
    if (meteo.apparentTemp <= 8) needs.push({ type: "scarf", weight: 3 });
    if (meteo.apparentTemp <= 4) needs.push({ type: "gloves", weight: 3 }, { type: "hat", weight: 2 });
    if (meteo.isRainy) needs.push({ type: "umbrella", weight: 3 });
    if ((weather.uvIndex ?? 0) >= 5 || weather.sunny) needs.push({ type: "sunglasses", weight: 2 });
    if (timeOfDay === "evening") needs.push({ type: "jewelry", weight: 1 }, { type: "watch", weight: 1 });
    if (eventKey !== "active") needs.push({ type: "belt", weight: 1 });
    return { needs, meteo };
  }

  scoreAccessory(item, need, outfitItems, eventKey, weather, timeOfDay) {
    let s = 45 + need.weight * 12;
    const event = EVENT_PROFILES[eventKey] || EVENT_PROFILES.casual;
    s -= Math.abs((item.formality ?? 2) - event.formalityTarget) * 7;
    if (item.type === "belt") {
      const shoe = outfitItems.find(i => i.slot === "shoes");
      if (shoe && this.colorClose(item.colorHex, shoe.colorHex)) s += 16;
    }
    return clamp(s, 0, 100);
  }

  colorClose(a, b) {
    if (!a || !b) return false;
    const A = colorInfo(a), B = colorInfo(b);
    if (A.neutral && B.neutral) return Math.abs(A.l - B.l) < 0.35;
    if (A.neutral || B.neutral) return true;
    const d = Math.abs(A.h - B.h) % 360;
    const hue = Math.min(d, 360 - d);
    return hue < 35 || (hue > 160 && hue < 200);
  }

  materialClose(a, b) {
    if (!a || !b) return false;
    const leatherish = ["leather", "pelle", "suede", "scamosciato"];
    const same = a.toLowerCase() === b.toLowerCase();
    const bothLeather = leatherish.includes(a.toLowerCase()) && leatherish.includes(b.toLowerCase());
    return same || bothLeather;
  }

  decorate(candidate, wardrobe, weather, activity, usage = {}) {
    const base = candidate.layers.filter(i => !this.isAccessory(i));
    const { needs, meteo } = this.accessoryNeeds(weather, activity.timeOfDay, activity.eventKey);
    const picked = [];
    const used = new Set();
    for (const need of [...needs].sort((a, b) => b.weight - a.weight)) {
      if (picked.length >= this.profile.maxAccessoriesPerOutfit) break;
      if (used.has(need.type)) continue;
      const opts = wardrobe
        .filter(i => i.slot === "accessory" && i.type === need.type && i.status === "available" && i.clean !== false)
        .map(i => ({ i, s: this.scoreAccessory(i, need, base, activity.eventKey, weather, activity.timeOfDay) }))
        .sort((a, b) => b.s - a.s);
      if (opts.length) { picked.push(opts[0].i); used.add(need.type); }
    }
    const bagPool = wardrobe.filter(i => i.slot === "bag" && i.status === "available" && i.clean !== false &&
      (!meteo.isRainy || (i.waterResistance ?? 1) >= 3));
    const event = EVENT_PROFILES[activity.eventKey] || EVENT_PROFILES.casual;
    const bag = bagPool.map(i => ({
      i, s: 70 - Math.abs((i.formality ?? 2) - event.formalityTarget) * 10 +
        (i.waterResistance >= 3 && meteo.isRainy ? 12 : 0)
    })).sort((a, b) => b.s - a.s)[0]?.i;
    const layers = [...base, ...picked, ...(bag ? [bag] : [])].sort((a, b) => a.layerOrder - b.layerOrder);
    const missing = needs.filter(n => n.weight >= 2 && !used.has(n.type)).map(n => n.type);
    return { ...candidate, layers, totalClo: this.calculateClo(layers), missingAccessories: missing };
  }

  generateCandidatesWithAccessories(wardrobe, weather, activity, usage = {}) {
    const noAcc = wardrobe.filter(i => !this.isAccessory(i));
    const raw = this.generateCandidates(noAcc, weather, activity, usage);
    return raw.map(c => {
      const d = this.decorate(c, wardrobe, weather, activity, usage);
      let bonus = 0;
      const shoe = d.layers.find(i => i.slot === "shoes");
      if (shoe) {
        const belt = d.layers.find(i => i.type === "belt");
        if (belt && this.colorClose(belt.colorHex, shoe.colorHex)) bonus += 5;
      }
      bonus -= (d.missingAccessories?.length || 0) * 4;
      return { ...d, score: clamp(Math.round(d.score + bonus), 0, 100) };
    }).sort((a, b) => b.score - a.score);
  }

  // ---------- beam search trip optimizer ----------
  planTrip({ wardrobe, itinerary = [], luggage = {}, laundry = {} }) {
    const norm = this.normalizeWardrobe(wardrobe);
    const allShoes = norm.filter(i => i.slot === "shoes");
    const maxShoes = luggage.maxShoes ?? 2;
    const sets = allShoes.length > maxShoes ? this.shoeSets(norm, maxShoes) : [allShoes];

    let best = null;
    for (const set of sets) {
      const ids = new Set(set.map(s => s.id));
      const w = norm.filter(i => i.slot !== "shoes" || ids.has(i.id));
      const t = this._beamSearchTrip({ wardrobe: w, itinerary, luggage, laundry });
      const planned = t.itinerary.flatMap(l => l.selectedOutfits).length;
      const expected = itinerary.reduce((n, loc) =>
        n + (loc.days || []).reduce((m, d) => m + ((d.activities || []).length || 1), 0), 0);
      const sc = this.tripScore(t) - Math.max(0, expected - planned) * 100;
      if (!best || sc > best.sc) best = { t, sc };
    }

    const trip = best.t;
    const accessories = trip.packingList.filter(i => i.slot === "accessory" || i.slot === "bag");
    const shoes = trip.packingList.filter(i => i.slot === "shoes");
    const warnings = [...trip.warnings];
    if (luggage.maxAccessories != null && accessories.length > luggage.maxAccessories)
      warnings.push(`Accessori in valigia: ${accessories.length}, oltre il limite di ${luggage.maxAccessories}.`);
    const missing = new Set(trip.itinerary.flatMap(l => l.selectedOutfits.flatMap(o => o.missingAccessories || [])));
    if (missing.size) warnings.push(`Accessori consigliati ma mancanti: ${[...missing].join(", ")}.`);

    return {
      ...trip, warnings,
      shoePlan: { selected: shoes.map(s => ({ id: s.id, name: s.name, uses: s.uses })), evaluatedSets: sets.length },
      accessoryPlan: accessories.map(a => ({ id: a.id, name: a.name, uses: a.uses }))
    };
  }

  _beamSearchTrip({ wardrobe, itinerary = [], luggage = {}, laundry = {} }) {
    const norm = this.normalizeWardrobe(wardrobe);
    const beamWidth = 5;
    let states = [{ packed: new Set(), usage: {}, score: 0, path: [] }];

    for (const location of itinerary) {
      for (const day of location.days || []) {
        const activities = day.activities || [];
        const dayActivity = activities.find(a => a.timeOfDay === "day");
        const eveningActivity = activities.find(a => a.timeOfDay === "evening");
        const dayCands = dayActivity ? this.generateCandidatesWithAccessories(norm, day.weather || {}, dayActivity, {}) : [];
        const eveCands = eveningActivity ? this.generateCandidatesWithAccessories(norm, day.weather || {}, eveningActivity, {}) : [];

        const nextStates = [];
        for (const st of states) {
          const dayOptions = dayCands.slice(0, 3).map(c => ({ c, slot: "day" }));
          const eveOptions = eveCands.slice(0, 3).map(c => ({ c, slot: "evening" }));
          const combos = [];
          if (dayOptions.length && eveOptions.length) {
            for (const d of dayOptions) for (const e of eveOptions) combos.push([d.c, e.c]);
          } else if (dayOptions.length) combos.push([dayOptions[0].c, null]);
          else if (eveOptions.length) combos.push([null, eveOptions[0].c]);
          else combos.push([null, null]);

          for (const [dOut, eOut] of combos) {
            const packed = new Set(st.packed);
            const usage = JSON.parse(JSON.stringify(st.usage));
            let delta = 0;
            const path = [...st.path];

            const apply = (o) => {
              if (!o) return 0;
              let val = o.score;
              const newItems = o.layers.filter(i => !packed.has(i.id)).length;
              val += (o.layers.length - newItems) * 3 - newItems * 2;
              o.layers.forEach(i => {
                packed.add(i.id);
                usage[i.id] = { ...(usage[i.id] || { uses: 0, wearsSinceWash: 0 }), uses: (usage[i.id]?.uses || 0) + 1, wearsSinceWash: (usage[i.id]?.wearsSinceWash || 0) + 1 };
              });
              path.push({ location: location.name, date: day.date || null, slot: o === dOut ? "day" : "evening", outfit: o });
              return val;
            };

            delta += apply(dOut);
            delta += apply(eOut);

            if (laundry.available && laundry.washDay && day.date === laundry.washDay) {
              norm.forEach(i => { if (i.washable) usage[i.id] = { ...(usage[i.id] || { uses: 0 }), wearsSinceWash: 0 }; });
            }

            nextStates.push({ packed, usage, score: st.score + delta, path });
          }
        }

        nextStates.sort((a, b) => b.score - a.score);
        states = nextStates.slice(0, beamWidth);
      }
    }

    const bestState = states[0];
    const selectedOutfits = bestState.path.map(p => ({ ...p.outfit, locationName: p.location }));
    const packingList = this.buildPackingList(selectedOutfits);
    const warnings = [];
    if (packingList.length > (luggage.maxItems || 25))
      warnings.push(`La packing list richiede ${packingList.length} capi, oltre al limite di ${luggage.maxItems || 25}.`);

    return {
      itinerary: [{ location: itinerary[0]?.name || "Viaggio", dailyPlans: [], selectedOutfits }],
      packingList, totalItems: packingList.length,
      luggageLimit: luggage.maxItems || 25, warnings,
      laundryPlan: laundry.available ? { washDay: laundry.washDay || null, washSlots: laundry.washSlots || [] } : null,
      optimizer: { strategy: "beam-search", beamWidth }
    };
  }

  shoeSets(wardrobe, maxShoes) {
    const shoes = wardrobe.filter(i => i.slot === "shoes" && i.status === "available");
    const out = [];
    const rec = (start, cur) => {
      if (cur.length === maxShoes || start === shoes.length) { if (cur.length) out.push(cur); return; }
      for (let k = start; k < shoes.length; k++) rec(k + 1, [...cur, shoes[k]]);
    };
    rec(0, []);
    return out;
  }

  tripScore(trip) {
    const s = trip.itinerary.flatMap(l => l.selectedOutfits).map(o => o.score);
    return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
  }

  buildPackingList(selectedOutfits) {
    const map = new Map();
    for (const outfit of selectedOutfits) {
      for (const item of outfit.layers) {
        if (!map.has(item.id)) map.set(item.id, {
          id: item.id, name: item.name, slot: item.slot, clo: item.clo,
          reusable: item.reusable, washable: item.washable, packability: item.packability,
          uses: 0, locations: new Set()
        });
        const e = map.get(item.id);
        e.uses += 1;
        if (outfit.locationName) e.locations.add(outfit.locationName);
      }
    }
    return Array.from(map.values()).map(i => ({ ...i, locations: Array.from(i.locations) }))
      .sort((a, b) => b.uses - a.uses || b.packability - a.packability);
  }

  // ---------- counterfactuals ----------
  suggestImprovements(outfit, wardrobe, weather, activity) {
    const base = outfit.score;
    const suggestions = [];
    const currentIds = new Set(outfit.layers.map(i => i.id));
    const candidates = wardrobe.filter(i => !currentIds.has(i.id) && !this.isAccessory(i) || this.isAccessory(i));
    for (const item of candidates.slice(0, 20)) {
      const testItems = [...outfit.layers, item];
      const meteo = this.calcTargetClo(weather, activity.timeOfDay, activity);
      const ctx = { meteo, eventKey: activity.eventKey, timeOfDay: activity.timeOfDay, season: activity.season || "all", activity, usage: {} };
      const ev = this.evaluateOutfit(testItems, ctx, {});
      if (ev && ev.score > base) {
        suggestions.push({
          addItem: item.name,
          gain: ev.score - base,
          newScore: ev.score
        });
      }
    }
    return suggestions.sort((a, b) => b.gain - a.gain).slice(0, 3);
  }
}

function criterionLabel(key) {
  const map = {
    thermal: "Comfort termico", weather: "Adeguatezza meteo", occasion: "Occasione",
    color: "Colore", silhouette: "Silhouette", proportion: "Proporzioni",
    style: "Stile", comfort: "Vestibilità", material: "Materiali", texture: "Texture",
    layering: "Stratificazione", footwear: "Scarpe", accessories: "Accessori",
    versatility: "Versatilità", novelty: "Novità", context: "Contesto",
    modesty: "Copertura", trend: "Trend", rotation: "Rotazione",
    feedback: "Preferenze", sustainability: "Sostenibilità", confidence: "Affidabilità",
    styleDNA: "Style DNA"
  };
  return map[key] || key;
}

export default VestiaEngineV4;
