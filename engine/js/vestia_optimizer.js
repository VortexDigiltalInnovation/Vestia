/**
 * Vestia v4.3 - Advanced Trip Optimizer
 * Sostituisce/affianca il beam search con un algoritmo genetico:
 * - popolazione di sequenze di outfit
 * - fitness = qualita' outfit - costo packing + diversita'
 * - selezione, crossover, mutazione
 * - supporto laundry e vincoli bagaglio
 *
 * Compatibile con VestiaEngineV4 (vestia_engine.js).
 */

export class GeneticTripOptimizer {
  constructor(engine, options = {}) {
    this.engine = engine;
    this.populationSize = options.populationSize || 20;
    this.generations = options.generations || 10;
    this.mutationRate = options.mutationRate || 0.2;
    this.crossoverRate = options.crossoverRate || 0.7;
  }

  async optimize({ wardrobe, itinerary = [], luggage = {}, laundry = {} }) {
    const norm = this.engine.normalizeWardrobe(wardrobe);
    // precompute candidate outfits per day/slot
    const dayCandidates = [];
    for (const location of itinerary) {
      for (const day of location.days || []) {
        const activities = day.activities || [];
        const dayActivity = activities.find(a => a.timeOfDay === "day");
        const eveningActivity = activities.find(a => a.timeOfDay === "evening");
        dayCandidates.push({
          location: location.name,
          date: day.date || null,
          weather: day.weather || {},
          dayCands: dayActivity ? this.engine.generateCandidatesWithAccessories(norm, day.weather || {}, dayActivity, {}) : [],
          eveCands: eveningActivity ? this.engine.generateCandidatesWithAccessories(norm, day.weather || {}, eveningActivity, {}) : []
        });
      }
    }

    // init population: random sequences
    let population = [];
    for (let i = 0; i < this.populationSize; i++) {
      population.push(this._randomSequence(dayCandidates));
    }

    let best = null;
    for (let gen = 0; gen < this.generations; gen++) {
      // evaluate fitness
      const scored = population.map(seq => ({ seq, fitness: this._fitness(seq, dayCandidates, luggage, laundry) }));
      scored.sort((a, b) => b.fitness - a.fitness);
      if (!best || scored[0].fitness > best.fitness) best = scored[0];

      // selection: top half
      const survivors = scored.slice(0, Math.ceil(this.populationSize / 2)).map(s => s.seq);

      // crossover + mutation
      const nextGen = [...survivors];
      while (nextGen.length < this.populationSize) {
        const p1 = survivors[Math.floor(Math.random() * survivors.length)];
        const p2 = survivors[Math.floor(Math.random() * survivors.length)];
        let child = this._crossover(p1, p2, dayCandidates);
        child = this._mutate(child, dayCandidates);
        nextGen.push(child);
      }
      population = nextGen;
    }

    // build final trip from best sequence
    return this._buildTrip(best.seq, dayCandidates, luggage, laundry);
  }

  _randomSequence(dayCandidates) {
    return dayCandidates.map(d => ({
      day: d.dayCands.length ? d.dayCands[Math.floor(Math.random() * Math.min(3, d.dayCands.length))] : null,
      evening: d.eveCands.length ? d.eveCands[Math.floor(Math.random() * Math.min(3, d.eveCands.length))] : null
    }));
  }

  _fitness(seq, dayCandidates, luggage, laundry) {
    const packed = new Set();
    const usage = {};
    let total = 0;
    let newItems = 0;

    seq.forEach((slot, i) => {
      [slot.day, slot.evening].forEach(o => {
        if (!o) return;
        total += o.score;
        o.layers.forEach(item => {
          if (!packed.has(item.id)) { packed.add(item.id); newItems++; }
          usage[item.id] = { ...(usage[item.id] || { uses: 0, wearsSinceWash: 0 }), uses: (usage[item.id]?.uses || 0) + 1, wearsSinceWash: (usage[item.id]?.wearsSinceWash || 0) + 1 };
        });
      });
      // laundry reset
      if (laundry.available && laundry.washDay && dayCandidates[i].date === laundry.washDay) {
        Object.keys(usage).forEach(id => { usage[id].wearsSinceWash = 0; });
      }
    });

    const avgScore = seq.reduce((s, x) => s + ((x.day?.score || 0) + (x.evening?.score || 0)), 0) / Math.max(1, seq.reduce((s, x) => s + ((x.day?1:0)+(x.evening?1:0)), 0));
    const packingPenalty = Math.max(0, newItems - (luggage.maxItems || 25)) * 10;
    const diversityBonus = this._diversity(seq) * 5;
    return avgScore - packingPenalty + diversityBonus - newItems * 0.5;
  }

