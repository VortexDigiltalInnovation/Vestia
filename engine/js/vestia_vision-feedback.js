/**
 * Vestia v4.2 - Vision, Feedback & UI Enhancements
 * Aggiunge:
 * - VisionService: estrazione colori da foto (canvas)
 * - FeedbackStore: persistenza like/dislike e Style DNA
 * - Caching dei punteggi
 * - Helper per pesi dinamici e controfattuali
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

export class VisionService {
  constructor(options = {}) {
    this.maxColors = options.maxColors || 5;
  }

  async extractColorsFromFile(file, maxColors = this.maxColors) {
    const img = await this._loadImage(file);
    const canvas = document.createElement('canvas');
    const size = 100;
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const buckets = {};
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i+1], b = data[i+2];
      // quantize to reduce noise
      const key = `${Math.round(r/32)*32},${Math.round(g/32)*32},${Math.round(b/32)*32}`;
      buckets[key] = (buckets[key] || 0) + 1;
    }
    const sorted = Object.entries(buckets).sort((a,b)=>b[1]-a[1]).slice(0, maxColors);
    return sorted.map(([key]) => {
      const [r,g,b] = key.split(',').map(Number);
      return this._rgbToHex(r,g,b);
    });
  }

  _loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  _rgbToHex(r,g,b) {
    return "#" + [r,g,b].map(x => x.toString(16).padStart(2,'0')).join('');
  }
}

export class FeedbackStore {
  constructor(key = 'vestia_feedback') {
    this.key = key;
  }

  load() {
    try {
      return JSON.parse(localStorage.getItem(this.key) || '{}');
    } catch { return {}; }
  }

  save(data) {
    localStorage.setItem(this.key, JSON.stringify(data));
  }

  addFeedback(outfitId, signal, items) {
    const data = this.load();
    data[outfitId] = { signal, items: items.map(i => i.id), timestamp: Date.now() };
    this.save(data);
    return data;
  }

  getFeedback(outfitId) {
    return this.load()[outfitId] || null;
  }
}

export function enhanceEngine(engine, options = {}) {
  const vision = new VisionService(options.vision || {});
  const feedback = new FeedbackStore(options.feedbackKey || 'vestia_feedback');

  // caching
  const cache = new Map();
  const originalEvaluate = engine.evaluateOutfit.bind(engine);
  engine.evaluateOutfit = function(items, context, usage = {}) {
    const key = items.map(i => i.id).join('|') + '|' + context.eventKey + '|' + context.timeOfDay + '|' + JSON.stringify(context.meteo);
    if (cache.has(key)) return cache.get(key);
    const result = originalEvaluate(items, context, usage);
    cache.set(key, result);
    return result;
  };

  // feedback integration
  engine.applyFeedback = function(outfit, signal) {
    // signal: 1 like, -1 dislike
    feedback.addFeedback(outfit.id, signal, outfit.layers);
    this.updateStyleDNA(outfit.layers, signal);
    const f = this.profile.feedback || { likes: [], dislikes: [] };
    if (signal === 1 && !f.likes.includes(outfit.id)) f.likes.push(outfit.id);
    if (signal === -1 && !f.dislikes.includes(outfit.id)) f.dislikes.push(outfit.id);
    this.profile.feedback = f;
    return f;
  };

  // dynamic weights
  engine.setWeight = function(key, value) {
    if (this.criteria.has(key)) {
      this.criteria.get(key).weight = value;
      // renormalize
      const total = [...this.criteria.values()].reduce((s,c)=>s+c.weight,0);
      this.criteria.forEach(c => c.weight = c.weight / total);
    }
  };

  engine.getWeights = function() {
    const out = {};
    this.criteria.forEach((c,k)=> out[k] = c.weight);
    return out;
  };

  // vision integration
  engine.analyzeGarmentPhoto = async function(file) {
    const colors = await vision.extractColorsFromFile(file);
    const analysis = this.ingestOutfitPhoto(colors);
    return { colors, analysis };
  };

  engine.vision = vision;
  engine.feedbackStore = feedback;

  return engine;
}

export default enhanceEngine;
