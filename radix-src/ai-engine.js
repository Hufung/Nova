// AI adapter state machine. CommonJS so Node tests can require it; esbuild also
// bundles CommonJS. The browser bridge (ai-bridge.js) exposes it as a global.
const AI = require('../web/ai-core.js');

// WebLLM's prebuilt config lives in the worker bundle only (ai-worker-entry.js).
// Never require('@mlc-ai/web-llm') here: esbuild would static-analyse it into the
// main app bundle, inflating radix-app.js from ~440 KB to ~6.4 MB. The worker
// validates the model id against prebuiltAppConfig when it initialises.

// Qwen3 tiers from the WebLLM prebuilt catalog (q4f16 weights, WebGPU).
// Qwen3-4B is the default; the smaller tiers are for GPUs / phones with less
// memory. `vram` is WebLLM's reported requirement in MB.
const MODELS = [
  { id: 'Qwen3-0.6B-q4f16_1-MLC', label: 'Lite', name: 'Qwen3 0.6B', vram: 1403, hint: 'Fastest · for small GPUs' },
  { id: 'Qwen3-1.7B-q4f16_1-MLC', label: 'Fast', name: 'Qwen3 1.7B', vram: 2037, hint: 'Quick · needs ~2 GB VRAM' },
  { id: 'Qwen3-4B-q4f16_1-MLC', label: 'Balanced', name: 'Qwen3 4B', vram: 3432, hint: 'Default · best balance' },
  { id: 'Qwen3-8B-q4f16_1-MLC', label: 'Best', name: 'Qwen3 8B', vram: 5696, hint: 'Highest quality · needs ~6 GB VRAM' }
];
const DEFAULT_MODEL = 'Qwen3-4B-q4f16_1-MLC';

function modelById(id) {
  return MODELS.find(m => m.id === id) || MODELS.find(m => m.id === DEFAULT_MODEL) || MODELS[0];
}

// WebLLM progress strings look like "Fetching param cache[3/41]: ..." or
// "Loading model from cache[12/40]". Turn them into a 0..1 fraction.
function parseProgress(text, prev) {
  const m = /\[(\d+)\/(\d+)\]/.exec(text || '');
  if (m) return Math.max(0, Math.min(1, Number(m[1]) / Math.max(1, Number(m[2]))));
  if (/finish|loaded|ready/i.test(text || '')) return 1;
  return prev;
}

function createAiAdapter(caps = {}) {
  const hasWebGPU = caps.hasWebGPU !== undefined ? caps.hasWebGPU :
    (typeof navigator !== 'undefined' && !!navigator.gpu);
  const hasAudio = caps.hasAudio !== undefined ? caps.hasAudio :
    (typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
  let worker = null, seq = 0, engineKey = null;
  const pending = new Map();
  const listeners = new Set();

  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* ignore */ } }

  let status = {
    phase: hasWebGPU ? 'idle' : 'unavailable',
    progress: 0,
    text: '',
    model: modelById(storageGet('nova-ai-model')).id,
    error: null
  };

  function emit(patch) {
    status = Object.assign({}, status, patch);
    listeners.forEach(fn => { try { fn(status); } catch (e) { /* ignore */ } });
  }

  function ensureWorker() {
    if (worker) return worker;
    if (!hasWebGPU) { emit({ phase: 'unavailable' }); return null; }
    const chosen = adapter.model;
    emit({ phase: 'loading', progress: 0, text: 'Starting ' + modelById(chosen).name + '…', model: chosen, error: null });
    worker = new Worker('/app/ai-worker.js');
    worker.onmessage = e => {
      const m = e.data || {};
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error)); else p.resolve(m.result);
      }
      if (m.type === 'progress') {
        emit({ phase: 'loading', progress: parseProgress(m.text, status.progress), text: String(m.text || '') });
      } else if (m.type === 'ready') {
        engineKey = m.model || chosen;
        emit({ phase: 'ready', progress: 1, text: 'Model ready', model: m.model || chosen });
      } else if (m.type === 'error' && !m.id) {
        emit({ phase: 'error', error: String(m.error || 'Model failed to load'), text: '' });
      }
    };
    worker.onerror = err => emit({ phase: 'error', error: 'Worker error: ' + ((err && err.message) || 'failed'), text: '' });
    // Send the chosen id to the worker; it validates against prebuiltAppConfig there.
    worker.postMessage({ type: 'init', model: chosen });
    return worker;
  }

  const adapter = {
    models: MODELS,
    defaultModel: DEFAULT_MODEL,
    capabilities: {
      hasWebGPU,
      hasAudio,
      android: typeof window !== 'undefined' && !!(window.NovaAndroid && window.NovaAndroid.platform)
    },
    get status() { return status; },
    subscribe(fn) { listeners.add(fn); try { fn(status); } catch (e) { /* ignore */ } return () => listeners.delete(fn); },
    async setModel(id) {
      const chosen = modelById(id);
      storageSet('nova-ai-model', chosen.id);
      if (worker) {
        try { worker.postMessage({ type: 'reset' }); } catch (e) { /* ignore */ }
        worker.terminate(); worker = null; engineKey = null;
      }
      pending.forEach(p => p.reject(new Error('Model changed')));
      pending.clear();
      emit({ phase: hasWebGPU ? 'idle' : 'unavailable', progress: 0, text: '', model: chosen.id, error: null });
      return chosen;
    },
    get model() { return modelById(storageGet('nova-ai-model')).id; },
    // Load (download + compile) the selected model without generating anything.
    warmup() {
      if (!hasWebGPU) return Promise.resolve(false);
      ensureWorker();
      if (status.phase === 'ready') return Promise.resolve(true);
      return new Promise(resolve => {
        const off = adapter.subscribe(s => {
          if (s.phase === 'ready' || s.phase === 'error' || s.phase === 'unavailable') {
            off(); resolve(s.phase === 'ready');
          }
        });
      });
    },
    async run(task, text, context) {
      try {
        const w = ensureWorker();
        if (!w) return { text: AI.heuristic(task, text), engine: 'offline' };
        const id = ++seq;
        const result = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout')); } }, 180000);
          pending.set(id, {
            resolve: v => { clearTimeout(timer); resolve(v); },
            reject: e => { clearTimeout(timer); reject(e); }
          });
          w.postMessage({ type: 'generate', id, task, text, context });
        });
        return { text: AI.postProcess(result, text), engine: 'webllm', model: modelById(adapter.model).name };
      } catch (e) {
        const msg = String(e.message || e);
        emit({ phase: 'error', error: msg });
        return { text: AI.heuristic(task, text), engine: 'offline', error: msg };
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

if (typeof module !== 'undefined' && module.exports) module.exports = { createAiAdapter, MODELS, DEFAULT_MODEL };
if (typeof globalThis !== 'undefined') globalThis.NovaAIAdapter = { createAiAdapter, MODELS, DEFAULT_MODEL };
