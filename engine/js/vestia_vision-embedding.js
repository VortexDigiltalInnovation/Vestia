/**
 * Vestia v5.1 - Multimodal Vision Embedding & Trend Hook
 * Aggiunge:
 * - VisionEmbedder: embedding visivo del capo via TF.js MobileNet (fallback a color histogram)
 * - Hybrid embedding: attributi + immagine
 * - TrendService: hook per dati trend esterni
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

import { ItemEmbedder } from "./vestia_generative.js";

export class VisionEmbedder {
  constructor(options = {}) {
    this.modelUrl = options.modelUrl || 'https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js';
    this.tfUrl = options.tfUrl || 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.17.0/dist/tf.min.js';
    this.model = null;
  }

  async load() {
    if (this.model) return this.model;
    try {
      const tf = await import(this.tfUrl);
      const mobilenet = await import(this.modelUrl);
      this.model = await mobilenet.load({ version: 2, alpha: 1.0 });
      return this.model;
    } catch (e) {
      console.warn('MobileNet load failed, fallback a color histogram', e);
      return null;
    }
  }

  async embedFromFile(file) {
    const img = await this._loadImage(file);
    if (this.model) {
      const emb = await this.model.infer(img, true); // embedding
      return Array.from(emb.dataSync());
    }
    // fallback: color histogram 8x8x8 = 512 bins
    return this._colorHistogram(img);
  }

  async embedFromUrl(url) {
    const img = await this._loadImageFromUrl(url);
    if (this.model) {
      const emb = await this.model.infer(img, true);
      return Array.from(emb.dataSync());
    }
    return this._colorHistogram(img);
  }

  _loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  _loadImageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  _colorHistogram(img) {
    const canvas = document.createElement('canvas');
    const size = 64;
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const bins = new Array(512).fill(0);
    for (let i = 0; i < data.length; i += 4) {
      const r = Math.floor(data[i] / 32), g = Math.floor(data[i+1] / 32), b = Math.floor(data[i+2] / 32);
      bins[r * 64 + g * 8 + b]++;
    }
    const total = data.length / 4;
    return bins.map(b => b / total);
  }
}

export class HybridEmbedder {
  constructor(visionEmbedder, attributeEmbedder) {
    this.vision = visionEmbedder;
    this.attributes = attributeEmbedder;
  }

  async embedHybrid(item, imageFileOrUrl) {
    const attrEmb = this.attributes.embed(item);
    let imgEmb = null;
    if (imageFileOrUrl instanceof File) imgEmb = await this.vision.embedFromFile(imageFileOrUrl);
    else if (typeof imageFileOrUrl === 'string') imgEmb = await this.vision.embedFromUrl(imageFileOrUrl);
    return { attributes: attrEmb, image: imgEmb };
  }

  similarity(a, b) {
    // confronta prima gli attributi, poi le immagini se presenti
    const attrSim = this.attributes.similarity(a.attributes, b.attributes);
    if (a.image && b.image) {
      const imgSim = this._cosine(a.image, b.image);
      return 0.5 * attrSim + 0.5 * imgSim;
    }
    return attrSim;
  }

  _cosine(a, b) {
    const dot = a.reduce((s, x, i) => s + x * b[i], 0);
    const normA = Math.sqrt(a.reduce((s, x) => s + x*x, 0));
    const normB = Math.sqrt(b.reduce((s, x) => s + x*x, 0));
    return normA && normB ? dot / (normA * normB) : 0;
  }
}

export class TrendService {
  constructor(options = {}) {
    this.apiUrl = options.apiUrl || null; // es. API trend esterna
  }

  async getTrends(region = 'global') {
    if (!this.apiUrl) return { message: 'Nessuna API trend configurata', trends: [] };
    const res = await fetch(`${this.apiUrl}?region=${region}`);
    if (!res.ok) throw new Error(`Trend API error: ${res.status}`);
    return res.json();
  }
}

export function enhanceEngineV51(engine, options = {}) {
  const visionEmbedder = new VisionEmbedder(options.vision || {});
  const hybridEmbedder = new HybridEmbedder(visionEmbedder, engine.itemEmbedder);
  const trendService = new TrendService(options.trend || {});

  // sostituisce/estende itemEmbedder con versione ibrida
  engine.hybridEmbedder = hybridEmbedder;
  engine.visionEmbedder = visionEmbedder;
  engine.trendService = trendService;

  // hook: analisi foto capo -> embedding ibrido
  const originalAnalyze = engine.analyzeGarmentPhoto?.bind(engine);
  engine.analyzeGarmentPhoto = async function(file) {
    const colors = await this.vision.extractColorsFromFile(file);
    const analysis = this.ingestOutfitPhoto(colors);
    const hybridEmb = await hybridEmbedder.embedHybrid({ colorHex: colors[0] || '#000000', formality: 2, coverage: 3, trendScore: 3, practicality: 3, texture: 'smooth', mobilityScore: 3 }, file);
    return { colors, analysis, embedding: hybridEmb };
  };

  return engine;
}

export default enhanceEngineV51;
