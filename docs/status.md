# OhCamel — state of the project

*As of 2026-11-25, the end of the completion plan (Stages 0 to 5 on branch `completion`, 39 tasks). The head of
this file below is the finished state. What was the head before it, as of 2026-10-27 to 2026-10-31, is kept
unchanged under its own dated heading, and the sections after it are as they were except where marked.*

## The finished state (2026-11-25)

The project is **finished as code and checked by a script**: [`scripts/check-done.sh`](../scripts/check-done.sh)
prints one line for each item of the spec's *What "finished" means*
([`superpowers/specs/2026-11-15-the-completion.md`](superpowers/specs/2026-11-15-the-completion.md)), each `ok`,
`FAIL: <why>` or `not checked: <why>` (check 2's `ok` adds that its dollar half is not checked). It is read-only and never goes near the droplet. What is left is the
owner's: approvals, deploys and a few commands that only the droplet can run. They are listed below, and until
they are done the script says so rather than passing.

**The desk is HALTED BY HAND.** The kill switch tripped on `dd-cap` on 2026-11-05. That trip was **lost at the
2026-11-16 restart** (the `fff8933` deploy), because that build did not yet journal trips. The desk has been halted
by hand since 2026-11-16 01:39Z on the owner's instruction; a hand's halt is journaled, survives restarts, and only
the owner lifts it. Nothing the completion did lifts it, and nothing has been deployed to the droplet by the agent.
It is paper only throughout.

**What is done** (each task reviewed clean; the ledger is `.superpowers/sdd/2026-11-15-the-completion/progress.md`):

- **The desk can be left alone.** A limit trip is journaled and survives a restart; it debounces (three breached
  observations over 30 s) and, on the live host (whose switch is enabled), lifts only by the owner's reset -- the
  hysteresis rule lifts only an alert, never a trip; a limit that cannot be evaluated refuses risk;
  stops are evaluated at the close (INC-02's draft rules: a drawdown line of a multiple of the strategy's ex-ante
  volatility, floored and capped, and a sessions rule); the VaR forecast is scored against the hypothetical P&L of
  the positions held (Kupiec, Christoffersen, the Basel light) and the page carries counts, never sizes; alerts
  page. The simulated soak (`test/desk_async`, case `soak`) runs a week through a gap day: trip, reduce, flatten,
  restart still tripped. Reducing through a trip (`reduce_through_trip`) stays off in every real book until R2 is
  approved.
- **The record is true.** Strategy P&L includes dividends and costs, is marked to official closes, and carries a
  signed cost against the arrival mid; one sub-ledger check per night says which name breaks.
- **Every verdict is about the thing that trades.** The farm is scored at gross 1, decided at a close and filled at the
  next open, against its universe's equal-weight buy-and-hold, with the one costs file's tiered half-spreads, borrow
  and financing, a capacity figure, and an append-only trial ledger that counts every trial ever run. The
  gates are the charter's, as the spec's default R3 sets them, **awaiting the owner**.
- **The live experiment can reject something.** INC-02 is a draft with one pooled test (500 sessions, PSR at least
  0.95, power computed), whose verdict reads NOT STARTED until the owner approves it and a first fill follows.
- **Every published number that can be regenerated is**, from a code SHA, a data hash and a seed (`tools/regenerate.py`).
  Not regenerable, and why (`jobs/provenance.py`, `NOT_REGENERABLE`): the ingests (a vendor's answer), the signal
  producers and overlay (they write the desk's documents), `desk.report` (the live engine's session at 16:30), Kronos and
  the self-test (wall-clock and process stamps), and `farm.sweep` (which cells it evaluates depends on a wall-clock budget
  and on the previous artifact's order). The farm's evidence is its manifest instead, check 3.
  Data widened: delisted names, a calendar, French's library and a committed Fama–French slice.
- **Every formula on the site fits its instrument.** Densities pass Task 4.1's amended condition on the committed
  SPY chain; American options are inverted on a CRR tree; the volatility league scores forecasts of one quantity,
  the close-to-close variance of the session; SVI, SSVI and Heston (COS) are one league; covariance and beta have
  leagues; Fama–MacBeth and GRS are tested against a committed French slice; Almgren–Chriss and the measured cost
  sit side by side.
- **The site says what is true today.** `/api/ledger` is built from the running system, not typed.

**Not as the plan wrote it.** The plan's check 6 named a density integral in [0.99, 1.01]; that quantity telescopes
to a constant for any smile and could never fail (Task 4.1's review), so the script applies the amended condition:
no `DensityError`, negative mass within tolerance, the finite-difference density integrated on the grid within
1e-3 of the closed form, the mean within 0.5% of the forward, and g at least -1e-10 on a 600,001-point grid. The
plan's check 6 also said the vol league's note says `close_to_close`; the code's label is
`close-to-close daily variance of the session` (`vol_league.TARGET_LABEL`), so that is what the script asserts. Check 5 covers the atlas and the surface league, not the farm: `farm.sweep` is not regenerable (above), so
`tools/regenerate.py` refuses it with exit 2. Check 2 runs the desk's own rule, not a copy of it: `ohcamel
journal-subledger FILE` (read-only, `desk/journal_cli.ml`) judges the names a strategy has traded, less those with an order
that may still fill, against the last close's marks, as `Oms.subledger` does, so holdings that predate the journal (the
droplet's AAPL, MSFT, NVDA, JPM, XOM, CVX) are never breaks. The plan's second half, strategy P&L summing to the account
within $1, is **not checked**: the journal records the account's equity but not what moved it outside the strategies' names
(those pre-journal holdings, interest), so a dollar sum would not isolate the sub-ledger; the line says so. Check 7 compares
with today's date in New York, the date the ledger is built on.

### Running the definition of done

```
scripts/check-done.sh --strict \
    --journal J --farm F --trial-ledger L --atlas A --surface S --warehouse W --ledger URL
```

With no arguments it checks what needs none (the soak, INC-02, the SPY chain) and says `not checked` for the rest.
Exit status 1 is any `FAIL`; with `--strict`, 2 is any `not checked`. **Finished means all seven lines `ok`.**

**The owner's command against the droplet's data** (the agent never touches the droplet; everything here is a read,
and the script writes only its own scratch directory):

```
# on the laptop: last night's journal copy and the newest warehouse export, off-box and read-only
deploy/pull-backups.sh                                   # -> ~/Backups/ohcamel/{desk-DATE.db,warehouse/DATE}
D=~/done-check; mkdir -p "$D"
# the newest artifacts and the trial ledger, copied out of the worker container (nothing is written to it)
for k in risk.mc_atlas farm.sweep vol.surface_league; do
  id=$(ssh ohcamel "docker exec ohcamel-ohcamel-worker-1 ls -t /data/artifacts/$k | head -n 1")
  mkdir -p "$D/artifacts/$k"
  ssh ohcamel "docker cp ohcamel-ohcamel-worker-1:/data/artifacts/$k/$id -" | tar -xf - -C "$D/artifacts/$k"
done
ssh ohcamel "docker cp ohcamel-ohcamel-worker-1:/data/artifacts/trial_ledger.jsonl -" | tar -xf - -C "$D/artifacts"
cd <the checkout at the deployed sha>
scripts/check-done.sh --strict \
    --journal "$(ls -t ~/Backups/ohcamel/desk-*.db | head -n 1)" \
    --farm "$D/artifacts/farm.sweep/$(ls -t "$D/artifacts/farm.sweep" | head -n 1)" \
    --trial-ledger "$D/artifacts/trial_ledger.jsonl" \
    --atlas "$D/artifacts/risk.mc_atlas/$(ls -t "$D/artifacts/risk.mc_atlas" | head -n 1)" \
    --surface "$D/artifacts/vol.surface_league/$(ls -t "$D/artifacts/vol.surface_league" | head -n 1)" \
    --warehouse "$(ls -dt ~/Backups/ohcamel/warehouse/*/ | head -n 1)" \
    --regen-on ohcamel \
    --ledger https://ohcamel.ajaiupadhyaya.com/api/ledger
```

`--regen-on ohcamel` (since 2026-12-01) runs check 5's two regenerates on the droplet, in the quant image each
artifact's manifest names: one container per artifact, no network, the droplet's own artifact and its own export of
`--warehouse`'s day mounted read-only, the re-run in the container's scratch. It is how check 5 can be `ok` at all:
the atlas' GJR fits move by about 1e-6 between the droplet (Linux, x86-64) and the laptop (macOS, arm64), and the
comparison is at 1e-9, as `tools/regenerate.py` says when it differs. Run it when the worker is idle (restoring the
export takes about 1.3 GB beside the worker's own 1.3 GB cap on a 4 GB droplet; seven minutes for the atlas). Without
the flag the regenerates run on the laptop, as before. **The export must be the first one AFTER the artifacts**: the
20:00 ET atlas and the 21:10 ET surface league regenerate from the 01:30 ET export of the next morning, so run the
command after that export, with the artifacts of the evening before it (not with artifacts made after it).

The script's own code (this `scripts/check-done.sh`, the probe and `journal-subledger`) is in the checkout and needs no deploy, but checks 3, 5 and 7 read artifacts and a ledger the droplet made: check 3 needs a farm artifact that carries `capacity_usd`, fill `open` and the trial ledger (Stage 2), check 5 needs the regenerable artifacts made by a sha that has `tools/regenerate.py` (Stage 3), and check 7 needs the served `/api/ledger` (Task 5.1). Those exist on the droplet only after a deploy at or after `b5fabac`, which the `594df16` hold forbids until INC-02 is approved, and then a nightly run at that sha. Until then those lines honestly read `FAIL` or `not checked`. The checkout must be at the sha the artifacts were made by, or `tools/regenerate.py` refuses (exit 3). Run it from the
laptop's `quant` environment (`quant/.venv`), and build the soak first (`make test`) so check 1 runs the suite.
The same steps are in [`runbooks/desk.md`](runbooks/desk.md).

**The first local run** (2026-11-25, on the checkout at the end of Task 5.3; nothing from the droplet):

```
1. the desk can be left alone (soak: trip, reduce, restart tripped): ok
2. the record is true (the desk's sub-ledger rule on a journal copy): not checked: no journal copy given
3. the farm is scored as traded (fill open, gross 1, capacity, trials): not checked: no farm artifact given
4. the live experiment can reject something (INC-02 approved, pooled_test): FAIL: INC-02 is not approved: its Approved-by line is empty (the approval is the owner's to give)
5. every published number regenerates (atlas, surface): not checked: no artifacts given (missing --atlas --surface --warehouse)
6. every formula fits its instrument (SPY densities, put/call IV, vol target): ok
7. the site says what is true today (ledger as_of): not checked: no ledger given (--ledger FILE or URL: the /api/ledger answer)
```

**The first run against the droplet's data** (2026-12-01 21:50 ET, by the agent's scheduled run, on a worktree at
the deployed `59c0a9f`; journal copy `desk-2026-12-01.db`, export `warehouse/2026-12-01`, atlas
`01M8T48JYQFMZ90V784VC6P5H4`, farm `01M8QW577A1YPPDJQ7W5STY9KZ`, surface league `01M8QNVS6VV23CWMPH6DJD5GG6`):

```
1. the desk can be left alone (soak: trip, reduce, restart tripped): ok
2. the record is true (the desk's sub-ledger rule on a journal copy): ok (shares: the dollar half is not checked: the journal does not hold what moved the account's equity outside the strategies' names)
3. the farm is scored as traded (fill open, gross 1, capacity, trials): ok
4. the live experiment can reject something (INC-02 approved, pooled_test): ok
5. every published number regenerates (atlas, surface): FAIL: regenerate refused or differed: 01M8T48JYQFMZ90V784VC6P5H4 (exit 2:   - market.returns{"args":[["WBD"]],"kwargs":{}}  (source: derived,yahoo)) 01M8QNVS6VV23CWMPH6DJD5GG6 (exit 2:   - market.treasury_curve{"args":["2026-10-19","2026-11-18"],"kwargs":{}}  (source: fred))
6. every formula fits its instrument (SPY densities, put/call IV, vol target): ok
7. the site says what is true today (ledger as_of): ok
```

**It is not finished, for two reasons.**

- **The desk is not trading INC-02.** Monday's steps (item 00's *Left*) were never done: no scheduled task for them
  exists on the laptop (`~/.claude/scheduled-tasks/` has no `ohcamel-record-flatten-lift-halt`), the live log has
  no `owner's flatten` line, the journal's last fills are 2026-11-05, the pre-registration's
  `Roster-6(a) flatten completed:` line is empty, and the switch still reads `halted` on the owner's 2026-11-16
  reason. The flatten is refused outside the regular session, so it could not be done at 21:00 ET, and the halt is
  not lifted before the flatten (Roster-6(a)). Seven `ok` lines would still not be the finish while this stands.
- **Check 5 failed on two reads no export holds**, both fixed the same night (below).

**Check 5's two fixes** (quant only; the engine is untouched):

- `risk.mc_atlas` read each member with `market.returns`, which asks a vendor when the warehouse declines. WBD has
  one bar in the warehouse (2026-10-05, stale), so the read went to Yahoo and the artifact named a read no export
  holds. A member is now read with `warehouse_only=True`: a name the warehouse cannot serve is a row with the
  warehouse's reason, and no vendor is asked. The books' own read is unchanged.
- `vol.surface_league` and `vol.surface_history` took the Treasury curve from FRED itself, though the warehouse's
  `fred` table holds all eleven tenors. `MarketData.treasury_curve(..., warehouse_first=True)` now serves it from
  the warehouse (`readers.warehouse_fred`: every series stored, and the history reaches the window's end or the
  last ingest is within the dataset's 30 hours), else from FRED with the reason. The pages' path is unchanged.

- **Not portable across platforms** (found by regenerating a copy of the 2026-11-30 atlas both ways): on the laptop
  123 of 2,232 member rows moved, the largest by 6.2e-6; on the droplet, in the image that made it, every number
  matched. So `check-done.sh` has `--regen-on HOST` (above), and check 5 is judged where the artifacts were made.

**Found on the way.** The laptop's `quant/.venv` was gone, so checks 3 to 6 first read `not checked`; rebuilt with
`uv sync --frozen --extra dev --python 3.12` and the kernels wheel under Rust 1.85
(`PATH=/opt/homebrew/opt/rustup/bin:$PATH RUSTUP_TOOLCHAIN=1.85-aarch64-apple-darwin`; the default toolchain is
1.80, which the kernels' crates refuse). The owner's command as written also paired tonight's atlas with last night's export,
which predates the evening's bars (the pairing rule above).

### OWNER-PENDING

Since 2026-11-27 the agent works this list under the owner's "FULL PERMISSIONS, FULL AUTHORITY" (the finish,
`docs/superpowers/plans/2026-11-27-the-finish.md`; its decisions in the rulings file, section *The finish*). Only
item 5 is left to the owner by construction. The order is the order of dependence.

00. **The final deploy, 2026-11-27 20:35 ET (market shut), by the agent:** `deploy/deploy.sh --sha bc696e7 --live`,
   smoke 54 passed 0 failed 1 skipped. bc696e7 carries the owner's flatten (`POST /api/desk/flatten`, Roster-6(a)'s
   means, `runbooks/desk.md`), `/api/desk/sessions?since=` with the pooled test's stored decision and its 475-of-500
   INSUFFICIENT DATA rule, the shut-market ex-date exceptions, the droplet kernel rows and the execution page's
   per-fill costs. The hand's halt held through the restart. The nightly products (farm, atlas, surface league,
   desk.report) were enqueued at once so the definition of done reads artifacts this sha made.
   **Left:** Monday 2026-11-30 in session, check the roster's names for splits (item 14), flatten every roster
   strategy with the owner's flatten, write `Roster-6(a) flatten completed: 2026-11-30`, deploy it `--public-only`,
   and after the close lift the halt; INC-02's first session is Tuesday 2026-12-01, and `check-done.sh --strict`
   runs after that evening's chain.
0. **Deployed past the hold, 2026-11-27 13:26 ET (after the 13:00 early close), by the agent on the owner's
   instruction:** `deploy/deploy.sh --sha a10eeb4 --live --during-market`, both hosts, smoke 52 of 52, `deploys.log`
   `ok`, with the INC-02 book of item 4 installed as `~/OhCamel/book.sexp` (the INC-01 book archived as
   `~/book-archive/book.sexp.2026-11-27.pre-inc02`). Before it, `f7366fe --public-only --build` (11:44 ET, `ok`) put the
   wall-limit fix on the worker; a10eeb4 carries it too. After the restart: kill switch enabled, trips on
   `book-cap es-cap dd-cap`, the desk still **halted by hand** on the owner's 2026-11-16 reason, no trip, no open order,
   20 strategies registered. Seen in the live log: Alpaca refuses the quotes subscription (`error 405, symbol limit
   exceeded`: the data plan's 30 symbols), so trade prints mark without the deviation filter, as the feed is built to.
1. **INC-02: APPROVED by the owner on 2026-11-27**, every numbered line as drafted, Roster-6 by option (a)
   (`research/experiments/INC-02/preregistration.md`, *Approval*). The pooled test now also reads the file's
   `Roster-6(a) flatten completed:` line: until it names a date the test reads NOT STARTED, and then the series starts
   at the first fill AFTER that date, so the flatten's own fills are never INC-02's first fill (the final review's
   parked item 3). **The agent's, by the owner's authority (item 00):** flatten INC-01's carried positions in the
   roster's strategies, write that line's date (the last session of the flatten), then lift the halt.
2. **R3, the farm's gates** (spec ruling R3): DECIDED 2026-11-27 by the agent under the owner's authority -- the
   spec's default stands, and for both riding questions (EXP-I01–I03 and Q01's unspent holdout; cells whose
   out-of-sample record cannot reach three regimes) too (rulings file, *The finish*). R2 (reduce through a trip) and R4 and R6 are defaults too. No file may call a ruling the owner's
   before the spec records it (`research/tests/test_rulings_attributed.py` fails if one does).
3. **The deploy hold: LIFTED** (INC-02 approved, its book installed, a10eeb4 and then bc696e7 deployed). History:
   Deploy no sha at or after `594df16`, with `--live` or `--public-only`, until INC-02 is approved
   and `book.sexp` is regenerated (*Deploy, by sha*; *Deploying the desk (completion Task 1.12)*). `main` is at `c1ae5ea`, the completion merged and pushed on 2026-11-26; the hosts are not.
   **Deployed 2026-11-26 (Thanksgiving, market shut):** the owner ran `deploy/deploy.sh --sha d788e86 --live
   --during-market`, so both hosts stand at `d788e86` (Day 3 and Day 4 together). Its smoke failed 8 page checks with no
   response because caddy had been recreated 3 s before; the re-run passed 52 of 52, but `~/deploys.log` keeps that
   deploy's `failed` line, so a rollback by "newest ok" still means `db54ce8`. The halt held through the restart.
   **One deploy still owed, before the hold:** `f7366fe` (branch `auto/hotfix-wall`, cut from `d788e86`): the wall
   limits that `d788e86` brought kill `vol.forecast_league` (slowest droplet run 4,284 s) and `regime.hmm` (3,255 s) at
   M's 2,700 s; the fix gives each its own limit (6,600 s and 5,400 s) and is on `main` too (`b006624`). Images publish
   only from `main`, so it builds on the droplet, off-hours (four images on 4 GB):
   `deploy/deploy.sh --sha f7366fe --public-only --build`. Until it is deployed both kinds fail at 45 minutes.
   **Pass the sha explicitly**: a deploy with the default sha (`origin/main`) targets a sha past the `594df16` hold, and
   its `check-book` step refuses the droplet's INC-01 book.
4. **The INC-02 book, generated 2026-11-27 by the agent** (`~/book.sexp.inc02-candidate` on the droplet, passes
   `check-book` with main's engine): the six words below set, `book_vols` run on the droplet with main's code and image
   (the deployed image's kernels are API 3, main's 5), 18 farm rows measured from the 2026-11 freeze. Two rows are LEFT
   OUT: `farm_low_beta_sectors` and `farm_pairs_distance_sectors` have never had parameters, so under F1 they are never
   emitted and never trade, and `tools/book_ex_ante_vol.py` refuses a book that keeps a farm row it cannot measure; the
   desk refuses a document for a strategy its book does not name, so they fail closed. Re-add them, measured, when a
   freeze first carries them. The incubation total is then 0.50 of the 0.55 cap. The recipe it followed:
   **Regenerate `book.sexp`** from `book.example.sexp` by the recipe in *Changing the book* (every word the live book
   changes is listed there: `trading`, `kill_switch_enabled`, `kill_switch_trips_on`, `reduce_through_trip`,
   `var_window`, and each strategy's `ex_ante_vol`): run `book_vols` on the droplet, write the vols with
   `tools/book_ex_ante_vol.py --vols` (*Getting the book's ex-ante volatilities*). A book with no `(ex_ante_vol F)`
   on a strategy fails to load, which is why the hold covers it. Then deploy `--live` and
   lift the hand's halt only when ready. Do not edit the droplet's book by hand.
5. **`OHCAMEL_ALERT_URL`** in `/etc/ohcamel/ops.env` on the droplet; until then pages are logged only.
6. **The VaR window: DECIDED** -- the INC-02 book carries `(risk ((var_window 250)))`, the default.
7. **After the Day 4 deploy: DONE 2026-11-26 by the agent.** `warehouse migrate` printed version 6 with nothing to
   move (the first ingest after the deploy had applied it on opening the writer); `jobs wall-times` flagged
   `vol.forecast_league` and `regime.hmm` (item 3's hotfix); both raw-bar backfills ran from 15:08 ET and finished
   `done` (corp actions 372 cpu-s, bars 127 cpu-s). The shut-market ex-dates are now excepted by computation
   (`shut_exdates`, `8922c57`): 0 gating drift on the droplet's data (11 excepted). `exchange_calendar` fills on the next weekday 18:30 bars run (the worker's entrypoint
   maps `ALPACA_*` to `APCA_*`; a `docker exec` does not, so pass the keys by hand there).
   **Seen that day:** `ingest.option_snapshots` fails on every name with Cboe HTTP 403 from the droplet too, as in CI:
   the option history has no new day until Cboe answers again.
8. **The backup catch-up: DONE 2026-11-26 by the agent**, as two lines in the `ohcamel` crontab (`@reboot` and
   `*/15`, `runbooks/compute.md`); its first checks logged the session-window hold, which does not know holidays.
9. **Spread measurement: DONE 2026-11-26 by the agent**, on the droplet over the 20 sessions 2026-10-29 .. 2026-11-25
   (IEX quotes; `research/config/costs_measured.csv` and its sidecar, code `b006624`). 41 of 42 rows are measured, most a
   tier below their provisional guess (MDY and SIZE went up to tier 3). The EXP-A01 manifests were re-derived in the
   same commit: only the cost file's hash changed, no number or verdict. USO measured 151.4 bp on IEX, above the widest tier
   (8 bp); the consolidated (SIP) re-measure was refused (HTTP 403 on this data plan), so USO keeps its provisional
   tier 3, a ruling (*The finish*). USO is on INC-02's roster.
10. **The droplet kernel bench: DONE 2026-11-27** (`bcdbbf9`, 13 DO-Regular rows on a10eeb4's image; live with
    bc696e7). History: commit the droplet row, rebuild and redeploy. Until then the
    laptop row stands and says so. Run it on the image of the post-hold deploy, not `d788e86`'s: that image's bench
    has no `--sha` and its wheel has no `heston_price`, so its row would not fit the table `main` dispatches from.
11. **The surface league's first droplet runtime** (`vol.surface_league`, class M's 45 minutes; the worst case is
    40–60 minutes if every name were SPY-sized, and a wall-clock kill loses the night). Record it.
12. **The EODHD decision: NOT BOUGHT** (a ruling, *The finish*; the agent makes no payment): the delisted-name build
    stays switched off and says so; if the owner ever buys it, run
    `tools/accept_delisted.py`. The delisted-fixture test skips until then.
13. **The Day 6 reset** (after 1 and 4): regenerate by the recipe in *Changing the book* (all six changes, not two),
    deploy `--live`, lift the halt. The agent then verifies read-only.
14. **Before lifting the halt, check for splits.** The per-strategy record carries no split adjustment, so a split
    or reverse split in a held name (USO and UNG, both on the roster, have reverse-split history) reads as a
    gain or loss of the ratio and can latch a stop the next night. Check the roster's names for a split since the
    last close, and if one happened, flatten or hold that name by hand before lifting the halt.

Known and deferred, from the reviews (the whole-branch review reads this list): the INC-02 approval parser reads an
ISO date only. (`web/execution.js` renders the per-fill cost fields since `dc5ef78`.) (Fixed in the final review: a
`cov_league` entrant that raises is now skipped alone, and `report.py`'s Stage 3 note is gone.)

## Earlier state, as of 2026-10-27 to 2026-10-31 (superseded by the section above)

*As of 2026-10-27 (the desk's first week of paper trading, read off the droplet and off Alpaca's own order history that day, and the four fixes it called for); the deployed state and the front page as of 2026-10-31; the rest as of 2026-10-08, against `ship/harden`. This is the document to read first when coming back to the repository
after time away, and the one to update when the facts in it change.*

It is an inventory: what exists, where it runs, what is deployed, what it will not do, what was cut, and what
the owner holds. The [README](../README.md) is the front door. [`engine.md`](engine.md) argues the engine's
design with real numbers, and [`quant_notes.md`](quant_notes.md) states its formulas. The
[compute runbook](runbooks/compute.md) operates the worker and its data, and *Operating it* below runs the
host. The second half of this file, from *The engine*, is the OCaml engine's own inventory, which has not changed
since 2026-09-19 except where marked.

The public site is **OhCamel Quant** ([`quant/`](../quant/)): real-data risk, portfolio construction, factors,
backtesting, options, rates and macro, and fundamentals. It also shows seven scheduled research products (P1–P7)
computed on the droplet. The synthetic demo engine no longer runs on the public host (`ohcamel-demo` sits behind
the `demo` compose profile). The live engine runs the paper desk on the live host.

The front page, `/`, is **The Machine**: the system's own dependency graph, read live from `GET /api/machine`,
from the world's data through the warehouse, the jobs' 24-hour clock, the products and the strategies to the
book. It has an eight-step tour, a test that follows one series from its feed to the book a stop at a time ("Run a test"), a plain reading of every node and a replay of the day, and `?view=list` holds the
same content without WebGL. The endpoint serves its last good build and refreshes it in the background; its runs
are read on every request and move live through `/api/jobs/events`. The Tape moved to `/tape`. The live book
reaches the page as `book_summary`, a table on the `desk.report` artifact: the kill-switch state and trips, limit
names, kinds and scopes, and the position count, and never a position's name or size or a limit's threshold. The
page's own "stale" means a scheduled fire was missed by more than two hours, not `max_age` below.

The live book is off the public API. `/api/artifacts` serves `desk.report`'s `book_summary` and nothing else of it,
and `signals.overlay`'s `overlay` and `sources` but not `names`, by an allowlist (`PUBLIC_TABLES` in
`api/routers/artifacts.py`), so a table added to either is private until someone lists it. Until 2026-10-31 the fills
by symbol, per-strategy P&L, the account's closing figures and the desk's target weights by symbol were all public
there. The files stay on the droplet, and the desk's own reporting is unchanged.

A page says what it is without JavaScript. FastAPI fills the shell per path from `api/seo.py`: title, description,
canonical URL, preview tags and a short plain description inside `#root`, which React replaces. `/robots.txt` and
`/sitemap.xml` are what they say, and an unknown path is a 404 that still boots the app's own not-found page. `/engine`
replays `docs/perf/propagation.json`, a recording of what each kind of input recomputes in the real graph on an example
book of real closes (`make propagation`), because the live graph's node names are the book's positions; regenerate it
when the graph changes. `/risk` has liquidity (days to liquidate, square-root impact, L-VaR), the first place
`lib/liquidity.ml`'s definitions run, on half-spreads that are stated assumptions. A 13F import can carry the filing's
options as an overlay at an assumed delta; a 13F gives no strike or expiry, so they are not priced.

---

## Where it runs

*(As of 2026-11-02. Since then the ledger records the owner deploying `4cd3848 --public-only` and `db54ce8 --live` on 2026-11-16 (23:07Z), and `d788e86 --live` on 2026-11-26, so the hosts stand at `d788e86`. Read the droplet's `/api/health` sha before trusting this table.)*

| | |
|---|---|
| Public site | **https://ohcamel.ajaiupadhyaya.com** — OhCamel Quant on real data, no credentials. Every `/api` route is public |
| Live host | `https://live.ohcamel.ajaiupadhyaya.com` — the OCaml engine against Alpaca (IEX) and FRED, behind basic auth; the owner holds the password |
| Host | One DigitalOcean droplet, `s-2vcpu-4gb` (two shared vCPUs), Ubuntu 24.04, nyc3, `138.197.116.165` |
| Cost | $24/month, metered hourly, capped |
| Proxy / TLS | Caddy, Let's Encrypt, HTTP→HTTPS 308, HSTS, a CSP measured per route. Only Caddy has a host port |
| DNS | Porkbun: A records `ohcamel` and `live.ohcamel` on the owner's domain |
| **Deployed — public host** | **`831491b`**, deployed by the owner on 2026-11-02 23:32 ET with `--live` (both hosts). The bridge stays on |
| **Deployed — live host** | **`831491b`** (INC-01's stop rules, on top of `b81260c`'s 406 retry, zero-return roll and restart-proof halt), deployed 2026-11-02 23:32 ET with `--live`; the pre-deploy journal copy is `/var/backups/ohcamel/pre-deploy-20261103T043206Z-b81260c97d7e.db`. Checked after: 35 session closes restored, one open order reconciled, 31 positions matching the venue, 23 strategies registered and active, kill switch armed and clear, no restart. The first stop evaluation runs at the 2026-11-03 close |
| Not deployed | Only the docs commit that wrote this row |

**Data on the droplet (2026-10-08).** The warehouse backfill ran through the queue. `ingest.universes` finished,
and `ingest.bars_daily` filled 563 keys to as-of 2026-10-07 in 322 cpu-s at 233 MB peak. The factors are as of
2026-08-31, the newest month Ken French had published. SEC facts and 13F holdings wait for Sunday's runs. The
EXP-Q01 universe is not frozen yet: the freeze needs `ship/harden`'s persistent `--write` (the image is
read-only) and runs once after it is deployed.

## What runs on the droplet

Compose services (`deploy/docker-compose.yml`). Slices and CPU weights decide who yields under contention, and
memory ceilings are caps, not reservations.

| Service | Image | Profile | Slice, weight, memory | What it does |
|---|---|---|---|---|
| `caddy` | caddy | default | web, 1024, 128 MB | TLS, routing, CSP and headers |
| `ohcamel-quant` | `ohcamel-quant` | default | web, 1024, 1 GB | The API and the built site; opens the warehouse read-only per request |
| `ohcamel-worker` | `ohcamel-quant` | default | batch, 128, ≤ 1.75 CPUs, 1280 MB, OOM rank 800 | One job at a time from `/data/jobs.sqlite`, each in a child process; the scheduler thread; the warehouse's only writer |
| `ohcamel-hostd` | `ohcamel-hostd` (Rust, scratch image) | default | web, 1024, 32 MB | CPU, steal, iowait, memory and per-slice use every 5 s; read at `/api/ops/host` and by admission |
| `ohcamel-live` | `ohcamel` (OCaml) | live | rt, 4096, 512 MB | The live engine and paper desk |
| `ohcamel-research` | `ohcamel-research` | live | batch, 256, 384 MB | The research service's post-close signal run |
| `ohcamel-backup` | `ohcamel` | backup | — | One-shot copies for `deploy/backup.sh` and `deploy/restore.sh` |
| `ohcamel-backup-status` | `ohcamel-quant` | backup | — | One-shot: writes the nightly backup's record, `/data/ops/backup.json`, for the Ledger |
| `ohcamel-demo` | `ohcamel` | demo | rt | The synthetic engine; harness only |

**Admission** (`quant/src/ohcamel_quant/jobs/admission.py`): a job starts only when hostd's `mem_available`
minus 512 MiB covers its class (S 256, M 640, L 1152 MiB). A heavy job never starts 09:25–16:05 New York on a
session day. Jobs get 1 thread inside that window and 2 outside it. When hostd is unreadable, nothing starts.

**Schedules** (`quant/src/ohcamel_quant/jobs/schedules.yaml`, New York wall time; `GET /api/jobs/schedules` shows
the next runs):

| Kind | When | Class | Product |
|---|---|---|---|
| `ingest.option_snapshots` | weekdays 15:42 (pull `1545`, before the close) and 16:20 (pull `1620`) | S | warehouse (30 underlyings) |
| `ingest.corp_actions` | weekdays 18:20 | S | warehouse (splits, cash dividends; Yahoo) |
| `ingest.bars_daily` | weekdays 18:30 | S | warehouse (and its raw bars) |
| `ingest.bars_minute` | weekdays 19:00, and every 30 min 10:00–15:30 | S | warehouse (50 names) |
| `ingest.fred_warehouse`, `ingest.fred` | daily 07:00, 06:30 | S | warehouse, FRED cache |
| `ingest.universes`, `ingest.factors` | Sun 05:00, Sat 06:00 | S | warehouse |
| `ingest.sec_facts` (heavy), `ingest.holdings_13f` | Sun 04:00, 04:30 (clear of the 06:30 UTC warehouse export) | M, S | warehouse |
| `risk.mc_intraday` | weekdays 09:45 and every 15 min 10:00–15:45 | S | P1 intraday |
| `risk.mc_atlas` | weekdays 20:00 | M heavy | P1 |
| `vol.surface_history` | weekdays 21:00 | M heavy | P7 |
| `vol.forecast_league` | weekdays 21:30 | M heavy | P2 |
| `farm.sweep` | weekdays 23:00, 90-min budget | L heavy | P4 |
| `cov.league` | Sat 08:00 | M heavy | P3 |
| `beta.league` | Sat 08:30 | M heavy | P3 companion: rolling OLS vs Kalman beta, sectors vs SPY (artifact only, no page yet) |
| `regime.hmm` | Sat 09:00 | M heavy | P6 (EXP-Q02) |
| `models.xs_lgbm` | 1st of the month 22:30 | M heavy | P5 (EXP-Q01) |
| `ops.data_integrity` | weekdays 19:15 | S | Watch: unadjusted splits, bad prints, stale series, adjustment drift (detects, never repairs) |
| `kronos.shadow` | weekdays 22:15 | L heavy | Watch: Kronos (FAILED EXP-K01) vs the incumbents, prospective, append-only; torch in `/opt/kronos`, ~0.6 GB peak |
| `factors.screen` | Sun 07:00 | M heavy | Watch: the owner's factor ledger re-screened on the warehouse universe, exploration window only |
| `ops.selftest` | daily 04:05 | S | end-to-end check |

Each kind's latest artifact counts as stale after its `max_age` in the same file, a little over one period, and
the pages hatch it. Public `POST /api/jobs` accepts only `ops.selftest` and the four `api.*` kinds (requests over
the synchronous caps), with a per-client cap and rate limit.

**Data** (`/data` on the `quant_data` volume): `jobs.sqlite` (queue, artifact ledger, scheduler record),
`artifacts/<kind>/<id>/` (immutable, retained per kind), `warehouse.duckdb`, `experiments/EXP-Q01/universe.yaml`
(after the freeze), `deck/recorder.sqlite`, and the Parquet vendor cache.

**Code and tests.** The Quant suite is <!-- count:quant-tests -->2701<!-- /count --> tests, offline against
committed real data and a fixture warehouse, and it passes on the Rust kernels and on the NumPy references. The
Rust crate, the web app and the deploy scripts have their own suites. CI runs all of them, and
`scripts/check-counts.sh --verify` holds the published count to pytest's collected count.

## Autonomous trading

Three tiers decide what a signal may do: the book's `sizing` word sets a strategy's tier; the validation block
decides only whether a `live` strategy may be sized (R6); an incubation strategy is sized whatever its status, under
the cap, and labelled. **ADVISORY**: shown with its rule and never sized. **INCUBATION**: the charter's amended sentence is the whole licence, *On the paper venue, and only there, the owner may register a strategy as `incubation`: it is sized under the book's incubation caps whatever its status, its validation block is carried unchanged, every order, page and report it touches says INCUBATION, its realised record is scored with this charter's statistics and stop rules the owner wrote before it traded, and promotion to `live` never follows from that record by itself.* **LIVE**: only `status: pass`
is sized as live, and nothing promotes a strategy to it but the owner. The first pre-registration,
[INC-01](../research/experiments/INC-01/preregistration.md), closed at 2026-11-05, the day its drawdown cap was
changed after it tripped (its *Amendment A1*); nothing binds the incubation book now. Its successor,
[INC-02](../research/experiments/INC-02/preregistration.md), is a draft awaiting the owner's approval line by line,
and the kill switch stays halted until the owner approves it.

**The roster.** INC-01 traded 23 strategies at 0.025 of equity each under `incubation_cap 0.60`
(`research/experiments/INC-01/roster.yaml`, kept as it traded). INC-02's draft roster, which the producers now
read, is 22 strategies at 0.025 under `incubation_cap 0.55`, with canary sessions at `incubation_cap 0.10`:
`research/experiments/INC-02/roster.yaml`. The front page labels it a draft until INC-02 records the owner's
approval.

| Producer | When (New York) | What it writes |
|---|---|---|
| `signals.daily` | weekdays 18:45 | one contract-v1 document per roster cell, on its own rebalance dates |
| `signals.overlay` | 09:20, 09:40, every 15 min 10:00–15:45, 18:40, 18:50, 20:10 | one `exposure_scale` from volatility targeting |
| `desk.report` | weekdays 16:30 | the session's fills, P&L per strategy, refusals and overlay path, and `book_summary` for the front page |

**The overlay rule.** `exposure_scale = min(1, σ_target / σ̂)` with `σ_target` 0.10 from the book, multiplied by the
drawdown governor, sizes every incubation and live target; a stale overlay falls back to `overlay_fallback`, an
absent one reads 1.0. Every desk order is a day limit off the quote fetched as it is sent (Task 1.7, below); a
document judged in the evening stays pending and is planned and sized at the first pass from 09:35 New York, at the
current mark; nothing is sized before the venue's clock has answered; the adjust pass holds while the
overlay is stale and acts on governor moves -- until the overlay is older than `overlay_max_age` (4 session hours by
default) or its age cannot be told, when every held sizing decays to `overlay_fallback` (never above the overlay's own
value), and the factor it holds is never above the latest accepted overlay's scale. A drawdown that cannot be read
governs at `overlay_fallback` (never above the last governor read; with a governor already read, only after it has
gone unread for the alerts' `raise_after_n` adjust passes over `raise_after_s` seconds), and a limit the kill switch
trips on that cannot be evaluated refuses any order that raises gross notional -- at once, rotations included. On the
live book that is both `dd-cap` and `var-cap`, and the historical VaR behind `var-cap` cannot be evaluated whenever
ANY name in the universe has an empty return window: after a restart until the daily bars load, or for as long as one
symbol's bars keep failing. For that whole time the desk can reduce, but cannot add gross. A re-size that lowers a
strategy's size -- a decay, a governor's cut -- sends only the legs that shrink its own positions and drops, by name,
any that would grow one, so the gate's refusal of a growing leg never holds the sells beside it (a fresh, trusted
re-size and a same-scale completion go whole; a completion that lands during a governor's cut shrinks only, like the
cut). On the live wiring the drawdown is unreadable only when equity is not
finite, and then no rebalance can be planned at all, so the debounced unread-drawdown sell-down does not execute there:
the governor shows the fallback and the gate refuses raises. A partial re-size leaves the band's reference at the old
sizing row, so a strategy can stay under the reading until a move beyond the band; the drift is toward under-size only.

**What the first week of fills taught, and what changed (2026-10-27).** Alpaca's own order history for the paper
account showed 55 of the desk's 59 market-on-open orders **expired at the opening auction unfilled** (two filled,
three in part), and the desk had no answer to an expired order: the adjust pass compared scales, the scale had
not moved, and a strategy whose auction orders expired held nothing all month. Four changes, each with its own
commit and tests:

- **The completion** (`desk/intake.ml`). Before the band, the adjust pass asks the journal for the orders of the
  strategy's latest document that ended with shares unfilled after its latest sizing
  (`Journal.source_orders_unfilled`: expired, cancelled, refused by the venue or before the wire, a partial fill
  included). Any such order is a sizing that did not hold, and the strategy is sized again from its document in the
  intraday mode -- day limit orders at the mark plus `intraday_slip_bps`, in waves, each waited on -- its sizing row
  `complete`, noted `completion`. At most three completions a session for one strategy, counted only when orders
  reached the venue. So an auction that expires an order is answered a few minutes after the open, at a limit
  rather than the auction print; on a live account the auction would fill and the completion would find nothing to do.
- **The wash rule** (`desk/rules.ml`). One strategy's BIL sell met another's BIL buy resting for the same auction, and
  the venue's "403: potential wash trade detected" stopped the rest of the selling strategy's rebalance. An order
  against an order of the desk's own resting on the other side of the name is now refused before the wire, for
  timing: the judgement stays pending and goes unchanged once the resting order has filled or expired -- a session
  later, at the next auction, when both were for the same one.
- **Opening waves** (`desk/oms.ml`). The six-order cap, which bounds the gate's 2^n fill sets, applied to a whole
  opening rebalance, and the three eleven-name sector cells were refused every evening. An opening rebalance of more
  than six orders now goes in waves for the same auction, sent back to back with nothing waited on, each later wave
  gated with the earlier ones resting.
- **Per-name staleness** (`lib/graph.ml`, the book). On IEX a thin ETF prints minutes apart -- DBC went 34 minutes
  without a trade that morning, BIL 20 -- and the engine's one 90 s threshold called fourteen names stale most of
  the day, which refused every intraday order in them. A position may now carry `(stale_after_s N)`; the example
  book sets 1800, 600 and 300 s in tiers over the longest silence each name showed (`tools/iex_gaps.py`), and
  `/api/health` prints each name's threshold beside its state.

**What the first weeks taught (2026-11-01).** Two things held the desk's risk figures back, and neither shows on a page. `SIZE` printed nothing on IEX on six of the ten sessions to 2026-10-30 (10-20, 10-23 and 10-27 through 10-30). A session with no print has no daily bar at the close; Alpaca files one hours later with no trades and the previous close. The close's all-or-nothing roll therefore waited its 55 minutes and rolled no window for any of the 48 names, and the session's return was gone, because a recorded date is never rolled again; the two closes whose log survived both read `windows NOT rolled`. A missing bar is now checked against the name's latest print (`Venue.Read.last_prints`): older than the session, and the name rolls at zero with the rest, at once; printed today or unknown, and it is a late bar and the close waits. If every bar is late, every name printed today and nothing is zeroed. Separately, a 406 stopped the process, and on 2026-10-31 it restarted eleven times in 158 s until Alpaca let go of what was most likely our own dropped connection. A restart between the close and the record loses the day, so a 406 is now `Failure.Refused`: the session closes its own side, and the feed backs off and reconnects. A halt by hand is now on the record too (`Journal.record_halt`): it lived only in memory, so any restart lifted it, against the rule that only a deliberate reset does. A limit's trip is still not held across a restart; it comes back only if the limit is still breached. **INC-01's stop rules did not run.** All 23 `(stop ((drawdown 0.15) (sessions 250)))` were in the live book and parsed, and nothing evaluated them. Now the close reads each strategy's record from its own fills, marked to each close (`Record.sessions_of`), and `desk/stop.ml` stops one past a rule: recorded in `strategy_state` with the rule, said once as an `incubation_stopped` alert, refused any further sizing, and flattened by the adjust pass at scale 0, intraday, each pass until it holds nothing. Only a `(reinstated DATE)` later than the stop brings it back, at the next start, and its record then begins at that date. A session's capital is the most the strategy had allocated in force since the previous close, so a re-size inside the session never inflates its loss. The flatten is capped at three attempts a session, as the completion is. Owner's to decide: a reinstated intraday strategy is re-sized at once from its last accepted document, which predates the stop.

Beside these, the research service's documents arrive at 20:18 ET in summer (it holds for Alpaca's 15-minute SIP
embargo), 86 minutes after the last overlay, so every evening sizing of EXP-A01 read the fallback (0.5) and the
first fresh overlay of the morning bought back what the evening had sold -- 15 SPY out at the open and back three
minutes later on 2026-10-27. An overlay now runs at 20:10.

Two things the fixes do not change, and the owner should know: the roster's 23 cells at 0.025 of equity are a gross
of 57.5 % of $1M, above the book's `book-cap` of $500,000, so once the completions fill the gate will hold the last
cells back (its job); and on the paper venue a market-on-open order is still mostly a lottery, so the realised
record is of limit fills minutes after the open, not of auction prints -- which is what INC-01's execution note
already says.

**State on 2026-10-21.** The live book runs the full roster: `(trading enabled)`, 23 `(sizing incubation)` cells in its
`signals` block, `incubation_cap 0.60`. The desk reads `enabled`, kill switch `clear`, overlay 1.0 (governor 1.0).
Every session from 2026-09-14 to 2026-10-20 closed flat; the **first fills came on 2026-10-21**: 10 fills, five
positions (SPY, IWM, EWJ and LQD long, EEM short), about 5 % of the $1M paper equity gross, venue and graph
quantities equal, nothing unmanaged. Two departures from the plan, both the owner's to settle: the cap went to 0.60
without the three canary sessions at 0.10, and the book's `alerts` block had `(enabled false)` and
`(kill_switch_enabled false)` (the example book has shipped with alerts on, to the log, since Task 1.11), where the canary step called for alerts on and the switch armed on
`(book-cap var-cap dd-cap)`. The engine's `/api/health` read `healthy: false` because six thin ETFs (BIL, DBA,
IEI, SHY, SIZE, VGK) had gone minutes without an IEX print, not because a feed failed -- fourteen of them by
2026-10-27, which is what the per-name thresholds above answer.

**Stop rules** run at the close (`desk/stop.ml`). **Intraday strategies** are not built.

**Limits.** Incubation records are not evidence of edge. Per-strategy orders are not netted: two strategies on
opposite sides of one name trade a session apart (the wash rule), never against each other. The overlay is
expected to read 1.0 on most days (the roster's forecast volatility sits below the 10 % target on the fixture data);
the first canary overlays confirm.

## OhCamel Quant: limits

- **Survivorship.** Universes are current constituents (dated S&P 500 and Nasdaq-100 lists, the site's ETFs).
  Delisted names are absent, and every product that uses them says so. EXP-Q01 uses the ETF universe for that
  reason (charter; owner option A).
- **Data.** Alpaca IEX is one venue, not the consolidated tape. Cboe options are delayed 15 minutes, and the
  snapshot history only grows (it cannot be re-fetched). Stooq bars are unadjusted and labelled so.
- **One box.** Two shared vCPUs: steal is measured by hostd, not prevented. Memory binds first, so heavy jobs
  run one at a time outside the session. Capacity was last surveyed 2026-09-24 (owner step O17 re-measures it).
- **Backups.** Nightly backups (journal, recorder, `jobs.sqlite`) refuse to run until `/var/backups/ohcamel`
  exists, so no backup has run on the droplet as of 2026-10-08. The warehouse and the artifacts have no backup
  at all: the warehouse is rebuilt from vendors (option snapshots excepted), and products re-run.
- **Fresh warehouse ordering.** `ingest.bars_daily` fails on an empty universe table, and the universes ingest
  is weekly, so a new warehouse runs `warehouse-universes` first (runbook, *Enqueueing a backfill*).
- **Kernel benchmarks.** The table on `/compute` was measured on a developer laptop, not the droplet's CPU
  class. There, `stationary_bootstrap_means` and `garch_fit` are slower in Rust on one thread.
- **Not yet shown.** The five-session soak (Ship acceptance 3), the G-RT latency gate under the batch, and the
  backup restore drill are Lane H's remaining steps.
- **Advisory, always.** No product output reaches the desk. P5 and P6 are approved pre-registrations, and their
  holdouts are evaluated once.

## Cut

From the Ship spec (`superpowers/specs/2026-10-05-the-ship-design.md` §2); each is listed on `/ledger`:

- Finish-plan Stages 2A–6 (Tasks 21–77): the engine's long window, GARCH and Cornish–Fisher estimators, the
  factor and liquidity limits, option marks, self-validation on the live record, R8. The engine as deployed stays.
- Compute plan Lane E: the engine-side scenario grid (P8) and C stubs for the numeric core.
- The Flight Deck's kiosk mode (F4), saved per-route layouts, and table density modes.

## What the owner holds

- **Backups and the watch run from cron, not the timers (2026-11-03).** The `ohcamel` user's crontab runs
  `deploy/backup.sh` at 06:30 UTC and `deploy/watch.sh` every 5 minutes, logging to `~/backup.log` and `~/watch.log`:
  the timers' schedule, as the same user, needing no sudo, which the owner does not have for `ohcamel`. The first run by
  hand wrote and verified every copy. Cron does not catch up a run missed across a reboot, as `Persistent=true` would.
  Moving to the timers (O12) needs root once: reset the password from DigitalOcean's console, then install the units and
  remove the two cron lines.
- **The desk's safety settings:** alerts and the kill switch are off in the live book, and the cap sits at 0.60
  without the canary sessions (see *Autonomous trading*).
- **EXP-Q01:** the I-Q01-7 dollar-volume sign was recorded as −1, the default, on 2026-10-07, when the owner
  skipped the question. It is the owner's to confirm before the freeze, because changing it later is a new
  experiment.
- **Droplet size** (O-1): resize if hostd shows steal above 10 % for sustained periods, or the nightly batch
  misses 09:00 New York.
- **Engine bridge** (O-7): `OHCAMEL_QUANT_ENGINE_URL` turns on the public `/engine` page's live vitals, which carry
  no book data. Whether the public site shows the paper book's positions is a second switch,
  `OHCAMEL_QUANT_ENGINE_BOOK_PUBLIC`, and it stays off.
- **The live book.** `book.sexp` is never edited by the agent. The owner has merged the `signals` block and set
  `(trading enabled)`; any `(sizing live)` and the `alerts` block remain the owner's (see *The engine*, below).
- Accounts and money: the basic-auth password, the Alpaca, FRED and GitHub accounts, DNS, and every spending
  decision.
- **After the Day 4 deploy (completion stage 3), run `migrate` off-hours** on the live host -- warehouse migrations
  003 and 004, then the `universe_membership` and `fred_vintages` fills -- as the compute runbook's *After a deploy
  that brings a warehouse migration* says ([runbooks/compute.md](runbooks/compute.md)). 006 (completion task 3.8)
  is instant; rerun `ingest.universes` after it so the membership carries the rename map.
- **Delisted names (R5, completion task 3.8): a spending decision, not taken.** EODHD All-World, about $20 a month,
  is built behind `OHCAMEL_DELISTED_SOURCE`, off. Backtests over dated index membership are refused until the owner
  subscribes, the acceptance test passes on the key and 95% of the S&P 500's exits since 2011 have prices to the exit
  (runbook, *Delisted names*). Hand-picked baskets of single names still run and are labelled as survivors chosen
  with hindsight. One test skips, BLOCKED, until a recorded delisted-ticker response is committed with the same key.

---

# The engine

## What it is

A reactive risk and limits engine, written in OCaml on Jane Street's
Incremental, a library for self-adjusting computation. Positions and market
data go in; exposure, VaR, expected shortfall, beta, drawdown, Greeks and limit
breaches come out, and keep coming out as the market moves. The thesis is that
risk is a dependency graph, not a polling loop: a tick recomputes exactly what
is downstream of it and nothing else, so the cost of an event is set by what
the event touches rather than by the size of the book. The engine also answers
the three questions a risk number invites — *where* the risk is (an Euler
decomposition: an additive split of total risk across positions that sums back
exactly), *whether the number is any good* (a coverage battery run over point-
in-time forecasts, including against real crisis windows), and *what would
break it* (a scenario suite that shocks a fork of the live graph).

It computes and reports, and a desk built around it places paper orders:
every one passes the rules and the book's limits first, and the kernel
itself still cannot place one -- a library boundary, invariant 6. Since
phase A3 the desk can also read signals a separate research layer
validates; as shipped, it reads them only as `advisory`, because no
strategy is `live`. EXP-A01, the one battery run so far, tested two
strategies and both fail their gates, so nothing has been promoted and no
strategy is `live` anywhere in this repository.

## Resources at rest

*Measured in September 2026, when the public host still ran the demo engine; the compute tier has changed the
picture since (hostd shows it live on `/compute`).* The engine sits at about 41 MB and six percent
of one core with the demo feed ticking one name every 400 ms; Caddy at 27 MB
and one percent. The droplet is at roughly three percent of capacity. The
4 GB was chosen for the twenty-minute OCaml *build*, not the runtime.

Everything about the deployment is under [`deploy/`](../deploy/) and is
specified in
[the server-side design](superpowers/specs/2026-08-31-server-side-deployment-design.md),
which also records the two bugs the first production deploy found and why the
local harness could not have caught either.


## What it computes

**Exposure and the book.** Per-instrument and per-sector exposure, gross and
net, equity (cash plus net), drawdown from peak, and per-instrument weights.
`Price`, `Qty` and `Notional` are abstract and mutually incompatible types, so
`price + qty` is a compile error.

**Risk measures.** Historical VaR and expected shortfall at 95% over a rolling
return window (nearest-rank convention, with the ε-rounding artefact in the
tail rank found and documented); parametric variance–covariance VaR from an
equal-weighted covariance *and*, as a sibling node rather than a replacement,
from an exponentially weighted covariance at λ = 0.94, the RiskMetrics daily
convention. The two parametric numbers disagreeing is the regime-change
diagnostic; historical and parametric disagreeing is the tail-fatness
diagnostic. Portfolio beta to a single macro factor series.

**Attribution.** An exact Euler decomposition of portfolio volatility into
marginal, component and standalone risk, per instrument and per sector, signs
preserved so a hedge shows negative component risk. A residual check guards
the one failure mode that yields confident, plausible, wrong numbers. Limits
can be written against a name's *share* of total risk.

**Validation.** Rolling-origin, point-in-time VaR forecasts scored against
realised returns with Kupiec's unconditional coverage test, Christoffersen's
Markov independence test, their conditional-coverage combination, a
Weibull duration-based independence test (added because the Markov test has a
blind spot for clustered exceptions at lags beyond one), and the Basel
traffic-light zones computed from the binomial rather than looked up. Runs
against deterministic synthetic series (`make backtest`) and against real
crisis windows from a committed cache (`make backtest-crisis`): the 2008
financial crisis (2007-07 → 2009-12), the COVID crash (2019-06 → 2020-12) and
the 2022 rate shock (2021-06 → 2022-12) — adjusted daily closes from Yahoo
Finance via `tools/fetch_crisis_data.py`, committed under `docs/crisis/` and
compiled into the binary, so the mode runs from any directory and inside the
image. Alpaca's own history begins in 2016, which is why the cache exists.

**Options.** Black-Scholes European pricing with delta, gamma, vega and theta,
tested against Hull's textbook values and put-call parity. Delta-equivalent
exposure folds into the ordinary exposure sum; gamma and vega are reported
separately because convexity cannot. Portfolio vega is given as a parallel
shift *and* bucketed by tenor, so a calendar spread stops reading as flat.
Theta forced a second clock: a valuation-date cell that moves only when a
caller advances it, kept separate from the staleness clock, with tests that
neither can do the other's job. **Options risk is off in live mode**, stated
rather than silent, because there is no options-chain source and an invented
vol surface would produce Greeks indistinguishable from real ones.

**Scenarios.** `make stress` shocks a *fork* of the live graph and reads the
result through the same nodes — zero duplicated arithmetic. Five scenario
kinds: everything by a proportion, one instrument, one sector, the macro
factor (through each name's beta), and volatility (a multiplier on the return
window). The suite reports which limits cross their line under each. An
isolation test asserts the live snapshot is unchanged, field for field,
after the whole suite runs.

**Limits and alerting.** Five limit kinds — gross notional, VaR, component
VaR, a Greek limit, and max drawdown — at instrument, sector or portfolio
scope, with validity reasoned per kind: a standalone-VaR limit on a single
name is rejected because VaR is not additive; component VaR is valid
everywhere because it is additive by construction. A breach is computed as
data (a bool and a magnitude), never as an effect. Alerting is an observer
outside the graph: edge-triggered, with hysteresis on the way back down, off
by default, and a kill switch the desk obeys: a trip refuses new orders and
cancels open ones.

**Staleness.** Each symbol carries the time of its last tick. A name that has
not printed within the threshold is stale, and the dashboard desaturates it
and everything computed downstream of it — scoped by dependency, not by page —
because a limit reading "not breached" off an old mark is not information.

**A trail, not a database.** A bounded in-memory ring of the last 500 changes
drives four sparklines and `/api/history`. It writes nothing to disk and is
empty after a restart, deliberately; making it durable would be *adding
persistence to the project* and must be argued as such.

**Implemented and deliberately not wired in.** GARCH(1,1), fitted by maximum
likelihood and tested. `make garch` prints why it stays out: on a 60-observation
window the persistence parameter cannot be estimated, and an estimator that
cannot be estimated should not be producing a VaR.

**Signals and research (phase A3).** A contract (`desk/contract.ml`, ported
from Alpha and documented at [`interface/README.md`](../interface/README.md))
judges each signal file against rules R1 through R7, using the desk's own
session clock and never wall-clock time; R8, a repeat data-hash check, is not
enforced (ruling 3) -- the sentence "R8 (data hash) is not enforced; see the
design §3.12" is what `/api/research` and the Research page say. The intake
starts cleanly on a freshly created, empty `OHCAMEL_SIGNALS_DIR`: reading an
empty directory succeeds, and `desk/intake.ml`'s own check of that variable
refuses only a value set to the empty string or a path that is not a
readable directory -- so the live engine can start before
`ohcamel-research`'s first evening run has written anything. Every
registered strategy carries `(sizing advisory)` or `(sizing live)` in
`book.sexp`, default `advisory`, and a `capital_fraction`; a signal is sized
only when it passes every rule and its strategy is `live`, and no task has
ever set one so. `research/` runs the validation battery
([`ohcamel_research`](../research/)) and `research/src/ohcamel_research/service.py`
(Docker Compose's `ohcamel-research`, `live` profile only) emits one weight a
strategy a trading day -- 0.9 when the rule is on, the fraction the evidence
held invested (fdq's `cash_buffer_pct` 0.10), and 0 when it is off -- from
19:15 America/New_York, once that day's bar can be fetched: fdq sends its end
date as 23:59:59 UTC and SIP's last 15 minutes are restricted, so the bar
qualifies at 00:16 UTC, which is 20:16 New York in summer and 19:16 in winter.
It works from a manifest's own `selected_params`, refusing to write anything unless the fetched bars carry
an Alpaca provenance sidecar and accepting only `ma_crossover`. EXP-A01, the
first and only battery run, tested two strategies against ten years of
Alpaca bars and both **fail**; the verdict, quoted rather than paraphrased,
and its gates are in [`README.md`](../README.md#signals-and-research) and in
[`research/experiments/EXP-A01/report.md`](../research/experiments/EXP-A01/report.md).

## How to drive it

One binary, `ohcamel`, with a mode as its first argument. Every `make` target
below re-enters the project-local opam switch, so they work from a clean shell.

| Mode | `make` | Needs | What it does |
|---|---|---|---|
| `synthetic` (default) | `run` | nothing | The fastest way to see the numbers without a browser. Sixty events over a generated book; prints the whole book after each, a breach and recovery, the decomposition, and the recomputation-count table. Never starts Async |
| `stress` | `stress` | nothing | The scenario suite against the synthetic book |
| `backtest` | `backtest` | nothing | The coverage battery over three deterministic series, three estimators each |
| `backtest-crisis` | `backtest-crisis` | nothing (committed cache) | The same battery over the GFC, COVID and the 2022 rate shock -- three windows |
| `options` | `options` | nothing | The options book, Greeks, tenor buckets, and the two-clocks walk |
| `garch` | `garch` | nothing | The measurement behind not wiring GARCH in |
| `demo [port]` | `demo` | nothing | The dashboard on a synthetic feed. The public URL ran it until 2026-09-24; now harness only (`demo` profile) |
| `live [book]` | `run-live` | Alpaca + FRED keys | Real market data, terminal output |
| `serve [port] [book]` | `serve` | Alpaca + FRED keys | Real market data, dashboard; the port first, then the book (default `book.sexp`). What the live host runs, as `serve 8081` |
| `check-book [book]` | -- | nothing | Parses the book and runs every validation the engine would -- universe and cap, limits, alerts, desk, signals -- and exits 1 listing every problem. `deploy.sh` runs it in the new image before any pull |
| `journal-backup SRC DIR [--name NAME]` | -- | nothing | Copies the journal with SQLite's online backup API, verifies the copy, then prunes `DIR`. What the nightly and pre-deploy backups run |
| `journal-verify FILE` | -- | nothing | Prints a journal's schema version, integrity, row counts and newest rows. What the restore drill runs |

Also: `make test`, `make bench` (local only, a minute or two), `make coverage`,
`make fmt`, `make deps`, `make doctor` (diagnoses the macOS build of Owl, the
OCaml numerics library underneath the covariance math), and the
`deploy-*` targets that build the image and run the proxy harness on
`localhost:8000`.

Live modes read `ALPACA_API_KEY`, `ALPACA_SECRET_KEY` and `FRED_API_KEY` from
the environment and refuse to start without them. Positions come from
`book.sexp`, which is gitignored; copy `book.example.sexp`. When the Alpaca key
they run with is a paper key, one beginning `PK` (`ALPACA_TRADING_API_KEY` if
that pair is set, else `ALPACA_API_KEY`), the account's quantities and cash
replace the file's every minute. Their journal is written to `OHCAMEL_JOURNAL`,
by default `desk.db` in the working directory, which is also gitignored. A free
Alpaca account allows one concurrent market-data stream.

## The interface

The site is six pages, one binary, one shared shell and client:

- **Desk** (`/`) — the account and its ticket, Figure 1 (with the orders,
  fills and signals bands the desk writes), positions and their share of
  risk, the book's aggregates, the blotter and fills, and the equity trail.
- **Risk** (`/risk`) — the limits ledger, the macro factor and the book's
  beta to it, the option Greeks, and the scenario suite behind a button.
- **Execution** (`/execution`) — the open orders, the cost analysis overall
  and by symbol, the session record and the VaR forecasts.
- **Research** (`/research`) — added in phase A3: each registered strategy's
  backtest verdict, read from the committed EXP-A01 manifests, first; then
  its latest signal and how the desk judged it; then the manifest's own
  gates; how many files the intake is holding; and the R8 sentence. On the
  public demo no strategy is registered, and the page says so, showing the
  evidence all the same.
- **Argument** (`/argument`) — the README's case, moved intact.
- **Ops** (`/ops`) — which build is running, its uptime, and what the
  process has recomputed, with its own masthead and its own stream; W2 gave
  it the site's navigation and its own title, and left its readings as they
  were.

Unauthenticated at the engine, gated at the proxy for the live host. Five
routes change the desk -- `/api/desk/orders`, `/api/desk/cancel`,
`/api/desk/kill`, `/api/desk/kill/reset`, `/api/desk/flatten` -- on the live host only, and only
for a request carrying `X-OhCamel-Desk: 1` and either `Sec-Fetch-Site:
same-origin` or an `Origin` equal to its `Host`; on the public demo each
answers 405.

| Route | |
|---|---|
| `/` | The Desk: the account and its ticket, Figure 1 (the graph from Incremental's node table, lit per frame, drawn rank by rank with cutoffs, heat and cost classes, with the orders and fills bands the desk writes), positions and their share of risk, the book's aggregates, the blotter and fills, and the equity trail. One embedded HTML string, inline SVG, no external assets |
| `/argument` | The README's argument, moved intact: the same headings, the same tables, computed by this process and checked against the README |
| `/risk` | The limits ledger, the macro factor and the book's beta to it, the option Greeks, and the scenario suite behind a button |
| `/execution` | The open orders, the cost analysis overall and by symbol, the session record and the VaR forecasts |
| `/research` | Each registered strategy's backtest verdict first, read from the committed EXP-A01 manifests, then its latest signal and how the desk judged it, then the manifest's own gates. On the demo no strategy is registered, and the page says so, showing the evidence all the same |
| `/api/snapshot` | The whole book as JSON, including `nodes_recomputed` — the counter that proves the graph is alive |
| `/api/health` | Feed liveness per symbol; `healthy: false` when anything is stale |
| `/api/stream` | Server-sent events, emitted only on an actual graph change (parked on an `Ivar`, not a timer), coalesced over 80 ms |
| `/api/history` | The in-memory trail |
| `/api/stress` | The scenario suite, run on forks of the live book: structured shocks, before and after, breaches with their text, the counter's cost |
| `/api/graph` | The topology: named nodes, edges, ranks, the readers outside the graph. Memoised at startup |
| `/api/heat` | How often each named node has run since the process started; the drawing's heat |
| `/api/reports` | The CLI's reports computed by this process before it listened: scaling probe, synthetic and crisis batteries, options walk. One cached string, about 86 KB |
| `/api/reports/garch` | The 180-fit GARCH study, run on a second domain after listen: `computing` with a count, then `done` with its rows (about 5 s on an M-series laptop) |
| `/ops` | The operator's view: what the process is, how long it has been up, what it has recomputed |
| `/api/ops` | The same as JSON, including the recompute log's distinct and total counts and its hottest nodes |
| `/api/desk` | The desk, served as an extension route: `enabled` with its venue or `disabled` with the reason, the account as last read with `last_sync` and `last_error`, each universe name's venue and graph quantity, the names the account holds outside the universe, the gap between the graph's equity and the venue's, and the journal's newest 30 sessions and latest forecasts, read with bounded queries |
| `GET /api/desk/tca` | Costs per fill, overall and by symbol (both hosts) |
| `GET /api/desk/sessions` | The newest 250 recorded session closes (both hosts) |
| `POST /api/desk/preview` | The rules' and the limits' answer to a ticket; creates nothing (both hosts) |
| `POST /api/desk/orders` | A ticket through the rules, the limits, the journal and the venue (live host only) |
| `POST /api/desk/cancel` | Cancel one open order (live host only) |
| `POST /api/desk/kill` | Halt the desk, answer, then cancel every open order (live host only) |
| `POST /api/desk/kill/reset` | Lift the halt; the body must say `{"confirm":"reset"}` (live host only) |
| `POST /api/desk/flatten` | The owner's flatten: `{"strategies": [...]}` or `"all"`, each strategy's own position to zero through a halt, which stays (live host only; `docs/runbooks/desk.md`) |
| `GET /api/research` | The registered signal strategies with their sizing and capital fraction, each one's latest judgement (verdict, rule, detail, `as_of`, weights, validation block), how many files the intake is holding, and the sentence "R8 (data hash) is not enforced; see the design §3.12". The demo registers no strategy and says so |
| `GET /api/research/evidence` | EXP-A01's two manifests, embedded at build time and served byte for byte, on both hosts |

Each page is assembled at build time from `web/` by its own rule in `lib/dune`; none of the six generated `*_html.ml` modules (`dashboard_html`, `ops_html`, `argument_html`, `risk_html`, `execution_html`, `research_html`) is a committed source file. The 47-line design essay that headed the Desk page is archived verbatim, as an HTML comment, at the head of `web/index.html`, with the successor paragraphs beneath it.

## What is verified

- **<!-- count:ocaml-tests -->1048<!-- /count --> hermetic tests**, plus <!-- count:scheduler-tests -->114<!-- /count --> scheduler cases in `test/desk_async` —
  no network, no credentials, nothing waiting on a clock: the scheduler's
  cases move a clock of their own. Expected values are derived by hand with
  the derivation beside the assertion. Seven are worth knowing by name: Euler
  residual, hedge (no stray `abs`), lookahead, stress-fork isolation,
  regime-break, delta-hedged, and two-clocks.
- **Property tests** (qcheck) generalise the identities over random inputs:
  Euler additivity, component VaR summing to portfolio VaR, a hedge reducing
  variance, VaR monotone in confidence, fork isolation, backtest lookahead.
- **Coverage 79.5%** (8,661 / 10,897 instrumented points in `lib/` and
  `desk/`, measured 2026-10-08), with a 60% floor in CI that exists to make
  deleting tests noticeable, not as a target. The number is bimodal by
  design, and the two modes are what the per-file table in the
  [README](engine.md) actually shows: 26 files run 81% to 95%, and 17 run
  below 80%. Of those 17, the six that perform network IO themselves run 36%
  to 65%, because exercising them means mocking a broker, which raises the
  number and establishes nothing. The rest of the low mode is derived
  `sexp_of`/`compare`/`equal` boilerplate on record and variant types —
  `desk/venue.ml`, at 13%, is almost entirely that.
- **CI** on every push, `ubuntu-latest` and `macos-latest`. The macOS leg
  exports the Owl workarounds the Makefile documents, so a green run is
  evidence they still work. Both legs run all six credential-free modes end to
  end. Benchmarks run only on manual dispatch, because shared-runner timings
  are noise.
  Since the extraction phase both legs also run the README-value pins — the
  nine synthetic and nine crisis validation rows, the delta-hedge walk and the
  GARCH truth — so the tables are reproduced on amd64/linux, the droplet's
  platform, as well as on the arm64 macOS the README quotes, to the four
  decimals it prints (run 34488696654, 2026-09-10).
- **Recomputation counts are asserted**, not claimed: `test_graph.ml` pins
  how many nodes a tick reaches.
- **`make research-test`** runs the research layer's own suite separately:
  <!-- count:research-tests -->457<!-- /count --> Python tests, hermetic and offline, checked with `ruff`. Reported
  here rather than folded into `lib/verified.ml`, which counts the OCaml
  suites only.
- **Production smoke suite** after every deploy: the dashboard renders,
  `nodes_recomputed` *advances* across two reads two seconds apart, the SSE
  stream delivers distinct frames *spread over* a twenty-second window, HTTP
  redirects, the certificate validates, the engine ports are unreachable from
  outside, and the live host returns 401 without credentials. A failure is a
  failed deploy, not a warning.

## The spec's acceptance: "an advisory signal shown with its rule"

The desk design's acceptance line holds in three separate places, not one:

- **Hermetically:** two tests, each proving a different half. `test_embedded_assets.ml`
  proves the page carries the code to say it: it checks that the compiled
  Research page's own `research.js` contains the literal strings that name
  an advisory judgement's rule or its sizing (`"advisory at " + rule`,
  `"advisory: its strategy's sizing is advisory"`), never that the string
  appears on screen. `test_intake.ml`'s test of `/api/research`'s shape
  proves the data that code would read: an advisory judgement's verdict,
  rule, detail, weights and validation block, as the JSON the route serves.
  Neither test renders a page in a browser. Both checked on every `make test`.
- **On the demo:** the demo registers no strategy -- its synthetic book
  holds neither SPY nor TLT -- so `/research` cannot show "both strategies
  advisory" literally. What it shows instead: the EXP-A01 evidence (both
  verdicts **fail**), and the sentence "no strategy is registered on the
  demo". That is what the plan's acceptance line reads as here, and it is
  what ships.
- **On the live host:** after the owner deploys with SPY and TLT in
  `book.sexp` and the `live` profile running `ohcamel-research`, that
  service's first post-close run (from 19:15 America/New_York, once the day's
  bar can be fetched) writes a real
  signal, and the desk shows it as `advisory` with its reason. No task in
  this repository can demonstrate this one -- it needs a deploy and a real
  close -- so it is the owner's to see, on `/research`, after both happen.

## Numbers worth knowing

From `make run`, the architectural claim:

| instruments | nodes in graph | nodes per tick | if polled |
|---|---|---|---|
| 10 | 63 | 25.6 | 63 |
| 100 | 342 | 25.2 | 342 |
| 400 | 1272 | 26.0 | 1272 |

(The node counts were 58 / 337 / 1267 until the five option singletons —
`gamma_map`, `vega_map`, `portfolio_gamma`, `portfolio_vega`,
`vega_by_bucket` — were added to every graph, whether or not it holds
options. The per-tick column did not move, which is the point of the table.)

From `make bench` on an M2 Pro, the honest version of it — node count per tick
is flat, wall-clock is not, because the ~25 nodes reached include O(n) and
O(n²) ones; what incrementality removes is the O(n²·w) covariance rebuild:

| book | incremental | polled | ratio |
|---|---|---|---|
| 10 | 19.5 µs | 51.7 µs | 2.7× |
| 100 | 89 µs | 3.4 ms | 38× |
| 400 | 493 µs | 53.4 ms | 108× |

From the production smoke run that verified the deployment: 234 nodes
recomputed across a two-second gap, 52 distinct SSE frames over twenty seconds.

Size, counted on 2026-09-20 (`find DIR -name '*.ml' -o -name '*.mli' | xargs cat
| wc -l`): about 13,000 lines of OCaml in `lib/`, 9,650 in `desk/` (five
`.mli` files included), 1,940 in `bin/` and 26,200 in `test/`.

## The invariants

The binding list is §2 of the desk design,
[`superpowers/specs/2026-09-12-the-desk-design.md`](superpowers/specs/2026-09-12-the-desk-design.md):
the eight from [`handoff.md` §2](handoff.md) stay in force with 6 rewritten,
and five are added. A change that ships faster by breaking one is a
regression even if the tests pass. The rewritten one and the five new ones, a
line each (10 to 12 bind the order path, `desk/oms.ml`):

- **6. The risk kernel cannot place an order.** `lib/` holds no trading client, no order state, no journal and no persistence; execution lives in `desk/`, which depends on `lib/`, dune rejects the reverse edge as a cycle, and CI greps `lib/` for the trading host and the orders path.
- **9. Paper only, by construction.** The trading host is the constant `paper-api.alpaca.markets`, a trading key that does not begin `PK` is refused before any request is made, and nothing can point the desk at a live-money endpoint.
- **10. Journal before wire.** An order is in the journal as `Pending_submit` before the request that submits it is sent, and a submission whose outcome is unknown becomes `Submit_unknown`, resolved by asking the venue for its client order id, never by sending it again.
- **11. Fills are facts.** A fill is recorded even when it arrives in a state that makes the transition illegal, with the anomaly beside it, and a position is set from the venue's reported position, not incremented.
- **12. Every trade passes the engine first.** Every order is checked by the rules and then against the limits on a fork of the live graph before it exists at a venue, and one that creates a breach or worsens one is rejected naming the limits.
- **13. Persistence is the journal, and only the journal.** One SQLite file; the engine's root filesystem stays read-only, the in-memory trail stays in memory, and nothing else writes to disk. A backup is a copy of the journal, written to the host, and the engine neither writes nor reads it.

## What it is not, and known limits

- Paper orders only, to Alpaca's paper account; the demo's venue is simulated in this process. Whole shares, market and limit orders, day orders, regular hours -- and, for a strategy the owner has set `(sizing live)` or `(sizing incubation)` in `book.sexp`, one rebalance per accepted signal of DAY LIMIT orders (Task 1.7: no market-on-open order is built any more; 55 of the first 59 expired at the auction), sized at the current mark, each priced off the venue's quote fetched as it is sent -- a buy `intraday_slip_bps` (10) above the ask rounded up to the cent, a sell as far below the bid rounded down -- sent from 09:35 New York until the session's close (a day limit still resting there expires at the venue), and passed through the same rules, gate and journal as a ticket. A quote fetched more than `quote_max_age_s` (5 s) before its order goes, crossed, one-sided or stamped ahead of its fetch refuses the order, rule `quote`, for timing: the next pass fetches another. The quote's own stamp is when it last changed, so it is held to 60 s before its fetch only for an order that grows a position; a stop's flatten, a governor's cut or any order that only shrinks the strategy's own position takes a quote whatever its stamp, the price collar standing guard. A name the plan needs a price for with no current mark (stale, or not printed since a restart) makes a growing re-size or a new document wait, pending, until it prints; a name whose weight times scale is 0 needs no price, so a stop's flatten waits for no mark; a governor's cut or decay sizes a stale name off its last mark and sends only the legs that shrink; and a desk order that only shrinks the strategy's own position, on a stale or missing mark, is collared and capped against the fetched quote's midpoint (a quote whose stamp is more than 60 s before its fetch prices the order but is not journaled as its arrival). The order cap reads quantity times the larger of the limit and the mark. A signal's own rebalance drops no leg under `min_leg_notional`; the adjust pass's re-sizes do. Completions, re-sizes, governor's cuts and a stop's flatten go the same way and wait for 09:35 too, and run beside the sizing of new documents, never behind it; a person's ticket goes as it is priced, from the open. The per-session completion cap (three) is counted in the journal, so a restart does not reset it. Nothing is sized unless the signal, its close and the newest recorded session are the same day and no weekday has closed since unrecorded; a rebalance is gated whole and as if only its orders that grow a position fill, its orders that shrink one go first (for a long-only strategy, its sells and then its buys), and it stops at the first order the venue does not acknowledge.
- **A departure from one cost configuration, on the demo only.** The book's `spread_bps` for SPY and TLT is fdq friction v1's spread halved (1.0 and 1.5 bps, per fill; `test/test_example_book.ml` holds the two files to it), so the live desk's cost model is the backtest's. The demo's simulated venue does not follow it: it fills every name a flat 5 bps half-spread from the mark. The demo is never evidence, and its costs page says it fills by construction.
- 09:35 needs the America/New_York zone from the tz database (the image installs `tzdata`); where it cannot be loaded, every order of the desk's own is refused with that reason (a ticket still goes). Old market-on-open rows in the journal still load, display and reconcile.
- Persistence is one journal (`desk/journal.ml`, SQLite): every order, its events and its fills, and each session's close, marks and VaR forecasts. `run-live` and `serve` keep it in a file (`/data/desk.db` on the live host) and restore the drawdown trail from it at the first successful sync after startup; the demo's is in memory and starts empty each run. Nothing else — the graph, the rest of the book — survives a restart.
- One broker (Alpaca, IEX feed on the free tier), one macro source (FRED, `DGS10` by default), one macro factor.
- Not a strategy platform, on purpose: `make backtest` validates the *risk model*, never a trading idea, and nothing here is optimised. `research/` does validate trading ideas now (phase A3), against the charter's gates, but validating and trading stay apart -- every strategy ships `(sizing advisory)` by default and no task has ever set one `live`. EXP-A01, the one battery run so far, tested two strategies (`exp_a01_spy`, `exp_a01_tlt`) and both **fail**: see the quoted verdict in [`README.md`](../README.md#signals-and-research) and [`research/experiments/EXP-A01/report.md`](../research/experiments/EXP-A01/report.md).
- A departure from the charter, disclosed in the report: `docs/CHARTER.md`'s Data section says the bars come from "Alpaca (IEX, daily)"; EXP-A01's actual ten-year history is consolidated (SIP) volume, unadjusted, so returns exclude distributions -- a bias against a rule passing, not for it. `docs/CHARTER.md` is a verbatim port and does not carry the correction, so it is stated here and in the README instead.
- Nothing is optimised: the engine reports concentration and never suggests weights.
- Options: European only, one flat rate, one vol per contract, no dividends, no implied-vol solve, vega not bucketed by strike, and off in live mode.
- Volatility: equal-weighted or EWMA; GARCH is present but not wired in, for a measured reason.
- Validation windows: three US equity episodes, scored at TODAY's six names held at constant weights — what this book would have done, not what the book of the day did.
- Positions are a static file unless `run-live` or `serve` runs with an Alpaca paper key, when the desk reads that account every minute for quantities and cash; the book file still declares the universe, the limits and the alerts, and names the account holds outside it show as unmanaged.
- Single droplet, no replica, by design: a second copy of an in-memory graph is a second, differently aged truth.
- Operations, as they stand (see *Operating it*): the only off-box copy of the journal is the owner's laptop pull, which runs while the laptop is awake; the live host's basic auth has no rate limit, an open owner decision; capacity is the 2026-09-24 survey's, not yet re-measured (O17); and the disaster-recovery target of 2 hours has never been rehearsed.

## How it got here

| When | What |
|---|---|
| Phases 0–4 | Scaffold; the Incremental graph and risk metrics with architecture tests; config, feed-health and factor-exposure nodes; real market data verified live; the dashboard; alerting and the kill switch |
| Phase 5 | Attribution, validation, stress — the three questions a risk number invites |
| Roadmap A–H, through 2026-08-25 | EWMA as a sibling estimator; property tests; crisis backtests (re-specced when 2008 proved unreachable); CI on macOS plus coverage; options and Greeks (which forced the second clock); latency and allocation benchmarks; the bounded trail and sparklines; `quant_notes.md` |
| After the roadmap | The Weibull duration test; GARCH(1,1) implemented and measured out; vega by tenor bucket |
| 2026-08-31 | The server-side spec; the engine containerised behind the proxy it ships behind, verified against a local harness |
| 2026-09-01 → 02 | Droplet provisioned, DNS, first production deploy. Two bugs found and fixed: a fresh clone has no `book.sexp` (gitignored), and `deploy.sh` sourced its env file into bash, which turned the `$$` in the bcrypt hash into process IDs. Smoke suite green. README gained *Watching it* |
| 2026-09-12 | The desk design approved: paper trading around the risk kernel, in phases, with its spec and first backend phase on the `desk/a1-record` branch until they merge. Phase W1 deployed: Figure 1 draws a frame's work rank by rank, a dotted rule where a cutoff held, edge weight from lifetime run counts and rule weight from each node's cost class, with a legend and a poster mode. Phase A1 landed on that branch: the desk library (`ohcamel_desk`, which the kernel cannot depend on); a SQLite journal of each session's close, its marks and a VaR forecast per estimator, recorded by `run-live` or `serve` when they run with a paper key, and in memory by the demo; and, in those paper-key runs, the book's quantities and cash synced from the Alpaca paper account every minute and the return windows rolling at each session's close |
| 2026-09-13 | Phase A1 merged to main and deployed to both hosts from `cf79764`, after its whole-branch review and one fix wave: a record whose write fails is retried until the next session's close is due, a close and the equity trail wait for a current account book so a file book is never journaled, and every request to the paper host is bounded by a timeout. The live engine opened its journal on the `desk_data` volume, read its Alpaca paper account, and its first sync succeeded. Coverage was measured again at 82.0% of the kernel's instrumented points; the desk library is not instrumented yet |
| 2026-09-17 | Phase A2 merged to main and deployed to both hosts from `e0f5a71`, after twenty reviewed tasks, a whole-branch review and one fix wave: the rules and the pre-trade gate on a fork of the live graph; the order manager (the journal before the wire, a timed-out submission resolved by lookup, reconciliation on restart, and no order while the book is not the account's); Alpaca paper's trading half behind a ten-second bound on every request; the kill switch wired to the desk, which refuses new orders and cancels open ones, including one that was already resting when a partial fill arrived; previews for anyone and orders only from the live host's own page; costs per fill; the ticket and the blotter. The fix wave also indexed the journal, because `/api/desk` had been scanning whole tables on the scheduler thread. Acceptance on the live host -- one paper order filled -- waits for the owner: the `desk` block in `book.sexp`, the basic-auth password, and market hours |
| 2026-09-18 | Phase W2 merged to main after nine reviewed tasks, a whole-branch review and one fix wave: the site became five pages under one navigation -- the Desk at `/`, Risk, Execution, the Argument and Ops -- with one shared head and stylesheet and one stream connection per page. The limits ledger moved to `/risk`, which added the macro factor, the option Greeks and the scenario suite behind a button; `/execution` added the open orders, the costs, the session record and the VaR forecasts from the journal; the README's argument moved to `/argument` intact. Figure 1 draws the desk's two bands, orders leaving the engine and fills arriving at `qty[S]`, routed through the figure's own gutters. The Research page was deferred to A3, because everything §4 of the design assigns it is A3's deliverable; the factor model and liquidity stay with A4. 454 tests and seven scheduler cases, coverage 76.6%. Not yet deployed: the live host still serves A2's `e0f5a71` until the owner redeploys |
| 2026-09-19 | Phase A3 merged to main after its reviewed tasks, a whole-branch review and one fix wave (18 tasks, 600 tests plus 30 scheduler cases and 388 research tests; coverage re-measured at 79.5%, 7,643 / 9,618, on 2026-09-19): `desk/contract.ml` enforces the signal contract ported from Alpha (R1 through R7; R8 not enforced, ruling 3), `desk/intake.ml` reads and judges signal files against the desk's own session clock, and a `live` strategy's validated signal becomes one gated market-on-open rebalance -- but no task in this project sets a strategy `live`, so every signal ships `(sizing advisory)`. `research/` ran EXP-A01, the first battery, against ten years of Alpaca bars and wrote two manifests; its own report states, verbatim: 'Both strategies fail. The pre-registration's kill criterion is "any charter gate failing is a fail", and each strategy fails at least one gate.' The site gained a sixth page, Research, reading `/api/research` and the committed manifests -- verdict, then latest signal, then gates -- and Figure 1 draws a signals band where an intake runs. Not yet deployed: the droplet still serves A2's `e0f5a71` until the owner redeploys with the `live` profile, and the research image's first build happens then |
| 2026-10-05 | The Ship approved: one finished, published product; the public site rebuilt in Paper Tape; the compute tier (Rust kernels, jobs, warehouse, P1–P7) on the droplet; the agent pushes and deploys. Finish-plan Stages 2A–6 and compute Lane E cut. Integration branch `ship/main` cut from `main` at `88ebc96` |
| 2026-10-06 | Phase 0 (ops close, resource governance, hostd, latency baselines) and Lane P (the Paper Tape design system) merged, pushed and deployed public from `279d407`. Lanes A (kernels), B (jobs) and C (warehouse) integrated as `49a5c69`, pushed and deployed public; the worker and hostd started and the ingests began. The owner approved EXP-Q01 (ETF universe, option A) and EXP-Q02 |
| 2026-10-08 | Lanes M (P1–P7), P2 (every page) and F (the Flight Deck) integrated as `557296a` and deployed public. Warehouse backfill through the queue: universes, then daily bars to 2026-10-07. Lane H hardening merged and deployed (`e02a4b2`, `a9d9cc3`). EXP-Q01 universe frozen (34 ETFs): verdict FAIL. EXP-Q02 amended to v2 (BAA10Y; owner-approved) and deployed as `40f8b46` |
| 2026-10-27 | The first week of paper fills audited against Alpaca's own order history: 55 of 59 market-on-open orders expired at the auction, nothing sized them again, two strategies crossed as a wash trade, the three eleven-name cells never traded, fourteen thin names read stale all day, and EXP-A01 churned 15 SPY on the fallback. Five commits on `main`: the completion in the adjust pass, the wash rule, opening waves, per-name staleness thresholds (measured, `tools/iex_gaps.py`), and the 20:10 overlay. Tests 827 → 830 and 60 → 65 scheduler cases; Quant 1509 → 1510. |
| 2026-10-28 | The completion was dead on arrival: the calendar sized a rebalance only on the close of the signal's own day, so once a monthly document's first session had passed, no completion or overlay move could reach it, and the book stayed about 5 % invested. A document with an order of its source in the journal (standing) is now re-sized at the newest recorded close; a first sizing still waits for its own day's (`006cc09`). The 10-27 session was never recorded -- the 16:12 deploy, then the reboot, dropped the close's in-memory retries -- so a `--live` deploy or restore is now refused until 17:10 (`d017a93`). Both deployed 21:35 ET. Tests 831 → 833. Still open: SIZE's late daily bar left the 10-28 windows unrolled, and SHY, DBC and SIZE still read stale in the session. |

Plans and specs live under [`superpowers/`](superpowers/): the readable-front-door
design (the README rewrite), the eight-phase roadmap (marked complete, with its three deviations
recorded), and the deployment design.

## Next (engine)

The engine's remaining depth (finish-plan Stages 2A–6) is cut by the Ship spec; see *Cut*, above. What is left on
the engine side is the owner's: the backup and watch timers, and the live book's alerts and cap (below).

## What the owner must do on the live host

No task may touch the owner's `book.sexp`, so none of this happens by itself. Done by 2026-10-21: the `signals`
block (23 incubation cells), `(trading enabled)`, the `--live` deploy. Still open:

- ~~**Arm the alerts and the kill switch**~~ -- done 2026-10-27 at the owner's word: `(enabled true)`, sinks `(Log)`
  (no Slack webhook is configured), `(kill_switch_enabled true)`, `(kill_switch_trips_on (book-cap var-cap dd-cap))`.
  Armed, it tripped in the engine's first second on the book FILE's demo positions (about $500k gross) before the
  first sync replaced them with the account's $53k -- fixed the same day: alerting now holds until the first
  sync and evaluates once on the account's book (`Alerts.hold` / `Alerts.release`).
- **Decide the cap:** keep `incubation_cap 0.60`, or drop to 0.10 for three sessions as the plan had it.
- ~~**Install the backup and watch timers**~~ -- running from cron since 2026-11-03 (*What the owner holds*, above).
- **Promoting to `(sizing live)`** stays the owner's alone, and needs `status: pass` (R6).
- **Raise `book-cap` or lower `incubation_cap`:** 23 cells at 0.025 are 57.5 % of equity gross against a
  `book-cap` of $500,000; the gate holds the last cells back once the rest have filled.
- ~~**Reboot the droplet**~~ -- done 2026-10-27 20:51 UTC at the owner's word: kernel 6.8.0-124 → 6.8.0-147, every
  container back in under a minute, smoke 30 passed, 0 failed. O12 (the 10:00 UTC automatic reboot) is still open.
- ~~**Merge PRs #12 and #14**~~ -- merged by the owner 2026-10-27 and deployed in `8650c95`.
  `.github/dependabot.yml` is gone, and the orphaned Dependabot PRs #15–#19 were closed with their branches
  on 2026-10-28 at the owner's word.

## Operating it

*Runbooks, as of 2026-10-08.* The quant worker, its queue and its data have their own runbook,
[`runbooks/compute.md`](runbooks/compute.md). All on the droplet, as the deploy user
(`ohcamel`), from `~/OhCamel`, unless a step says root or the laptop. Since
2026-10-05 the agent (Claude) runs deploys on the owner's authorization; the
owner still holds the basic-auth password, the Alpaca, FRED and GitHub
accounts, DNS, and every spending decision. Every script named here is read
before it is run: several of them act on production with no confirmation.

### Deploy, by sha

`deploy/deploy.sh` deploys one commit by **pulling** the four images CI
published for it -- `ghcr.io/ajaiupadhyaya/{ohcamel,ohcamel-research,ohcamel-quant,ohcamel-hostd}:<sha>`.
It builds nothing unless `--build` is passed. Its own `--help` text is the
reference; the two commands a release uses are:

```
deploy/deploy.sh --sha <sha> --live          # the public and live hosts together
deploy/deploy.sh --sha <sha> --public-only   # caddy, ohcamel-quant, ohcamel-worker, signals-init and ohcamel-hostd only; any time of day
```

**Hold: INC-02.** Deploy no sha at or after `594df16` (completion task 2.1) with `--live` until the owner has
approved INC-02 and regenerated the live `book.sexp` from `book.example.sexp` **and replaced its placeholder
`ex_ante_vol` values with the freeze's measurements** (*Getting the book's ex-ante volatilities*, below). The same applies to `--public-only`,
which also moves `ohcamel-worker`, whose producers would then read INC-02's draft roster.

**OWNER-PENDING: the risk window (completion Task 1.9).** A `--live` deploy at or after Task 1.9 changes three
things on the live host even with today's `book.sexp`:

- `var-cap` (in `kill_switch_trips_on`) reads VaR over **250 sessions instead of 60**, because the engine's return
  window is now the book's `(risk ((var_window ...)))`, default 250. To keep 60, the book writes
  `(risk ((var_window 60)))`. Every journaled forecast from then on records the window it was made over
  (`forecasts.return_window`); rows written before it read as not recorded, and every one of them was a
  60-session forecast.
- The startup backfill makes **three requests to Alpaca instead of one** (at most 18 names each at 250 sessions,
  so that no response hits Alpaca's 10,000-bar cap).
- **Class caps on the live book need TLT in `RATES`.** The example book now puts TLT in `RATES`, its universe
  group. A book that writes `Class_gross` limits must write one for every sector it holds, so a live book still
  listing TLT under `TREASURIES` needs either TLT moved to `RATES` or a `TREASURIES` class cap of its own.

`--sha` defaults to `origin/main`, resolved after `git fetch origin`. A run, in
order: the market guard; `git fetch origin`; a detached checkout of the sha
(if `deploy.sh` itself differs there, the checked-out version is re-run once
with the same arguments); a wait of up to 40 minutes for all four images to
exist at the sha; the market guard again; the pre-deploy journal backup (live
only, below); `ohcamel check-book` on `book.sexp` inside the new engine image,
with no network, aborting before anything is pulled; `docker compose pull`;
`up -d --remove-orphans`; a wait of up to 120 s for health; `deploy/smoke.sh
https://PUBLIC --expect-sha <sha> [--live https://LIVE --live-container]`;
one line `UTC sha ok|failed` appended to `~/deploys.log`; and, only after a
good deploy, every image tag but the three most recent good shas' removed.
Exit 0 only when the smoke suite passed. `--dry-run` prints every command
and runs none.

A `--live` deploy is refused on a weekday inside 09:25-17:10
America/New_York -- a restart drops the one allowed Alpaca stream and forces
reconciliation -- unless `--during-market` is passed. `--live` is also added
on its own when `/etc/ohcamel/live.env` is readable or an `ohcamel-live`
container exists; `--public-only` never touches the live profile and so is
not guarded.

From a checkout whose `deploy.sh` predates `--sha` (it rejects the flag),
check the sha out first and run the version that knows it:

```
git fetch origin && git checkout --detach <sha> && deploy/deploy.sh --sha <sha> --live
```

**The `--build` fallback.** `deploy/deploy.sh --sha <sha> --live --build`
skips the wait and builds **all four** images on the droplet, one per
Dockerfile (`deploy/Dockerfile`, `deploy/research.Dockerfile`,
`quant/Dockerfile`, `native/hostd/Dockerfile`), each with the `OHCAMEL_GIT_SHA` and
`OHCAMEL_BUILT_AT` build args and tagged with the sha; the pull is skipped
for the images it just built. It exists for the case owner step O10 names --
GHCR packages still private and no read token on the droplet -- and for a CI
outage. A one-image fallback would bring `ohcamel-research` up on a missing
or stale image, which is why it builds every one. The OCaml build is the slow
part (about twenty minutes cold) and is what the droplet's 4 GB was sized for.

### Getting the book's ex-ante volatilities (completion Task 2.2)

INC-02's stop is twice each strategy's ex-ante volatility. The figures come from `ohcamel_quant.signals.book_vols`,
which calls the freeze's own computation (252-session annualised volatility of the cell's backtest at its
parameters, gross 1, next-open fill) directly, so it needs no freeze row and works on a month frozen before Task 2.2
(the monthly freeze never re-takes a month). Its parameters are the month's `signals.freeze` row when there is one,
else the newest worker `farm.sweep` artifact's `selected_params`; every figure's `params_source` says which.
It is read-only, in fact: jobs.sqlite is opened `mode=ro` (no WAL pragma, no schema DDL), prices come from the
warehouse alone (a ticker it cannot serve refuses that cell, with the reason, and nothing is fetched or cached),
the risk-free rate is not read (negligible for a 252-session volatility), and nothing is written, so the volume is
mounted `:ro`. It must run where `quant_data` and the warehouse are, and the quant image does not carry `tools/`, so
the module is run from a checkout of the sha mounted over the running image's source at the image's own path
(`/app/quant/src`, which `config.REPO_ROOT = /app` depends on; chosen over a new job kind: no schedule, no
retention, nothing to deploy), with the checkout's `roster.yaml` and `costs.yaml` mounted over the image's copies
(they could be older than the sha) and no `PYTHONPATH`. **Untested against Docker: run it once and read `vols.json`
(every farm row a number, no `why`) before relying on it. If SQLite cannot read the live WAL file through a `:ro`
mount ("unable to open database file"), the run fails and writes nothing: say so rather than dropping `:ro`.**
Two ways around that without dropping `:ro`: run it while the worker is up, so jobs.sqlite's `-wal` and `-shm` files
already exist beside it (SQLite cannot create them on a read-only mount, but can read existing ones); or take a
consistent copy first with SQLite's online backup (the `sqlite3 .backup` command; the worker image may not carry the
`sqlite3` CLI, so through its Python):

```
docker exec ohcamel-ohcamel-worker-1 /app/quant/.venv/bin/python -c "import sqlite3; \
  sqlite3.connect('file:/data/jobs.sqlite?mode=ro', uri=True).backup(sqlite3.connect('/tmp/jobs-copy.sqlite'))"
docker cp ohcamel-ohcamel-worker-1:/tmp/jobs-copy.sqlite ~/jobs-copy.sqlite
```

and point `book_vols` at the copy by adding `-v ~/jobs-copy.sqlite:/data/jobs.sqlite:ro` to the `docker run` below
(a file bind over the volume's own `jobs.sqlite`; the warehouse still comes from the volume).

```
# on the droplet, in a checkout of the sha; the running worker's image supplies the dependencies
TAG=$(docker inspect --format '{{.Config.Image}}' ohcamel-ohcamel-worker-1)
docker run --rm --user 10002 --read-only --tmpfs /tmp \
  -v ohcamel_quant_data:/data:ro \
  -v "$PWD/quant/src":/app/quant/src:ro \
  -v "$PWD/research/experiments/INC-02/roster.yaml":/app/research/experiments/INC-02/roster.yaml:ro \
  -v "$PWD/research/config/costs.yaml":/app/research/config/costs.yaml:ro \
  -e OHCAMEL_QUANT_DATA_DIR=/data -e OHCAMEL_QUANT_WAREHOUSE_PATH=/data/warehouse.duckdb \
  --entrypoint /app/quant/.venv/bin/python "$TAG" -m ohcamel_quant.signals.book_vols > ~/vols.json
# on the laptop: copy vols.json over, then rewrite the farm rows (drops each placeholder mark)
python tools/book_ex_ante_vol.py book.sexp --vols vols.json --write
```

Timing: run it after the farm has re-run at the traded configuration (Task 2.4: `fill == open`, `max_gross == 1` in
the farm's cells), or the parameters it reads are an older row's; run it immediately before generating the book,
since a later farm re-selection or freeze moves the parameters it measured. A cell it cannot compute (`why`) is
refused by the tool and keeps its placeholder, which `check-book` then refuses under `(trading enabled)`.

### Deploying the desk (completion Task 1.12)

*The owner's deploy, and only the owner's.* No agent deploys, resets the switch, or edits `book.sexp`.

**What protects the desk now is the hand's halt, not a trip.** The kill switch tripped on `dd-cap` on 2026-11-05.
That trip was lost at the 2026-11-16 01:20Z restart (the `fff8933` deploy), because that build did not yet journal
trips. The desk has been **halted by hand** since 2026-11-16 01:39Z, on the owner's instruction. A hand's halt is
journaled and survives restarts, and only the owner lifts it. The steps below assume the halt still stands after
the deploy, and they check exactly that.

**Before** (each item points to its own text above):

1. **The INC-02 hold** (*Deploy, by sha*): no sha at or after `594df16` until INC-02 is approved and the live
   `book.sexp` is regenerated.
   - After Task 2.2 a `book.sexp` with no `(ex_ante_vol F)` on a strategy FAILS TO LOAD, naming it: the droplet's INC-01 book would; the `594df16` hold covers it.
   - `book.example.sexp`'s 20 farm rows carry `(ex_ante_vol 0.075) (ex_ante_vol_source placeholder)`, a stand-in. The loader refuses a placeholder-marked row under `(trading enabled)`, naming it, so `check-book` fails on a live book that still has one. Replace them first (next section).
2. **The risk window** (*OWNER-PENDING: the risk window*):
   - `var-cap` reads 250 sessions instead of 60 unless the book writes `(risk ((var_window 60)))`;
   - the backfill makes three requests;
   - class caps need TLT in `RATES`, or a cap of its own.
3. **The backfill's short series.** After the start, read the `backfill  SYM has only N observations` lines in
   `docker logs ohcamel-ohcamel-live-1`, SIZE especially. A name short of the window shortens VaR's common window,
   and an ES limit cannot be evaluated until the window is full.
4. **`OHCAMEL_ALERT_URL` in `/etc/ohcamel/ops.env`** (*Watching it*). Until it is set, the watch's pages are
   logged only.
5. **Outside 09:25-17:10 New York.** The guard refuses a `--live` deploy then; do not pass `--during-market`.
   The same window rules out any restart of `ohcamel-live`.
6. **R2 (`reduce_through_trip`) stays `false` on the live book** until the owner approves ruling R2. What
   approving it means for a `dd-cap` trip (the trip the live desk had from 2026-11-05 to 11-16). R2 never lets
   anything through a hand's halt:
   - Before `88040b3`, R2 could not let a stop's flatten or a governor's cut out under a `dd-cap` trip. The
     pre-trade gate refused every such sale, because the sale's own spread pushed the breached drawdown a few
     basis points further over the line.
   - `88040b3` judges a reduction's drawdown at the mark, so that refusal is gone.
   - The soak (`test/desk_async`, suite `soak`) runs one simulated week with a −5% gap day both ways. With R2 on,
     the stop's flatten and the governor's cut fill while tripped. With R2 off, nothing fills while tripped.
     Either way, a restart inside the hysteresis band comes back tripped, and no order raises exposure.

**After, read-only** (`ssh ohcamel`; nothing here writes):

```
# 1. The sha (the deploy's own smoke run checks the same with --expect-sha)
docker exec ohcamel-ohcamel-live-1 curl -s localhost:8081/api/ops | jq -r '.build.git_sha'

# 2. The switch: "halted" while the hand's halt stands, since it outranks a trip;
#    the kernel's own switch, firing limits and what it trips on
docker exec ohcamel-ohcamel-live-1 curl -s localhost:8081/api/desk | jq '.kill_switch, .switch'
docker exec ohcamel-ohcamel-live-1 curl -s localhost:8081/api/ops | jq '.alerts | {kill_switch, tripped_by, firing, trips_on}'

# 3. The sub-ledger: the latest close says "N names checked, no break", and no break line stands
docker logs --since 30h ohcamel-ohcamel-live-1 | grep 'sub-ledger'

# 4. Positions: the graph's quantity is the venue's in every name (empty output = equal)
docker exec ohcamel-ohcamel-live-1 curl -s localhost:8081/api/desk \
  | jq '.positions[] | select((.venue_qty // 0) != .graph_qty)'
```

On check 2: `/api/desk` must read `halted`, with the hand's reason. While the halt stands, it outranks and hides
any limit's trip. The kernel's own switch (`/api/ops .alerts`) reads `armed` unless a limit it trips on has stood
over its line for the 3-observations/30-second debounce since the start. To see what the journal holds, read its
`meta` table on the laptop, from a copy pulled by `deploy/pull-backups.sh`. The pre-deploy backup is taken just
before the new engine starts:

```
sqlite3 -readonly ~/Backups/ohcamel/pre-deploy-<UTC>-<old sha>.db \
  "SELECT key, value FROM meta WHERE key IN ('trip_limit','trip_at','halt_why','halt_at')"
```

`halt_why` and `halt_at` must be present: that row is the hand's halt. `trip_limit` is expected to be absent,
since the 11-05 trip was lost on 11-16; if it is present, it must read `dd-cap`. **Lifting the hand's halt leaves
no trip in force unless `trip_limit` is present.** The switch then reads `clear` and the desk trades at the next
pass, with only the live book's limits and the gate between it and the market. If anything here reads otherwise,
stop and read *Watching it* and `docs/runbooks/desk.md`. Never reset the switch to make a check pass.

### Roll back

Rollback is a deploy of the previous good sha: the newest `ok` line in
`~/deploys.log` before the bad one. A failed run prints the exact command.

```
tail -5 ~/deploys.log
deploy/deploy.sh --sha <previous good sha> --live
```

**Before rolling back past ff34e86 (completion task 3.7, burst research), cancel every live burst job.** Code from
before that commit builds a unique index over every live job's kind and params in `jobs.sqlite` on each connect;
a live burst job that shares them with a scheduled job makes the index impossible, and the older API and worker
cannot open the queue. The same holds for every deploy: no burst job may be live while one runs.

```
docker compose -f deploy/docker-compose.yml exec -T ohcamel-worker python -m ohcamel_quant.jobs cancel-burst
```

(prefix it with `OHCAMEL_TAG=$(git rev-parse HEAD)`; the statement it runs, and how to run it when the worker is
already on older code, are in docs/runbooks/burst.md, "Before any deploy, and before any rollback").

Rolling back the code does not roll back the journal, and it does not need
to, because **the journal is additive**: `desk/journal.ml` is at schema
version 1, a later build adds tables (`CREATE ... IF NOT EXISTS`) or columns
with a default every older row can take (`ensure_column`), and the version
stays 1, so an older build opens a newer file and ignores what it does not
know. A change that bumps `schema_version` breaks that: an older build
refuses a file at a version it has never seen, and the engine will not start.
Rolling back across a bump therefore means restoring that deploy's
`pre-deploy-<UTC>-<old sha>.db` (below), which **loses every order, fill and
session close journaled since that backup** -- so a bump needs its own
rollback plan written before it ships, and no task has bumped it yet.

### Backups

- **Pre-deploy.** Every `--live` deploy copies the journal through the
  `ohcamel-backup` compose service (the engine image, no network, read-only
  root) into `/var/backups/ohcamel/pre-deploy-<UTC>-<old sha>.db`, before
  anything is pulled. A backup that fails aborts the deploy with nothing
  restarted; no journal in the volume yet is a message, not a failure.
  `ohcamel journal-backup` keeps the 5 newest pre-deploy copies by name.
- **Nightly.** `deploy/systemd/ohcamel-backup.timer` runs
  `ohcamel-backup.service` -- `deploy/backup.sh` -- at 06:30 UTC
  (a firing missed while the host was down, or a run a restart killed, is run
  by `ohcamel-backup-catchup.timer` on its first check after the boot, 5
  minutes in, outside the trading session window and away from warehouse
  writers -- completion task 3.6, docs/runbooks/compute.md). It copies every line of `deploy/backup.list` (the journal,
  `desk_data:/data/desk.db`, as `desk-YYYY-MM-DD.db`; the Quant recorder,
  `quant_data:/data/deck/recorder.sqlite`; the job queue, `quant_data:/data/jobs.sqlite`) and `book.sexp` and `deploy/.env`
  beside them at 0640. The journal's copy is made with SQLite's online
  backup API and reopened and `integrity_check`ed before rotation, which
  keeps the 14 newest dailies, the 8 most recent Sundays and the 5 newest
  pre-deploys; `backup.sh` keeps 14 of each other copy.
  `/etc/ohcamel/live.env` is never copied.
- `deploy/backup.sh --check` validates `backup.list` with no docker call;
  `--dry-run` prints every container run and copy and writes nothing.
- A backup is a copy of the journal, written to the host, and the engine
  neither writes nor reads it -- invariant 13 holds.
- Nightly copies run from the ohcamel user's cron (see *What the owner holds*). The warehouse file is not among them. Option snapshots are exported by the snapshot method in deploy/backup.list.
- Every run that reaches its steps ends by recording itself in `quant_data:/data/ops/backup.json` (`{finished_at, ok, failed, steps, failed_steps}`, step names only), written atomically by the one-shot `ohcamel-backup-status` container on success and on failure; the public Ledger reads it as fresh, paused (older than 36 h), failed (naming the step) or unknown. A record that cannot be written is logged and does not fail the backup.
- The directory is created once by root (owner step O12) and the timers
  enabled then: `install -d -m 0770 -o 10001 -g ohcamel /var/backups/ohcamel`,
  then `systemctl enable --now ohcamel-backup.timer ohcamel-watch.timer`, and
  `systemctl list-timers 'ohcamel-*'` shows the next firings.

### Restore, the drill, and the off-box pull

```
deploy/restore.sh --drill /var/backups/ohcamel/desk-YYYY-MM-DD.db              # verifies a COPY; touches nothing live
deploy/restore.sh --restore /var/backups/ohcamel/desk-YYYY-MM-DD.db [--during-market]
```

`--drill` copies the file to a scratch directory and runs `ohcamel
journal-verify` on the copy in a throwaway engine container: schema version,
integrity, per-table counts, the newest session. Owner step O14 runs it on
the first nightly backup, and its output, with its date, is recorded here
when it exists; **it has not been run yet.**

`--restore` refuses a file outside `/var/backups/ohcamel` (copy a pulled-back
file there first), refuses inside the market window unless
`--during-market`, and refuses any file that fails the drill, before anything
is stopped. Then it stops `ohcamel-live`, copies the backup in beside the
journal, moves `desk.db` and its `-wal` and `-shm` aside as
`*.pre-restore-<UTC>` (never deleted), renames the copy into place, starts
the engine, waits up to 180 s for the "first sync succeeded, so N session
closes are restored" log line, and checks that `/api/desk`'s `sessions`
equals the drill's count. `--dry-run` prints every command.

**Off the box.** `deploy/pull-backups.sh` runs on the laptop, not the droplet:
one `rsync -a` of `/var/backups/ohcamel/` over the `ohcamel` ssh alias into
`~/Backups/ohcamel/`, deleting nothing on the laptop, so a copy the host has
rotated out is still there. `deploy/launchd/com.ohcamel.pull-backups.plist`
runs it on a schedule once the owner loads it (O15), and it pulls only while
the laptop is awake. DigitalOcean's paid droplet backups (about $4.80 a
month) are the alternative, and a spending decision that is the owner's.

### Watching it

**On the host: `deploy/watch.sh`**, every 5 minutes as the `ohcamel` user
(`deploy/systemd/ohcamel-watch.timer`); `systemctl start
ohcamel-watch.service` runs it now and `journalctl -t ohcamel-watch` reads
it. It checks: a running container for each of `caddy`, `ohcamel-quant`,
`ohcamel-live` and `ohcamel-research` (a container unhealthy for 3
consecutive runs is restarted once and alerted; a missing or exited one is
alerted, never started); `docker ps` answering; `/api/desk`, read inside
`ohcamel-live` over plain HTTP with no credential, for `last_error`, the
kill switch, `last_sync` over 180 s while the market is open, and no session
row 30 minutes after a close; the signal file owed from 01:00 UTC when the
book has strategies; the newest `desk-*.db` over 26 h old (the nightly, not
the newest file); `/` over 80% full; and `/var/run/reboot-required`.

**When the clock is stale, the watch skips two checks:** the `last_sync` check
and the missing-session check both depend on whether the market is open,
which the script never guesses. When `/api/desk`'s `clock.source` is `stale`
or `unknown`, or `clock.read_at` is in the host's future, both are skipped
for that run with one log line. Every other check runs.

Alerts are edge-triggered (`ALERT` once, `RECOVERED` once, state under
`~/.local/state/ohcamel-watch`). When `/etc/ohcamel/ops.env` (0640
root:ohcamel) holds `SLACK_WEBHOOK_URL`, each of those lines is also posted
to Slack; when it holds `HEALTHCHECKS_URL`, every run ends with a ping to
it, `/fail` appended when a key is firing, so a watch that stops running is
noticed too. The same file's `OHCAMEL_ALERT_URL` is where the watch pages a
person (docs/runbooks/desk.md). The file is read for those three keys only and
never sourced.

**From outside: `scripts/uptime.sh`**, run every 15 minutes by
`.github/workflows/uptime.yml` (read-only GETs, no secrets): the public `/`
and `/api/health`; the engine's counter advancing across 30 s (a SKIP while
the public bridge is off, the default; production has it on); HTTP redirecting to HTTPS on both hosts;
the live host refusing an anonymous caller; each certificate with more than
21 days left (warn) and more than 10 (fail). It alerts by failing, which
reaches the owner once O11 sets GitHub's failed-workflow notifications.
GitHub disables a scheduled workflow in a public repository after 60 days
without repository activity; `gh workflow enable uptime.yml` re-enables it.

Host alerts for disk, memory and CPU from DigitalOcean monitoring are owner
step O16 and are not set up as of this writing.

```
docker compose -f deploy/docker-compose.yml --profile live ps
docker compose -f deploy/docker-compose.yml --profile live logs --tail 100 [caddy|ohcamel-quant|ohcamel-live|ohcamel-research]
deploy/smoke.sh https://ohcamel.ajaiupadhyaya.com --live https://live.ohcamel.ajaiupadhyaya.com --live-container --expect-sha "$(git rev-parse HEAD)"
```

### Changing the book

Validate first, then restart only the engine that reads it:

```
docker run --rm --network none --read-only -v "$PWD/book.sexp:/app/book.sexp:ro" ghcr.io/ajaiupadhyaya/ohcamel:"$(git rev-parse HEAD)" check-book /app/book.sexp
OHCAMEL_TAG="$(git rev-parse HEAD)" docker compose -f deploy/docker-compose.yml --profile live restart ohcamel-live
```

`restart` re-reads the bind-mounted `book.sexp`; it does **not** re-read
`env_file` (below). A restart of `ohcamel-live` drops the Alpaca stream, so do
it outside 09:25-17:10 New York time.

The live `book.sexp` is `book.example.sexp` with these six words set as below, and
no others changed. Four differ from the example (1, 2, 4 and 6); two match it and
must stay as the example has them (3, and 5 unless the owner keeps 60):

1. `(trading enabled)` in the desk block (the example ships `disabled`).
2. `(kill_switch_enabled true)` in the `alerts` block (the example ships `false`).
3. `(kill_switch_trips_on (book-cap es-cap dd-cap))` -- the example's own list.
   `var-cap` is a non-tripping alert since Task 1.9; do not put it back in the
   list (the INC-01 book's `(book-cap var-cap dd-cap)` is the old one).
4. `(reduce_through_trip false)` in the desk block, unless the owner has approved
   ruling R2 -- the example ships `true`.
5. `(risk ((var_window ...)))`: the example's 250 is the default; write 60 to keep
   the window the desk had before Task 1.9 (OWNER-PENDING 6).
6. Every strategy's `(ex_ante_vol F)`: the example's farm rows carry
   `(ex_ante_vol 0.075) (ex_ante_vol_source placeholder)`, which `check-book`
   refuses under `(trading enabled)`. Write the measured values with
   `book_vols` and `tools/book_ex_ante_vol.py` (*Getting the book's ex-ante
   volatilities*).

A change to the example -- the per-name `(stale_after_s N)` thresholds, say --
is carried over by regenerating it with all six edits, the old one archived
beside the earlier copies in `~/book-archive/`, then a `diff` against the
archived book that shows only the example's own change and these six, then
`check-book`, then the restart above.

### A sub-ledger break

Since Task 1.6 the desk sums every strategy's own position in a name, with
the hand tickets' fills beside them, and compares the sum with the account,
in every name a strategy has traded. It does this at each sync (once a
minute) and at the nightly close. A break that holds across two checks in a
row is alerted once: a `sub-ledger at a sync:` line on the live log and a
journal alert of kind `subledger_break`. The nightly close repeats it as
`sub-ledger at the close of DATE:`. While the break stands, no strategy order
that grows a position in that name is sent. A reduction is sent only if it
also shrinks the account's position by no more than the account holds.

The figures come from the desk's own fills, so every desk order moves the
account and the sub-ledger by the same amount. **A desk ticket therefore
never clears a break.** To settle one:

1. Find the trade made outside the desk: a trade on the Alpaca dashboard, a
   corporate action, or a fill the desk never heard of. The alert names the
   symbol, the sub-ledger's sum and the account's figure.
2. Reverse it at the venue, outside the desk, so the account returns to the
   sub-ledger's sum. If the account holds the name from before the journal
   began, close that holding at the venue.
3. The next sync that judges the name -- one with no order of the desk's in it
   that may still fill -- finds it whole and clears the break, and the log
   says `sub-ledger: SYMBOL sums again`.

**FOLLOW-UP (not code yet):** the missing settle path is a journaled
adjustment row. It would be written by a person, carry the reason, and count
in the hand's sub-ledger, so that a holding which predates the journal, or a
corporate action, can be recorded instead of traded away.

### Credential rotation

| Secret | Where it lives | Read by |
|---|---|---|
| Alpaca data keys (`ALPACA_API_KEY`, `ALPACA_SECRET_KEY`) | `/etc/ohcamel/live.env`, 0640 root:ohcamel | `ohcamel-live`, `ohcamel-research`, `ohcamel-quant` (mapped onto `APCA_*` by its entrypoint) |
| Alpaca paper trading keys (`ALPACA_TRADING_API_KEY`, `ALPACA_TRADING_SECRET_KEY`), optional | `/etc/ohcamel/live.env` | `ohcamel-live` only |
| `FRED_API_KEY` | `/etc/ohcamel/live.env` | `ohcamel-live`; `ohcamel-quant` optionally |
| `SLACK_WEBHOOK_URL` for the book's Slack sink, optional | `/etc/ohcamel/live.env` | `ohcamel-live` |
| `SLACK_WEBHOOK_URL`, `HEALTHCHECKS_URL`, `OHCAMEL_ALERT_URL` for the watch, optional | `/etc/ohcamel/ops.env`, 0640 root:ohcamel | `deploy/watch.sh` |
| The live host's basic-auth hash (`OHCAMEL_LIVE_HASH`) | `deploy/.env` on the droplet; the password is the owner's alone | `caddy` |
| A GHCR read token, only if the packages stay private | the deploy user's `~/.docker/config.json` (`docker login ghcr.io`) | `docker pull` |

The order, for an API key: **create the new key**; edit `/etc/ohcamel/live.env`
as root; recreate the containers that read it --

```
OHCAMEL_TAG="$(git rev-parse HEAD)" docker compose -f deploy/docker-compose.yml --profile live up -d --force-recreate ohcamel-live ohcamel-research ohcamel-quant
```

-- **confirm the first sync** (`docker compose ... logs ohcamel-live` shows the
first sync succeeding, and `/api/desk`'s `last_sync` is recent and
`last_error` null); **only then revoke the old key** at the provider.
`docker compose restart` does **not** re-read `env_file`: a restarted
container keeps the environment it was created with, so a key rotated that
way is still the old key until the container is recreated. Recreating
`ohcamel-live` drops the stream, so rotate outside the market window. For
the basic-auth password: generate a hash with the pinned caddy
(`deploy/deploy.env.example` gives the command and the `$$` rule), edit
`deploy/.env`, and `up -d --force-recreate caddy`. The cadence: **at once on
any exposure** (a key in a log, a commit, a screenshot or a chat), **otherwise
every 180 days**.

### The reboot window

Unattended upgrades are installed by `deploy/provision.sh`. Owner step O12
sets their automatic reboot to **10:00 UTC**
(`/etc/apt/apt.conf.d/52ohcamel-reboot`: `Automatic-Reboot "true"`,
`Automatic-Reboot-Time "10:00"`): 05:00 or 06:00 in New York, clear of the
session, the 00:16 UTC research run and the 06:30 UTC backup. Every
long-running service is `restart: unless-stopped`, so the containers come
back with Docker; a backup missed across the reboot runs at boot. Until O12
is done, a pending reboot shows as the watch's `reboot` alert and is the
owner's to take, outside market hours.

### Log retention

Every long-running container logs through Docker's `json-file` driver,
rotated at 10 MB x 3 (`x-logging` in `deploy/docker-compose.yml`; O12 also
writes the same default into `/etc/docker/daemon.json` for containers
outside compose). The watch and backup units log to journald, under its
default retention. That is a few hours to a few days of diagnosis, and no
more. **The journal, not the logs, is the audit record of orders and
fills**: every order, its events and fills, and each session's close live in
`/data/desk.db`, which the nightly and pre-deploy backups copy.

### Capacity

**Not measured under owner step O17 yet.** The numbers on record are from
2026-09-24 (the compute program's survey): an `s-2vcpu-4gb` droplet with two
*shared* vCPUs, 3.9 GB of RAM of which 1.46 GB was available with 231 MB in
swap, a 77 GB disk with 12 GB used, and 2 GB of swap. Memory is the binding
constraint, and per-service ceilings and OOM ranks are set in
`deploy/docker-compose.yml`. O17 (`df -h /`, `free -m`, `docker system df`,
`docker volume ls`) replaces this paragraph with measured numbers and their
date.

### Disaster recovery

**Recovery-time target: 2 hours** from the decision to rebuild to both hosts
answering, using published images (a `--build` recovery adds the OCaml
build). This is a target and has not been rehearsed. What is lost is
whatever the newest surviving backup does not hold: with the laptop pull,
up to a day of the journal, or more if the laptop was asleep.

1. **A new droplet.** `doctl compute droplet create ohcamel --region nyc3
   --size s-2vcpu-4gb --image ubuntu-24-04-x64 --ssh-keys <key id> --wait`
   (the owner's account and a spending action: the owner runs it or
   authorizes it), then `ssh root@NEW_IP 'bash -s' < deploy/provision.sh`
   from a checkout on the laptop.
2. **Repoint DNS before Caddy starts.** At Porkbun, change the two A records,
   `ohcamel` and `live.ohcamel`, to the new IP, and wait until `dig +short
   ohcamel.ajaiupadhyaya.com` and `dig +short live.ohcamel.ajaiupadhyaya.com`
   return it. Starting Caddy first fails the ACME challenge and counts
   toward Let's Encrypt's failed-validation limit.
3. **Restore the configuration.** As `ohcamel`: clone the repository; restore
   `deploy/.env` and `book.sexp` from the newest `deploy-*.env` and
   `book-*.sexp` in the pulled backups (or rewrite them from the `.example`
   files); as root, recreate `/etc/ohcamel/live.env` (0640 root:ohcamel) with
   keys from the providers -- it is never backed up -- and, optionally,
   `/etc/ohcamel/ops.env`.
4. **Owner step O12 on the new box**: the backup directory, the four systemd
   units, the timers, `daemon.json` and the reboot window.
5. **Deploy** the last good sha from the old `~/deploys.log` if it survives,
   else `origin/main`: `deploy/deploy.sh --sha <sha> --live`. This starts a
   fresh, empty journal.
6. **Restore the journal**: copy the newest `desk-*.db` from
   `~/Backups/ohcamel/` into `/var/backups/ohcamel/` on the new box (chmod
   0640, group `ohcamel`), then `deploy/restore.sh --drill FILE` and
   `deploy/restore.sh --restore FILE`.
7. **Verify**: `deploy/smoke.sh ... --live-container --expect-sha <sha>`, a
   green run of the uptime workflow, and the first nightly backup the next
   morning. Then destroy the old droplet, which is the owner's call.

The `caddy_data` volume is lost with the droplet, so the new box issues new
certificates; that is two issuances, well inside Let's Encrypt's limits, but
do not repeat the rebuild in a loop.

### The live host's password, and brute force

**An owner decision, currently open.** The live host is Caddy `basic_auth`
with a bcrypt hash (cost 14, so each guess costs the server real CPU) and
**no rate limit**: `deploy/provision.sh` enables fail2ban, whose default jail
watches ssh only, not Caddy. The options are to leave it (a long random
password makes guessing hopeless), to add a fail2ban jail on Caddy's access
log, or to put the host behind an allow-list or a VPN. Until the owner
decides, it stays as it is, and the password must be long and random.

### Things not to do

Delete the `caddy_data` volume (it holds the certificate and the ACME
account; Let's Encrypt rate-limits re-issuance) or the `desk_data` volume
(it holds the journal); add `ports:` to an engine service (the firewall will
not save it -- the smoke suite checks from outside); source `deploy/.env` into
a shell (the `$$` becomes a PID -- see the deployment spec); commit
`book.sexp` or any `.env`; run `deploy/pull-backups.sh` or `deploy/watch.sh`
"to see the help" -- neither takes `--help`, and both act.

## Environment variables

Names only; no value belongs in this file. **The engine** (`ohcamel`, every
`Sys.getenv` in `bin/`, `desk/` and `lib/`):

| Variable | Read in | Required | What it does |
|---|---|---|---|
| `ALPACA_API_KEY` | `lib/config.ml` | `live`/`serve` | Alpaca market data |
| `ALPACA_SECRET_KEY` | `lib/config.ml` | `live`/`serve` | |
| `FRED_API_KEY` | `lib/config.ml` | `live`/`serve` | the macro factor series |
| `ALPACA_TRADING_API_KEY` | `desk/alpaca_paper.ml` | no | a separate paper key pair for the desk; must begin `PK`; set both or neither, else the data keys are used |
| `ALPACA_TRADING_SECRET_KEY` | `desk/alpaca_paper.ml` | no | |
| `OHCAMEL_ALPACA_FEED` | `lib/config.ml` | no | default `iex`; `sip` needs a paid subscription |
| `OHCAMEL_FRED_SERIES` | `lib/config.ml` | no | default `DGS10` |
| `OHCAMEL_PEER_ORIGIN` | `lib/config.ml` | no | the second column of `/ops`; unset in production since the Quant cutover |
| `OHCAMEL_JOURNAL` | `bin/main.ml` | no | the journal's path; default `desk.db`, `/data/desk.db` on the live host |
| `OHCAMEL_SIGNALS_DIR` | `desk/intake.ml` (via `bin/main.ml`) | no | the signal intake's directory; unset is no intake, set but empty or unreadable refuses to start |
| `SLACK_WEBHOOK_URL` | `lib/alerts.ml` | no | read only when the book's alerts name the Slack sink |
| `OHCAMEL_LOG_LEVEL` | `bin/main.ml` | no | `error`, `warning`, `info`, `debug` or `off`; unset is no log reporter |
| `COHTTP_DEBUG` | `bin/main.ml` | must be **unset** | the live engine refuses to start when it is set, because cohttp would then log the key headers |

**Compose and the deploy scripts** (`deploy/docker-compose.yml`, never read
by the engine): `OHCAMEL_TAG` (the image tag, a commit sha; `deploy.sh` sets
it per command and compose refuses a render without it), `OHCAMEL_IMAGE` (a
mirror of the engine image; default `ghcr.io/ajaiupadhyaya/ohcamel`),
`OHCAMEL_ACME_EMAIL`, `OHCAMEL_DEMO_HOST`, `OHCAMEL_LIVE_HOST`,
`OHCAMEL_LIVE_USER` and `OHCAMEL_LIVE_HASH` (all from `deploy/.env`),
`OHCAMEL_BACKUP_VOLUME` and `OHCAMEL_BACKUP_DIR` (the backup service).
The scripts' own test seams (`DEPLOY_*`, `OHCAMEL_WATCH_*`,
`OHCAMEL_SSH_HOST`, `OHCAMEL_PULL_DIR`, `RESTORE_WAIT_SECS`) are documented
in each script's header and are never set on the droplet.

**OhCamel Quant** (`quant/src/ohcamel_quant/config.py`, pydantic settings with
the prefix `OHCAMEL_QUANT_`, plus two plain names):

| Variable | Default | What it does |
|---|---|---|
| `OHCAMEL_QUANT_DATA_DIR` | `quant/.data`; `/data` in compose | the Parquet cache, the recorder, the warehouse |
| `OHCAMEL_QUANT_OFFLINE` | false | serve only committed fixtures and the cache; never touch the network |
| `OHCAMEL_QUANT_USER_AGENT` | a contact string | SEC EDGAR's required contact; compose builds it from `OHCAMEL_ACME_EMAIL` |
| `OHCAMEL_QUANT_HTTP_TIMEOUT_S`, `OHCAMEL_QUANT_HTTP_RETRIES` | 20, 3 | outbound requests |
| `OHCAMEL_QUANT_TTL_PRICES_S`, `_TTL_INTRADAY_QUOTE_S`, `_TTL_MACRO_S`, `_TTL_FACTORS_S`, `_TTL_OPTIONS_S`, `_TTL_FILINGS_S` | per family | cache freshness |
| `OHCAMEL_QUANT_PRICE_PROVIDERS` | alpaca, yahoo, stooq | provider order |
| `OHCAMEL_QUANT_ENGINE_URL` | unset; compose passes it through, empty by default | the read-only bridge to the engine: `/api/engine/vitals`, numbers with no book data |
| `OHCAMEL_QUANT_ENGINE_BOOK_PUBLIC` | off | lets the bridge pass the book through (`snapshot`, `history`, symbols in `status`); on only for the local harness and its synthetic book |
| `OHCAMEL_QUANT_PUBLIC_URL` | `https://ohcamel.ajaiupadhyaya.com` | canonical URLs, link previews and the sitemap |
| `OHCAMEL_QUANT_HOSTD_URL` | `http://ohcamel-hostd:9100` in compose | host telemetry for `/api/ops/host` |
| `OHCAMEL_QUANT_RECORDER`, `_RECORDER_INTERVAL_S`, `_RECORDER_KEEP_SESSIONS` | on, 60, 30 | the Flight Deck's recorder |
| `OHCAMEL_QUANT_RATE_LIMIT_PER_MIN`, `_RATE_LIMIT_BURST` | 30, 30 | per-client token bucket on the expensive synchronous `POST /api/*` (429 + `Retry-After`; 0 turns it off; `/api/jobs`, the deck poll and the option/bond calculators exempt) |
| `OHCAMEL_QUANT_FIXTURES_DIR` | `fixtures/` | committed real-data fixtures |
| `APCA_API_KEY_ID`, `APCA_API_SECRET_KEY` | unset | Alpaca, first price source; the image's entrypoint fills them from `ALPACA_API_KEY` / `ALPACA_SECRET_KEY` |
| `FRED_API_KEY` | unset | optional; the keyless `fredgraph.csv` is used without it |
| `OPENFIGI_API_KEY` | unset | optional, read in `data/openfigi.py`; raises OpenFIGI's rate limit |

The research service reads `ALPACA_API_KEY` and `ALPACA_SECRET_KEY` from the
same `live.env`, and compose sets `FDQ_DATA_DIR` for it; `ohcamel-hostd`
reads `HOSTD_PROC` and `HOSTD_CGROUP` (`native/hostd/src/main.rs`).
