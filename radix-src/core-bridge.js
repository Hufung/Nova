// Bridge the existing pure model into the ESM/React bundle.
// core.js is a UMD-style script: sets globalThis.NovaCore and module.exports.
import '../web/core.js';
export const Core = globalThis.NovaCore;
