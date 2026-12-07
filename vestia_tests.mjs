/**
 * Vestia v4.3 - Test suite
 * Esegui: node vestia_v4.3_tests.mjs
 */

import { VestiaEngineV4 } from "./engine/js/vestia_engine.js";
import wardrobe from "./engine/vestia_sample-wardrobe-test.json" assert { type: "json" };

const engine = new VestiaEngineV4({
  bodyShape: "rectangle",
  colorSeason: "cool-winter",
  stylePreferences: ["minimal", "smart-casual"],
  thermalSensitivity: 1,
  activityMet: 1.5,
  fitPreferences: "regular"
});

const weather = { tempC: 12, tempMin: 8, tempMax: 15, windKmh: 14, humidity: 65, rainProb: 45, uvIndex: 2 };
const activity = { eventKey: "work", timeOfDay: "day", walkingKm: 3 };

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`✅ ${name}`); }
  catch (e) { failed++; console.error(`❌ ${name}: ${e.message}`); }
}

test("genera candidati", () => {
  const c = engine.generateCandidates(wardrobe, weather, activity, {});
  if (!c.length) throw new Error("nessun candidato");
});

test("thermal score range", () => {
  const items = wardrobe.slice(0, 5);
  const t = engine.thermalScore(items, 1.0);
  if (t.score < 0 || t.score > 100) throw new Error("score out of range");
});

test("color score range", () => {
  const items = wardrobe.slice(0, 5);
  const s = engine.colorScore(items);
  if (s < 0 || s > 100) throw new Error("score out of range");
});

test("outfit DNA keys", () => {
  const items = wardrobe.slice(0, 5);
  const dna = engine.outfitDNA(items);
  ["formality","coverage","trend","practicality","chroma","lightness"].forEach(k => {
    if (!(k in dna)) throw new Error(`missing ${k}`);
  });
});

test("style DNA update", () => {
  const items = wardrobe.slice(0, 5);
  const before = JSON.stringify(engine.profile.styleDNA);
  engine.updateStyleDNA(items, 1);
  const after = JSON.stringify(engine.profile.styleDNA);
  if (before === after) throw new Error("DNA non aggiornato");
});

test("vision hook", () => {
  const res = engine.ingestOutfitPhoto(["#FF0000", "#00FF00"]);
  if (!res.dominantHue && res.dominantHue !== 0) throw new Error("no hue");
});

test("plugin criterion", () => {
  engine.registerCriterion("test", () => 80, 0.05, "Test");
  const items = wardrobe.slice(0, 5);
  const ctx = { meteo: engine.calcTargetClo(weather, "day", activity), eventKey: "work", timeOfDay: "day", usage: {}, activity };
  const ev = engine.evaluateOutfit(items, ctx, {});
  if (!ev.contributions.test) throw new Error("criterion non integrato");
});

console.log(`\n${passed} passati, ${failed} falliti`);
