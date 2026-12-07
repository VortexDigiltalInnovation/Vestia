/**
 * Vestia v4.6 - Benchmark
 * Misura tempo di generateCandidates, planTrip, genetic optimizer.
 * Esegui: node vestia_v4.6_benchmark.mjs
 */

import { VestiaEngineV4 } from "./engine/js/vestia_engine.js";
import { GeneticTripOptimizer } from "./engine/js/vestia_optimizer.js";
import wardrobe from "./engine/vestia_sample-wardrobe-large.json" assert { type: "json" };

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

function bench(name, fn) {
  const start = performance.now();
  const result = fn();
  const end = performance.now();
  console.log(`${name}: ${(end-start).toFixed(2)} ms`);
  return result;
}

bench("generateCandidates", () => engine.generateCandidates(wardrobe, weather, activity, {}));

const itinerary = [{
  name: "Milano",
  days: Array.from({length: 5}, (_, i) => ({
    date: `2026-12-${10+i}`,
    weather,
    activities: [
      {eventKey: "work", timeOfDay: "day"},
      {eventKey: "casual", timeOfDay: "evening"}
    ]
  }))
}];

bench("planTrip (beam search)", () => engine.planTrip({ wardrobe, itinerary, luggage: { maxItems: 25, maxShoes: 2 }, laundry: { available: false } }));

const optimizer = new GeneticTripOptimizer(engine, { populationSize: 20, generations: 10 });
bench("genetic optimizer", async () => await optimizer.optimize({ wardrobe, itinerary, luggage: { maxItems: 25, maxShoes: 2 }, laundry: { available: false } }));
