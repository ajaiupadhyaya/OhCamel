# The engine in a browser

`make browser` compiles the risk engine to one JavaScript file,
`_build/default/browser/ohcamel_web.bc.js` (834 kB, about 270 kB gzipped). A page can then run the graph, the limits,
the pre-trade gate and the stress suite with no server. The page at ajaiupadhyaya.com/ohcamel is built on it.

It needs js_of_ocaml in the switch: `opam install js_of_ocaml js_of_ocaml-ppx`. Everything here is enabled only under
`--profile browser`, so `dune build`, the tests and CI do not need it.

## What is compiled

`engine/dune` copies `lib/`'s own files (`graph.ml`, `risk_metrics.ml`, `limits.ml`, `gate.ml`, `stress.ml` and what they
use) at build time. They are not edited. Two things are this directory's own:

- `engine/owl.ml` stands in for Owl, whose C and BLAS cannot become JavaScript. It has only the functions the risk path
  calls. Options are refused, because the replayed book holds none.
- `session.ml` replays the six-name synthetic book through `docs/crisis/*.csv`. It writes input cells and reports what
  the graph published. It computes no risk number.

## Commands

`OhCamel.call(line)` takes `{"cmd": ..., "args": {...}}` as a string and returns a JSON string. In a Web Worker, post
`{id, line}` and the reply comes back with the same `id`. An error is `{"error": "..."}`.

| `cmd` | `args` | Reply |
|---|---|---|
| `open` | `window`: `covid`, `gfc` or `rates-2022` | The graph's nodes and edges, the session count, the book's state |
| `step` | | One session: six ticks and a close, each with the nodes that ran, and the P&L against the VaR of the night before |
| `price` | `symbol`, `price` | One tick |
| `order` | `symbol`, `qty` (signed), `fill` | The gate's verdict; the fill is applied if it passed and `fill` is true |
| `stress` | | The standard and sector scenarios, less the rate shock (the files hold no yield series) |
| `bench` | `names` (2 to 400), `budget_ms` | A tick against `bench/baseline.ml`'s full recompute, timed where it runs |

## The check

`parity/` builds the same commands on the native engine with the real Owl. `parity/parity.mjs` sends both the same 627
commands, covering all 519 sessions of the three windows, and compares every reply. Strings, flags and recomputed-node
lists must be identical and numbers must agree to 1e-9 relative. On 2026-12-25 it compared 41,802 numbers and the largest
gap was 1.3e-13.
