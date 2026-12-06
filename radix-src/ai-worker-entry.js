import { CreateMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm'; // bare model_id resolves via prebuiltAppConfig
import { pipeline, env } from '@huggingface/transformers';
import { NovaAI as AI } from '../web/ai-core.js';

env.allowLocalModels = false; // load ONNX from HF CDN
env.backends.onnx.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
let enginePromise = null, engineKey = null, asrPromise = null, media = null, chunks = [], ctx = null;

self.onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.type === 'reset') {
      if (media) { media.proc.disconnect(); media.src.disconnect(); media.stream.getTracks().forEach(t => t.stop()); media.ctx.close(); media = null; }
      enginePromise = null; engineKey = null;
      self.postMessage({ type: 'progress', text: 'Model reset' });
    } else if (m.type === 'init') {
      var id = m.model;
      if (!prebuiltAppConfig.model_list.some(function (x) { return x.model_id === id; })) {
        id = 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC'; // safe fallback
      }
      engineKey = m.model;
      enginePromise = enginePromise || CreateMLCEngine(id, {
        initProgressCallback: r => self.postMessage({ type: 'progress', text: String(r.text || '') })
      });
      await enginePromise;
      self.postMessage({ type: 'ready', model: id });
    } else if (m.type === 'generate') {
      const engine = await enginePromise;
      if (!engine) throw new Error('model not loaded');
      const out = await engine.chat.completions.create({
        messages: AI.buildPrompt(m.task, m.context, m.text),
        temperature: 0.6, max_tokens: 120, stream: false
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
      proc.onaudioprocess = ev => chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      src.connect(proc); proc.connect(ctx.destination);
      // Stop on a second 'transcribe' message OR after 8 s silence timeout (implement in UI).
      media = { stream, ctx, src, proc };
      self.postMessage({ type: 'listening' });
    } else if (m.type === 'stop') {
      const flat = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let o = 0; chunks.forEach(c => { flat.set(c, o); o += c.length; });
      if (media) { media.proc.disconnect(); media.src.disconnect(); media.stream.getTracks().forEach(t => t.stop()); media.ctx.close(); media = null; }
      const asr = await asrPromise;
      const out = await asr(flat);
      self.postMessage({ id: m.id, result: out.text });
    }
  } catch (err) { self.postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
