// ESM bridge for the CommonJS AI adapter (mirrors core-bridge.js).
import '../radix-src/ai-engine.js';
export const { createAiAdapter } = globalThis.NovaAIAdapter;
