'use strict';

// Replay the exported words only. Do not treat text in the trace as code.
const {isDeepStrictEqual} = require('node:util');
const {readFileSync} = require('node:fs');
const {assemble} = require('../src/rv32');
const {timeline} = require('../src/machine');

function replay(trace) {
  if (trace?.version !== 1 || !Array.isArray(trace.steps) || !Array.isArray(trace.words) ||
      trace.words.length < 1 || trace.words.length > 64 ||
      !trace.words.every(w => typeof w === 'string' && /^0x[0-9A-F]{8}$/.test(w))) {
    throw new Error('Expected a version 1 trace with 1–64 machine words and a steps array.');
  }
  const run = timeline(assemble(trace.words.join('\n')));
  for (let i = 0; i < trace.steps.length; i++) {
    if (!run.step()) throw new Error('Execution stopped before recorded step ' + (i+1) + '.');
  }
  const actual = run.exportTrace();
  for (const [index, step] of actual.steps.entries()) {
    if (!isDeepStrictEqual(step, trace.steps[index])) throw new Error('Mismatch at step ' + (index+1) + '.');
  }
  if (!isDeepStrictEqual(actual, trace)) throw new Error('Trace metadata or final state differs from replay.');
  return actual;
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node tools/replay.js trace.json');
    const result = replay(JSON.parse(readFileSync(process.argv[2], 'utf8')));
    console.log(`Matched ${result.steps.length} steps · ${result.status} · PC ${result.pc}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {replay};
