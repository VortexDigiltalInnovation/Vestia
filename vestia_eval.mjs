/**
 * Vestia v4.9 - Evaluation harness (FITB-style)
 * Esegui: node vestia_v4.9_eval.mjs
 */

import { VestiaEngineV4 } from "./engine/js/vestia_engine.js";
import { MLCompatibilityBridge, PairwiseFeatures } from "./engine/js/vestia_ml-bridge.js";
import wardrobe from "./engine/vestia_sample-wardrobe-large.json" assert { type: "json" };

const engine = new VestiaEngineV4({
  bodyShape: "rectangle",
  colorSeason: "cool-winter",
  stylePreferences: ["minimal", "smart-casual"],
  fitPreferences: "regular"
});

const bridge = new MLCompatibilityBridge(engine);
const weather = { tempC: 12, tempMin: 8, tempMax: 15, windKmh: 14, humidity: 65, rainProb: 45, uvIndex: 2 };
const activity = { eventKey: "work", timeOfDay: "day", walkingKm: 3 };

// simulate training: random pairs labeled by rule-based score
let trained = 0;
for (let i = 0; i < 200; i++) {
  const a = wardrobe[Math.floor(Math.random() * wardrobe.length)];
  const b = wardrobe[Math.floor(Math.random() * wardrobe.length)];
  if (a.id === b.id) continue;
  const embA = bridge.embedder.embed(a), embB = bridge.embedder.embed(b);
  const base = engine.pairScore(a, b).score;
  const label = base >= 75 ? 1 : 0;
  const features = PairwiseFeatures.compute(embA, embB);
  bridge.model.train(features, label);
  trained++;
}
console.log(`Addestrato su ${trained} coppie`);

// FITB evaluation: given top, rank bottoms
const tops = wardrobe.filter(i => i.slot === "top").slice(0, 3);
const bottoms = wardrobe.filter(i => i.slot === "bottom");
tops.forEach(top => {
  const ranked = bridge.evaluateFITB([top], bottoms, weather, activity);
  console.log(`Top ${top.name}: best bottom = ${ranked[0].item.name} (score ${ranked[0].score.toFixed(2)})`);
});
