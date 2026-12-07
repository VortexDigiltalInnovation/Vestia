/**
 * Vestia v5.0 - ONNX/TF.js Model Hook & Dataset Pipeline
 * Aggiunge:
 * - OnnxCompatibilityModel: carica modelli ONNX via onnxruntime-web (fallback a logreg)
 * - DatasetBuilder: esporta coppie etichettate per training esterno
 * - TrainingPipeline: prepara dati per TF/Python
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

import { LogisticCompatibilityModel, PairwiseFeatures } from "./vestia_ml-bridge.js";

export class OnnxCompatibilityModel {
  constructor(options = {}) {
    this.modelUrl = options.modelUrl || null;
    this.session = null;
    this.fallback = new LogisticCompatibilityModel(options.modelKey || 'vestia_logreg_model');
  }

  async load() {
    if (!this.modelUrl) return this.fallback;
    try {
      const ort = await import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort.min.js');
      this.session = await ort.InferenceSession.create(this.modelUrl);
      return this;
    } catch (e) {
      console.warn('ONNX load failed, fallback to logistic', e);
      return this.fallback;
    }
  }

  async score(embedA, embedB) {
    if (this.session) {
      const features = PairwiseFeatures.compute(embedA, embedB);
      const input = new Float32Array(features);
      const feeds = { input: new ort.Tensor('float32', input, [1, features.length]) };
      const results = await this.session.run(feeds);
      const output = results.output ?? Object.values(results)[0];
      return output.data[0];
    }
    return this.fallback.score(embedA, embedB);
  }
}

export class DatasetBuilder {
  constructor() {
    this.pairs = [];
  }

  addPair(itemA, itemB, label, embedder) {
    const embA = embedder.embed(itemA), embB = embedder.embed(itemB);
    const features = PairwiseFeatures.compute(embA, embB);
    this.pairs.push({ itemA: itemA.id, itemB: itemB.id, label, features });
  }

  exportJSON() {
    return JSON.stringify(this.pairs, null, 2);
  }

  exportCSV() {
    const header = Array.from({length: this.pairs[0]?.features.length || 18}, (_, i) => `f${i}`).join(',') + ',label';
    const rows = this.pairs.map(p => p.features.join(',') + ',' + p.label).join('\n');
    return header + '\n' + rows;
  }

  download(filename = 'vestia_dataset.csv') {
    const blob = new Blob([this.exportCSV()], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }
}

export class TrainingPipeline {
  // prepara dati per training esterno (TF/Python)
  static prepareDataset(pairs) {
    return {
      format: 'csv',
      features: pairs[0]?.features.length || 18,
      samples: pairs.length,
      data: pairs
    };
  }
}

export function enhanceEngineV50(engine, options = {}) {
  const onnxModel = new OnnxCompatibilityModel(options);
  const datasetBuilder = new DatasetBuilder();

  // hook into applyFeedback to also collect dataset
  const originalApplyFeedback = engine.applyFeedback?.bind(engine);
  engine.applyFeedback = function(outfit, signal) {
    if (originalApplyFeedback) originalApplyFeedback(outfit, signal);
    const layers = outfit.layers;
    const label = signal === 1 ? 1 : 0;
    for (let i = 0; i < layers.length; i++) {
      for (let j = i + 1; j < layers.length; j++) {
        datasetBuilder.addPair(layers[i], layers[j], label, engine.itemEmbedder);
      }
    }
    return engine.profile.feedback;
  };

  engine.onnxModel = onnxModel;
  engine.datasetBuilder = datasetBuilder;

  return engine;
}

export default enhanceEngineV50;