  _diversity(seq) {
    const tops = new Set(), shoes = new Set();
    seq.forEach(s => {
      [s.day, s.evening].forEach(o => {
        if (!o) return;
        const top = o.layers.find(i => i.slot === "top");
        const shoe = o.layers.find(i => i.slot === "shoes");
        if (top) tops.add(top.id);
        if (shoe) shoes.add(shoe.id);
      });
    });
    return tops.size + shoes.size;
  }

  _crossover(p1, p2, dayCandidates) {
    const child = [];
    for (let i = 0; i < dayCandidates.length; i++) {
      if (Math.random() < this.crossoverRate) {
        child.push({ day: p1[i]?.day || p2[i]?.day || null, evening: p1[i]?.evening || p2[i]?.evening || null });
      } else {
        child.push({ day: p2[i]?.day || p1[i]?.day || null, evening: p2[i]?.evening || p1[i]?.evening || null });
      }
    }
    return child;
  }

  _mutate(seq, dayCandidates) {
    return seq.map((slot, i) => {
      if (Math.random() < this.mutationRate) {
        const d = dayCandidates[i];
        return {
          day: d.dayCands.length ? d.dayCands[Math.floor(Math.random() * Math.min(3, d.dayCands.length))] : slot.day,
          evening: d.eveCands.length ? d.eveCands[Math.floor(Math.random() * Math.min(3, d.eveCands.length))] : slot.evening
        };
      }
      return slot;
    });
  }

  _buildTrip(seq, dayCandidates, luggage, laundry) {
    const packed = new Set();
    const usage = {};
    const locationPlans = [];
    let currentLocation = null;
    let dailyPlans = [];

    seq.forEach((slot, i) => {
      const d = dayCandidates[i];
      if (currentLocation !== d.location) {
        if (currentLocation !== null) {
          locationPlans.push({ location: currentLocation, dailyPlans, selectedOutfits: dailyPlans.flatMap(x => [x.day, x.evening]).filter(Boolean).map(o => ({ ...o, locationName: currentLocation })) });
        }
        currentLocation = d.location;
        dailyPlans = [];
      }

      const dayOutfit = slot.day, eveningOutfit = slot.evening;
      if (dayOutfit) dayOutfit.layers.forEach(item => { packed.add(item.id); usage[item.id] = { ...(usage[item.id] || { uses: 0, wearsSinceWash: 0 }), uses: (usage[item.id]?.uses || 0) + 1, wearsSinceWash: (usage[item.id]?.wearsSinceWash || 0) + 1 }; });
      if (eveningOutfit) eveningOutfit.layers.forEach(item => { packed.add(item.id); usage[item.id] = { ...(usage[item.id] || { uses: 0, wearsSinceWash: 0 }), uses: (usage[item.id]?.uses || 0) + 1, wearsSinceWash: (usage[item.id]?.wearsSinceWash || 0) + 1 }; });

      let transition = null;
      if (dayOutfit && eveningOutfit) {
        const dayIds = new Set(dayOutfit.layers.map(x => x.id));
        const eveIds = new Set(eveningOutfit.layers.map(x => x.id));
        const kept = [...dayIds].filter(id => eveIds.has(id));
        transition = {
          type: kept.length ? "partial-change" : "full-change",
          kept, removed: [...dayIds].filter(id => !eveIds.has(id)),
          added: [...eveIds].filter(id => !dayIds.has(id)),
          reuseScore: Math.round((kept.length / dayOutfit.layers.length) * 100)
        };
      }

      dailyPlans.push({ date: d.date, label: d.date || "Giornata", weather: d.weather, day: dayOutfit, evening: eveningOutfit, transition });

      if (laundry.available && laundry.washDay && d.date === laundry.washDay) {
        Object.keys(usage).forEach(id => { usage[id].wearsSinceWash = 0; });
      }
    });

    if (currentLocation !== null) {
      locationPlans.push({ location: currentLocation, dailyPlans, selectedOutfits: dailyPlans.flatMap(x => [x.day, x.evening]).filter(Boolean).map(o => ({ ...o, locationName: currentLocation })) });
    }

    const allSelected = locationPlans.flatMap(l => l.selectedOutfits);
    const packingList = this.engine.buildPackingList(allSelected);
    const warnings = [];
    if (packingList.length > (luggage.maxItems || 25))
      warnings.push(`La packing list richiede ${packingList.length} capi, oltre al limite di ${luggage.maxItems || 25}.`);

    return {
      itinerary: locationPlans, packingList, totalItems: packingList.length,
      luggageLimit: luggage.maxItems || 25, warnings,
      laundryPlan: laundry.available ? { washDay: laundry.washDay || null, washSlots: laundry.washSlots || [] } : null,
      optimizer: { strategy: "genetic-algorithm", populationSize: this.populationSize, generations: this.generations }
    };
  }
}

export default GeneticTripOptimizer;
