// The browser build against the native engine, number by number.
//
//   node browser/parity/parity.mjs <ohcamel_web.bc.js> <parity_native.exe>
//
// Both are sent the same commands: every session of every crisis window, and at
// intervals the stress suite, a price change and orders the gate passes and
// refuses. Every string, flag, list of recomputed nodes and breach must be
// identical; every number must agree to 1e-9 relative (Owl's normal quantile and
// BLAS round differently in the last few bits).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [js, exe] = process.argv.slice(2).map((p) => resolve(p));
createRequire(import.meta.url)(js);
const browser = (line) => globalThis.OhCamel.call(line);

const lines = [];
const send = (cmd, args = {}) => lines.push(JSON.stringify({ cmd, args }));
for (const [window, sessions] of [["covid", 103], ["gfc", 166], ["rates-2022", 250]]) {
  send("open", { window });
  for (let i = 1; i <= sessions; i++) {
    send("step");
    if (i % 25 === 0) {
      send("stress");
      send("price", { symbol: "JPM", price: 40 + i });
      send("order", { symbol: "NVDA", qty: 5000, fill: true });
      send("order", { symbol: "NVDA", qty: -500, fill: true });
      send("order", { symbol: "XOM", qty: 100, fill: true });
    }
  }
  send("step"); // past the end: both must refuse
}
send("price", { symbol: "TSLA", price: 1 });
send("price", { symbol: "AAPL", price: -1 });

const native = spawnSync(exe, { input: lines.join("\n") + "\n", encoding: "utf8", maxBuffer: 1 << 30 });
assert.equal(native.status, 0, native.stderr);
const replies = native.stdout.trimEnd().split("\n");
assert.equal(replies.length, lines.length);

let numbers = 0;
let worst = 0;
let errors = 0;
let refused = 0;
let filled = 0;
function same(a, b, path) {
  if (typeof a === "number" && typeof b === "number") {
    numbers++;
    // Relative to the larger, with a floor for differences of near-equal
    // dollar amounts (a P&L of exactly zero on one side).
    const gap = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1);
    worst = Math.max(worst, gap);
    assert.ok(gap <= 1e-9, `${path}: browser ${a}, native ${b}`);
  } else if (a && b && typeof a === "object" && typeof b === "object") {
    assert.deepEqual(Object.keys(a), Object.keys(b), path);
    for (const k of Object.keys(a)) same(a[k], b[k], `${path}.${k}`);
  } else assert.equal(a, b, path);
}
lines.forEach((line, i) => {
  const reply = JSON.parse(browser(line));
  if (reply.error) errors++;
  if (reply.passed === false) refused++;
  if (reply.passed && reply.events.length) filled++;
  same(reply, JSON.parse(replies[i]), `#${i} ${line}`);
});
assert.equal(errors, 5, "exactly the five commands meant to be refused were");
assert.ok(refused > 0 && filled > 0, "the gate both passed and refused");
console.log(
  `parity: ${lines.length} commands, ${numbers.toLocaleString("en-US")} numbers, largest relative gap ${worst.toExponential(1)}; gate refused ${refused}, filled ${filled}`,
);
