# Run a test: a demonstration on the Machine (2026-11-29)

**Why.** The owner: the home page needs something a general visitor can click that shows how the visualization
works and what the system is for. The Tour is eight dense passages; The day replays job runs and explains nothing.

**What.** A "Run a test" button above the side panel's tabs. It follows one real series (the selected one, else NVDA)
from its feed to the book along edges the graph has, a stop at a time. The camera goes to each stop, the route so far
lights amber and the next hop cyan, and the panel says three things in plain words: what it is, what it did (the
payload's own figures and times), why it is here. It opens on how to read the picture and closes on what the machine
is for. It moves on by itself after time to read a step (7 to 22 s by length); pause, back, next, the arrow keys, Esc.
Under reduced motion it waits to be asked.

**Approaches.** (1) This trace over the real graph: chosen, because it demonstrates rather than describes and every
mark stays real. (2) The Tour rewritten plainer with a start button: cheaper, still a read. (3) A separate explainer
page: drifts from the live data.

**The calls made building it (the builder's, not the owner's).**
- The route prefers a strategy on the way to the book, else the shortest way to the book, else the nearest published
  result, else the series alone; the captions say which happened ("not as a trade in NVDA, but as part of how much
  risk every trade takes").
- Not in the address, like the replay: it is something the page is doing. Selecting a node, changing tab, the replay,
  or an address from outside ends it. A click on empty space does not.
- Its words are fixed when it starts, so a newer read of the machine does not rewrite a caption under the reader.
- The list view (`?view=list`, no WebGL) has no test.
- `OHCAMEL_WEB_API` lets `npm run dev` proxy `/api` to another backend; it was verified against the public host's data.

**Where.** `quant/web/src/pages/machine/`: `trace.ts` (route, scene web, captions; pure), `useTrace.ts` (the run),
`TracePane.tsx` (button and step), `scene.ts` (`setTrace`), `Instrument.tsx`, `SidePanel.tsx`, `keys.ts`, `machine.css`.
