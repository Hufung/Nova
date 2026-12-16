import { CreateMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm'; // bare model_id resolves via prebuiltAppConfig
import { pipeline, env } from '@huggingface/transformers';
import { NovaAI as AI } from '../web/ai-core.js';

env.allowLocalModels = false; // load ONNX from HF CDN
env.backends.onnx.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
let enginePromise = null, engineKey = null, asrPromise = null, media = null, chunks = [], ctx = null, recTimer = null;

const FALLBACK = 'Qwen3-4B-q4f16_1-MLC';

function loadEngine(id) {
  if (enginePromise && engineKey === id) return enginePromise;
  engineKey = id;
  self.postMessage({ type: 'progress', text: 'Loading ' + id + '…' });
  enginePromise = CreateMLCEngine(id, {
    initProgressCallback: r => self.postMessage({ type: 'progress', text: String(r.text || '') })
  }).catch(err => {
    enginePromise = null; engineKey = null;
    throw err;
  });
  return enginePromise;
}

function stopRecording() {
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
  if (media) {
    media.proc.disconnect(); media.src.disconnect();
    media.stream.getTracks().forEach(t => t.stop()); media.ctx.close();
    media = null;
  }
}

self.onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.type === 'reset') {
      stopRecording();
      enginePromise = null; engineKey = null;
      self.postMessage({ type: 'progress', text: 'Model reset' });
    } else if (m.type === 'init') {
      let id = m.model;
      if (!prebuiltAppConfig.model_list.some(function (x) { return x.model_id === id; })) {
        id = FALLBACK; // safe fallback when an unknown id arrives
      }
      try {
        await loadEngine(id);
        self.postMessage({ type: 'ready', model: id });
      } catch (err) {
        self.postMessage({ type: 'error', error: String((err && err.message) || err) });
      }
    } else if (m.type === 'generate') {
      const engine = enginePromise ? await enginePromise : null;
      if (!engine) throw new Error('Model not loaded');
      const out = await engine.chat.completions.create({
        messages: AI.buildPrompt(m.task, m.context, m.text),
        temperature: 0.6, max_tokens: 160, stream: false
      });
      self.postMessage({ id: m.id, result: out.choices[0].message.content });
    } else if (m.type === 'transcribe') {
      asrPromise = asrPromise || pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en');
      const asr = await asrPromise;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { sampleRate: 16000, channelCount: 1 } });
      ctx = new AudioContext({ sampleRate: 16000 });
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      chunks = [];
      let startedAt = Date.now(), lastVoice = Date.now();
      proc.onaudioprocess = ev => {
        const data = ev.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(data));
        let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        if (Math.sqrt(sum / data.length) > 0.012) lastVoice = Date.now();
      };
      src.connect(proc); proc.connect(ctx.destination);
      media = { stream, ctx, src, proc };
      self.postMessage({ type: 'listening' });
      // Stop on 1.5 s of silence (after at least one voiced chunk) or 20 s cap, then transcribe.
      recTimer = setInterval(async () => {
        const now = Date.now();
        const silent = now - lastVoice > 1500 && now - startedAt > 1200;
        if (!silent && now - startedAt < 20000) return;
        clearInterval(recTimer); recTimer = null;
        stopRecording();
        const flat = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let o = 0; chunks.forEach(c => { flat.set(c, o); o += c.length; });
        try {
          const out = await asr(flat);
          self.postMessage({ id: m.id, result: String(out.text || '').trim() });
        } catch (err) { self.postMessage({ id: m.id, error: String((err && err.message) || err) }); }
      }, 200);
    } else if (m.type === 'stop') {
      // Manual stop before the silence timer fired: transcribe what we have.
      if (recTimer) { clearInterval(recTimer); recTimer = null; }
      stopRecording();
      const flat = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let o = 0; chunks.forEach(c => { flat.set(c, o); o += c.length; });
      const asr = await asrPromise;
      const out = await asr(flat);
      self.postMessage({ id: m.id, result: String(out.text || '').trim() });
    }
  } catch (err) { self.postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
