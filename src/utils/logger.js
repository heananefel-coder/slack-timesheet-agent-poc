'use strict';

function timestamp() {
  return new Date().toISOString();
}

const logger = {
  info(msg, data) {
    const out = data ? `${msg} ${JSON.stringify(data)}` : msg;
    console.log(`[${timestamp()}] INFO  ${out}`);
  },
  error(msg, err) {
    const detail = err instanceof Error ? err.message : JSON.stringify(err ?? '');
    console.error(`[${timestamp()}] ERROR ${msg}${detail ? ` — ${detail}` : ''}`);
    if (err instanceof Error && err.stack) console.error(err.stack);
  },
  warn(msg, data) {
    const out = data ? `${msg} ${JSON.stringify(data)}` : msg;
    console.warn(`[${timestamp()}] WARN  ${out}`);
  },
};

module.exports = logger;
