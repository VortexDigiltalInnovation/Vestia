/**
 * Vestia v4.7 - Learning, Completion & Weekly Planner
 * Aggiunge:
 * - CompatibilityLearner: impara preferenze pairwise dai feedback
 * - OutfitCompleter: completa outfit parziali
 * - WeeklyPlanner: pianifica l'intera settimana
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

export class CompatibilityLearner {
  constructor(key = 'vestia_pair_affinity') {
    this.key = key;
  }

  load() {
    try { return JSON.parse(localStorage.getItem(this.key) || '{}'); } catch { return {}; }
  }

  save(data) { localStorage.setItem(this.key, JSON.stringify(data)); }

  // record: user prefers outfitA over outfitB
  recordPreference(outfitA, outfitB, signal = 1) {
    const data = this.load();
    const itemsA = outfitA.layers.map(i => i.id);
    const itemsB = outfitB.layers.map(i => i.id);
    itemsA.forEach(a => itemsB.forEach(b => {
      const key = [a, b].sort().join('|');
      data[key] = (data[key] || 0) + signal;
    }));
    this.save(data);
    return data;
  }

  getAffinity(idA, idB) {
    const key = [idA, idB].sort().join('|');
    return this.load()[key] || 0;
  }
}

export class OutfitCompleter {
  constructor(engine) {
    this.engine = engine;
  }

  // complete a partial outfit (e.g., only top) with best missing items
  complete(partialItems, wardrobe, weather, activity, usage = {}) {
    const meteo = this.engine.calcTargetClo(weather, activity.timeOfDay, activity);
    const context = { meteo, eventKey: activity.eventKey, timeOfDay: activity.timeOfDay, season: activity.season || "all", budget: this.profile?.budget || {}, activity, usage };
    const pool = wardrobe.filter(i => this.engine.isEligible(i, context));
    const have = new Set(partialItems.map(i => i.id));
    const needed = ["top","mid","outer","bottom","shoes"].filter(slot => !partialItems.some(i => i.slot === slot));
    const completed = [...partialItems];

    for (const slot of needed) {
      const candidates = pool.filter(i => i.slot === slot && !have.has(i.id))
        .map(i => ({ i, s: this.engine.occasionScore(i, activity.eventKey, activity.timeOfDay) }))
        .sort((a, b) => b.s - a.s);
      if (candidates.length) {
        completed.push(candidates[0].i);
        have.add(candidates[0].i.id);
      }
    }

    const ev = this.engine.evaluateOutfit(completed, context, usage);
    return ev ? { ...ev, completedItems: completed.filter(i => !partialItems.some(p => p.id === i.id)) } : null;
  }
}

export class WeeklyPlanner {
  constructor(engine) {
    this.engine = engine;
  }

  // days: [{date, events: [{eventKey, timeOfDay}], weather}]
  planWeek({ wardrobe, days = [], luggage = {}, laundry = {} }) {
    const itinerary = [{
      name: "Settimana",
      days: days.map(d => ({
        date: d.date,
        weather: d.weather || {},
        activities: (d.events || []).map(e => ({ eventKey: e.eventKey, timeOfDay: e.timeOfDay }))
      }))
    }];
    return this.engine.planTrip({ wardrobe, itinerary, luggage, laundry });
  }
}

export function enhanceEngineV47(engine, options = {}) {
  const learner = new CompatibilityLearner(options.learnerKey || 'vestia_pair_affinity');
  const completer = new OutfitCompleter(engine);
  const planner = new WeeklyPlanner(engine);

  // integrate learner into pairScore
  const originalPairScore = engine.pairScore.bind(engine);
  engine.pairScore = function(a, b) {
    const base = originalPairScore(a, b);
    const affinity = learner.getAffinity(a.id, b.id);
    return { ...base, score: Math.max(0, Math.min(100, base.score + affinity * 2)) };
  };

  engine.compatibilityLearner = learner;
  engine.outfitCompleter = completer;
  engine.weeklyPlanner = planner;

  return engine;
}

export default enhanceEngineV47;
