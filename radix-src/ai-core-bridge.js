// ESM bridge for the UMD ai-core module (mirrors core-bridge.js / ai-bridge.js).
// ai-core.js is a classic UMD script that sets globalThis.NovaAI; importing it
// for side effects then re-exporting the global avoids fragile CJS named-export
// inference in esbuild.
import '../web/ai-core.js';
export const AI = globalThis.NovaAI;
