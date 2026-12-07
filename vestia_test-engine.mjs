/**
 * Test motore con dati di esempio.
 * Esegui: node test-engine.mjs
 */

import { VestiaEngineV4 } from "./engine/js/vestia_engine.js";
import wardrobe from "./engine/vestia_sample-wardrobe-test.json" with { type: "json" };

const engine = new VestiaEngineV4({
  bodyShape: "rectangle",
  colorSeason: "cool-winter",
  stylePreferences: ["minimal", "smart-casual"],
  thermalSensitivity: 1,
  activityMet: 1.5,
  minCooldownDays: 2,
  fitPreferences: "regular",
  coveragePreference: 3,
  trendPreference: 0.6,
  feedback: { likes: [], dislikes: [] }
});

const weather = {
  tempC: 12, tempMin: 8, tempMax: 15,
  windKmh: 14, humidity: 65, rainProb: 45,
  precipMm: 0.4, uvIndex: 2, sunny: false
};

const activity = { eventKey: "work", timeOfDay: "day", walkingKm: 3, activityMet: 1.5 };

const candidates = engine.generateCandidates(wardrobe, weather, activity, {});

console.log("Candidate trovati:", candidates.length);
candidates.slice(0, 3).forEach((c, i) => {
  console.log(`\n#${i+1} score=${c.score}`);
  console.log("layers:", c.layers.map(l => l.name).join(" + "));
  console.log("breakdown:", c.breakdown);
  console.log("reasons:", c.reasons);
  console.log("risks:", c.risks);
});
