/**
 * Vestia v4.9 - ML Bridge
 * Aggiunge un modello di compatibilità realmente addestrabile nel browser:
 * - LogisticRegression pairwise su embedding dei capi
 * - Training online dai feedback (SGD)
 * - Valutazione FITB-style
 * - Hook per modelli ONNX/TensorFlow.js esterni
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

export class PairwiseFeatures {
  static compute(embedA, embedB) {
    const keys = Object.keys(embedA);
    const diff = keys.map(k => Math.abs((embedA[k] ?? 0) - (embedB[k] ?? 0)));
    const prod = keys.map(k => (embedA[k] ?? 0) * (embedB[k] ?? 0));
    return [...diff, ...prod];
  }
}

export class LogisticCompatibilityModel {
  constructor(key = 'vestia_logreg_model', options = {}) {
    this.key = key;
    this.lr = options.learningRate || 0.05;
    const saved = this.load();
    this.weights = saved?.weights || new Array(18).fill(0); // 9 diff + 9 prod
    this.bias = saved?.bias || 0;
    this.trained = saved?.trained || 0;
  }

  load() {
    try { return JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { return null; }
  }

  save() {
    localStorage.setItem(this.key, JSON.stringify({ weights: this.weights, bias: this.bias, trained: this.trained }));
  }

  predict(features) {
    const z = this.weights.reduce((s, w, i) => s + w * features[i], 0) + this.bias;
    return 1 / (1 + Math.exp(-z));
  }

  // label: 1 (good pair) or 0 (bad pair)
  train(features, label) {
    const p = this.predict(features);
    const err = label - p;
    this.weights = this.weights.map((w, i) => w + this.lr * err * features[i]);
    this.bias += this.lr * err;
    this.trained += 1;
    this.save();
    return { loss: -Math.log(Math.max(1e-9, label ? p : 1 - p)) };
  }

  score(embedA, embedB) {
    const features = PairwiseFeatures.compute(embedA, embedB);
    return this.predict(features);
  }
}

export class MLCompatibilityBridge {
  constructor(engine, options = {}) {
    this.engine = engine;
    this.model = options.model || new LogisticCompatibilityModel(options.modelKey);
    this.embedder = engine.itemEmbedder;
  }

  // integrate into pairScore: blend rule-based and ML
  integrate() {
    const originalPairScore = this.engine.pairScore.bind(this.engine);
    this.engine.pairScore = (a, b) => {
      const base = originalPairScore(a, b);
      const embA = this.embedder.embed(a), embB = this.embedder.embed(b);
      const mlProb = this.model.score(embA, embB);
      const mlScore = mlProb * 100;
      return { ...base, score: Math.max(0, Math.min(100, base.score * 0.6 + mlScore * 0.4)) };
    };
  }

  // train from feedback: outfit liked -> all pairs label 1; disliked -> label 0
  trainFromFeedback(outfit, signal) {
    const label = signal === 1 ? 1 : 0;
    const layers = outfit.layers;
    let loss = 0, pairs = 0;
    for (let i = 0; i < layers.length; i++) {
      for (let j = i + 1; j < layers.length; j++) {
        const embA = this.embedder.embed(layers[i]), embB = this.embedder.embed(layers[j]);
        const features = PairwiseFeatures.compute(embA, embB);
        const res = this.model.train(features, label);
        loss += res.loss; pairs++;
      }
    }
    return { avgLoss: pairs ? loss / pairs : 0, pairs };
  }

  // FITB-style evaluation: given partial outfit, rank candidates for missing slot
  evaluateFITB(partialItems, candidates, weather, activity) {
    const scored = candidates.map(c => {
      const embC = this.embedder.embed(c);
      const avg = partialItems.reduce((s, p) => s + this.model.score(this.embedder.embed(p), embC), 0) / partialItems.length;
      return { item: c, score: avg };
    }).sort((a, b) => b.score - a.score);
    return scored;
  }
}

export function enhanceEngineV49(engine, options = {}) {
  const bridge = new MLCompatibilityBridge(engine, options);
  bridge.integrate();

  // hook into applyFeedback to train model
  const originalApplyFeedback = engine.applyFeedback?.bind(engine);
  engine.applyFeedback = function(outfit, signal) {
    if (originalApplyFeedback) originalApplyFeedback(outfit, signal);
    bridge.trainFromFeedback(outfit, signal);
    return engine.profile.feedback;
  };

  engine.mlBridge = bridge;
  return engine;
}

export default enhanceEngineV49;
