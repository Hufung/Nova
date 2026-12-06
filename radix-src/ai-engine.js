// AI adapter state machine. CommonJS so Node tests can require it; esbuild also
// bundles CommonJS. The browser bridge (ai-bridge.js) exposes it as a global.
const AI = require('../web/ai-core.js');

// WebLLM's prebuilt config is only available in the browser bundle (Task 3).
// When absent, the sanity check is a no-op and the default model id is used.
let prebuiltAppConfig = null;
try { prebuiltAppConfig = require('@mlc-ai/web-llm').prebuiltAppConfig; } catch (e) { /* optional dependency */ }

const MODELS = [
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'Fast · Qwen2.5 0.5B', vram: 945 },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Balanced · Qwen2.5 1.5B', vram: 1630 },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Power · Qwen2.5 3B', vram: 2505 }
];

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
    // Sanity-check the chosen id exists in WebLLM's prebuilt config before spawning the worker.
    var wanted = caps.model || storageGet('nova-ai-model') || MODELS[1].id;
    if (prebuiltAppConfig && prebuiltAppConfig.model_list &&
        !prebuiltAppConfig.model_list.some(function (m) { return m.model_id === wanted; })) {
      wanted = MODELS[1].id;
    }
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
      const chosen = MODELS.find(m => m.id === id) || MODELS[1];
      storageSet('nova-ai-model', chosen.id);
      if (worker) { worker.postMessage({ type: 'reset' }); worker.terminate(); worker = null; engineKey = null; }
      return chosen;
    },
    get model() { return storageGet('nova-ai-model') || MODELS[1].id; },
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
