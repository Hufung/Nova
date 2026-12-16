// AI adapter state machine. CommonJS so Node tests can require it; esbuild also
// bundles CommonJS. The browser bridge (ai-bridge.js) exposes it as a global.
const AI = require('../web/ai-core.js');

// WebLLM's prebuilt config lives in the worker bundle only (ai-worker-entry.js).
// Never require('@mlc-ai/web-llm') here: esbuild would static-analyse it into the
// main app bundle, inflating radix-app.js from ~440 KB to ~6.4 MB. The worker
// validates the model id against prebuiltAppConfig when it initialises.

// Qwen3-4B (https://huggingface.co/Qwen/Qwen3-4B), q4f16 MLC weights from the
// WebLLM prebuilt catalog. ~3.4 GB VRAM, needs a WebGPU adapter.
const MODELS = [
  { id: 'Qwen3-4B-q4f16_1-MLC', label: 'Qwen3 4B · q4f16', vram: 3432 }
];
const DEFAULT_MODEL = MODELS[0].id;

function createAiAdapter(caps = {}) {
  const hasWebGPU = caps.hasWebGPU !== undefined ? caps.hasWebGPU :
    (typeof navigator !== 'undefined' && !!navigator.gpu);
  const hasAudio = caps.hasAudio !== undefined ? caps.hasAudio :
    (typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
  let worker = null, seq = 0, engineKey = null;
  const pending = new Map();

  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* ignore */ } }

  function ensureWorker() {
    if (worker || !hasWebGPU) return worker;
    worker = new Worker('/app/ai-worker.js');
    worker.onmessage = e => {
      const m = e.data || {};
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error)); else p.resolve(m.result);
      }
      if (m.type === 'progress' && caps.onProgress) caps.onProgress(m.text);
    };
    // Send the chosen id to the worker; it validates against prebuiltAppConfig there.
    var wanted = caps.model || storageGet('nova-ai-model') || DEFAULT_MODEL;
    worker.postMessage({ type: 'init', model: wanted });
    return worker;
  }

  const adapter = {
    models: MODELS,
    capabilities: {
      hasWebGPU,
      hasAudio,
      android: typeof window !== 'undefined' && !!(window.NovaAndroid && window.NovaAndroid.platform)
    },
    async setModel(id) {
      const chosen = MODELS.find(m => m.id === id) || MODELS[0];
      storageSet('nova-ai-model', chosen.id);
      if (worker) { worker.postMessage({ type: 'reset' }); worker.terminate(); worker = null; engineKey = null; }
      return chosen;
    },
    get model() { return storageGet('nova-ai-model') || DEFAULT_MODEL; },
    async run(task, text, context) {
      try {
        const w = ensureWorker();
        if (!w) return { text: AI.heuristic(task, text), engine: 'offline' };
        const id = ++seq;
        const result = await new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject });
          w.postMessage({ type: 'generate', id, task, text, context });
          setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout')); } }, 60000);
        });
        return { text: AI.postProcess(result, text), engine: 'webllm' };
      } catch (e) {
        return { text: AI.heuristic(task, text), engine: 'offline', error: String(e.message || e) };
      }
    },
    async dictate() {
      if (!hasAudio) throw new Error('Microphone unavailable');
      const w = ensureWorker();
      if (!w) throw new Error('Speech engine unavailable');
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        w.postMessage({ type: 'transcribe', id });
      });
    }
  };
  return adapter;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createAiAdapter, MODELS };
if (typeof globalThis !== 'undefined') globalThis.NovaAIAdapter = { createAiAdapter, MODELS };
