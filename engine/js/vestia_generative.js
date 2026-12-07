/**
 * Vestia v4.8 - Generative Layer
 * Aggiunge:
 * - ItemEmbedder: vettore numerico del capo da attributi
 * - CompatibilityModel: modello di compatibilità appreso dai feedback
 * - OutfitGenerator: genera outfit da prompt testuale
 * - StyleTransfer: trova capi simili a un riferimento
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

import { colorInfo } from "./vestia_engine.js";

export class ItemEmbedder {
  constructor() {}

  embed(item) {
    const c = colorInfo(item.colorHex || "#000000");
    return {
      formality: (item.formality ?? 2) / 5,
      coverage: (item.coverage ?? 3) / 5,
      trend: (item.trendScore ?? 3) / 5,
      practicality: (item.practicality ?? 3) / 5,
      hue: c.h / 360,
      saturation: c.s,
      lightness: c.l,
      texture: (["smooth","knit","denim","matte"].indexOf(item.texture || "smooth") / 4),
      mobility: (item.mobilityScore ?? 3) / 5
    };
  }

  similarity(a, b) {
    const keys = Object.keys(a);
    const dist = keys.reduce((s, k) => s + Math.abs((a[k] ?? 0) - (b[k] ?? 0)), 0) / keys.length;
    return 1 - dist;
  }
}

export class CompatibilityModel {
  constructor(key = 'vestia_compat_model') {
    this.key = key;
    this.weights = this.load() || {
      formality: 0.2, coverage: 0.1, trend: 0.1, practicality: 0.1,
      hue: 0.15, saturation: 0.1, lightness: 0.1, texture: 0.1, mobility: 0.05
    };
  }

  load() {
    try { return JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { return null; }
  }

  save() { localStorage.setItem(this.key, JSON.stringify(this.weights)); }

  score(embedA, embedB) {
    const keys = Object.keys(this.weights);
    let score = 0;
    keys.forEach(k => {
      score += this.weights[k] * (1 - Math.abs((embedA[k] ?? 0) - (embedB[k] ?? 0)));
    });
    return score / keys.length;
  }

  // feedback: signal 1 (good pair) or -1 (bad pair)
  update(embedA, embedB, signal) {
    const keys = Object.keys(this.weights);
    keys.forEach(k => {
      const diff = 1 - Math.abs((embedA[k] ?? 0) - (embedB[k] ?? 0));
      this.weights[k] += signal * 0.01 * diff;
    });
    // normalize
    const total = keys.reduce((s, k) => s + Math.abs(this.weights[k]), 0);
    keys.forEach(k => this.weights[k] = this.weights[k] / total);
    this.save();
  }
}

export class OutfitGenerator {
  constructor(engine) {
    this.engine = engine;
  }

  // prompt: testo libero -> genera outfit completo
  async generateFromPrompt(prompt, wardrobe, weather, activity, usage = {}) {
    const tags = this.engine.styleNLP ? this.engine.styleNLP.parse(prompt) : [];
    const engine = this.engine;
    // temporarily boost stylePreferences
    const oldPrefs = engine.profile.stylePreferences;
    engine.profile.stylePreferences = tags.length ? tags : oldPrefs;
    const candidates = engine.generateCandidates(wardrobe, weather, activity, usage);
    engine.profile.stylePreferences = oldPrefs;
    return candidates.slice(0, 5);
  }
}

export class StyleTransfer {
  constructor(engine, embedder) {
    this.engine = engine;
    this.embedder = embedder;
  }

  // find wardrobe items similar to a reference item
  findSimilar(referenceItem, wardrobe, topK = 5) {
    const refEmb = this.embedder.embed(referenceItem);
    return wardrobe
      .filter(i => i.id !== referenceItem.id)
      .map(i => ({ item: i, similarity: this.embedder.similarity(refEmb, this.embedder.embed(i)) }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }
}

export function enhanceEngineV48(engine, options = {}) {
  const embedder = new ItemEmbedder();
  const compatModel = new CompatibilityModel(options.modelKey || 'vestia_compat_model');
  const generator = new OutfitGenerator(engine);
  const styleTransfer = new StyleTransfer(engine, embedder);

  // integrate compatModel into pairScore
  const originalPairScore = engine.pairScore.bind(engine);
  engine.pairScore = function(a, b) {
    const base = originalPairScore(a, b);
    const embA = embedder.embed(a), embB = embedder.embed(b);
    const mlScore = compatModel.score(embA, embB) * 100;
    return { ...base, score: Math.max(0, Math.min(100, base.score * 0.7 + mlScore * 0.3)) };
  };

  engine.itemEmbedder = embedder;
  engine.compatibilityModel = compatModel;
  engine.outfitGenerator = generator;
  engine.styleTransfer = styleTransfer;

  // feedback integration: update model on like/dislike of outfit
  const originalApplyFeedback = engine.applyFeedback?.bind(engine);
  engine.applyFeedback = function(outfit, signal) {
    if (originalApplyFeedback) originalApplyFeedback(outfit, signal);
    // update compat model on pairs within outfit
    const layers = outfit.layers;
    for (let i = 0; i < layers.length; i++) {
      for (let j = i + 1; j < layers.length; j++) {
        const embA = embedder.embed(layers[i]), embB = embedder.embed(layers[j]);
        compatModel.update(embA, embB, signal);
      }
    }
    return engine.profile.feedback;
  };

  return engine;
}

export default enhanceEngineV48;
