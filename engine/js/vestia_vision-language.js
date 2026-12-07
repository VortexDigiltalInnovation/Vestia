/**
 * Vestia v5.2 - Vision-Language (CLIP-like)
 * Aggiunge:
 * - TextEncoder: encoda descrizioni/prompt in vettori (Transformers.js CLIP, fallback keyword)
 * - MultimodalSearch: cerca capi nel guardaroba per testo
 * - describeItem: genera descrizione testuale del capo
 *
 * Da usare con VestiaEngineV4 (vestia_engine.js).
 */

export class TextEncoder {
  constructor(options = {}) {
    this.modelName = options.modelName || 'Xenova/clip-vit-base-patch32';
    this.pipeline = null;
    this.keywordVocab = null;
  }

  async load() {
    if (this.pipeline) return this.pipeline;
    try {
      const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2');
      this.pipeline = await pipeline('feature-extraction', this.modelName);
      return this.pipeline;
    } catch (e) {
      console.warn('Transformers.js load failed, fallback a keyword matching', e);
      return null;
    }
  }

  async encode(text) {
    const pipe = await this.load();
    if (pipe) {
      const output = await pipe(text, { pooling: 'mean', normalize: true });
      return Array.from(output.data);
    }
    // fallback: keyword vector
    return this._keywordVector(text);
  }

  _keywordVector(text) {
    const t = (text || "").toLowerCase();
    const vocab = ["elegante","casual","minimal","sportivo","colorato","sobrio","comodo","viaggio","ufficio","sera","formale","relaxed","classico","moderno"];
    return vocab.map(kw => t.includes(kw) ? 1 : 0);
  }
}

export class MultimodalSearch {
  constructor(engine, textEncoder) {
    this.engine = engine;
    this.textEncoder = textEncoder;
  }

  async searchByText(query, wardrobe, topK = 5) {
    const queryEmb = await this.textEncoder.encode(query);
    const results = [];
    for (const item of wardrobe) {
      const itemText = this.describeItem(item);
      const itemEmb = await this.textEncoder.encode(itemText);
      const sim = this._cosine(queryEmb, itemEmb);
      results.push({ item, similarity: sim });
    }
    return results.sort((a, b) => b.similarity - a.similarity).slice(0, topK);
  }

  describeItem(item) {
    const parts = [
      item.name,
      item.slot,
      item.material,
      item.styleTags?.join(' '),
      item.colorFamily,
      item.pattern
    ].filter(Boolean);
    return parts.join(' ');
  }

  _cosine(a, b) {
    const dot = a.reduce((s, x, i) => s + x * b[i], 0);
    const normA = Math.sqrt(a.reduce((s, x) => s + x*x, 0));
    const normB = Math.sqrt(b.reduce((s, x) => s + x*x, 0));
    return normA && normB ? dot / (normA * normB) : 0;
  }
}

export function enhanceEngineV52(engine, options = {}) {
  const textEncoder = new TextEncoder(options.text || {});
  const multimodalSearch = new MultimodalSearch(engine, textEncoder);

  engine.textEncoder = textEncoder;
  engine.multimodalSearch = multimodalSearch;

  // hook: ricerca per testo
  engine.searchByText = async function(query, wardrobe, topK = 5) {
    return multimodalSearch.searchByText(query, wardrobe, topK);
  };

  return engine;
}

export default enhanceEngineV52;
