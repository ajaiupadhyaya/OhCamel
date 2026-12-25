(* One book replayed through one crisis, and everything a page may ask of it.

   Nothing here computes a risk number. A command writes input cells of a
   [Graph.t] or hands the graph to the gate or the stress suite, settles it, and
   reports what the graph published and which named nodes ran to publish it --
   the same [on_compute] hook the terminal's node counts come from.

   THE BOOK is the six-name synthetic book `make run` prints, with the same nine
   limits, sized by dollars rather than shares: each position is the whole number
   of shares nearest to the synthetic book's dollar amount at the window's first
   replayed close. The crisis closes are split-adjusted, so 60 shares of a $900
   NVDA has no meaning in 2020.

   THE PRICES are docs/crisis/*.csv, the committed adjusted daily closes. A
   replayed session is six ticks, one per name in book order, then a bar close:
   the day's returns enter the windows and equity is marked. *)

open Core
open Ohcamel
open Ohcamel.Types

type json = Yojson.Safe.t

module Window = struct
  type t = {
    id : string;
    csv : string;
    (* The first session replayed and the last. The sixty before [first] fill
       the return windows, so every risk number is live from the start. *)
    first : string;
    last : string;
  }

  let all =
    [
      {
        id = "covid";
        csv = Crisis_csv.covid;
        first = "2020-02-03";
        last = "2020-06-30";
      };
      { id = "gfc"; csv = Crisis_csv.gfc; first = "2008-08-01"; last = "2009-03-31" };
      {
        id = "rates-2022";
        csv = Crisis_csv.rates_2022;
        first = "2022-01-03";
        last = "2022-12-30";
      };
    ]

  let find id =
    match List.find all ~f:(fun w -> String.equal w.id id) with
    | Some w -> w
    | None -> invalid_argf "unknown window %S" id ()

  (* (date, close per symbol), ascending. The files are part of the program, so
     a malformed one is a build error to raise on, not a condition to report. *)
  let rows (t : t) : (string * float Symbol.Map.t) array =
    match
      String.split_lines t.csv
      |> List.filter ~f:(fun l -> not (String.is_empty l || Char.equal l.[0] '#'))
    with
    | [] -> invalid_argf "window %S is empty" t.id ()
    | header :: data ->
        let symbols =
          String.split header ~on:',' |> List.tl_exn |> List.map ~f:Symbol.of_string
        in
        List.map data ~f:(fun line ->
            match String.split line ~on:',' with
            | date :: closes ->
                ( date,
                  List.zip_exn symbols (List.map closes ~f:Float.of_string)
                  |> Symbol.Map.of_alist_exn )
            | [] -> assert false)
        |> Array.of_list
end

type t = {
  window : Window.t;
  graph : Graph.t;
  log : Recompute_log.t;
  rows : (string * float Symbol.Map.t) array;
  last : int;
  (* The row whose close the book is marked at. *)
  mutable at : int;
  mutable equity_at_close : float;
  (* The VaR in dollars as of the last close, which is the forecast the next
     session's loss is held against. *)
  mutable forecast : float option;
}

let book_symbols = List.map Synthetic_book.book ~f:(fun (s, _, _, _) -> s)
let close rows i symbol = Map.find_exn (snd rows.(i)) symbol

let index_of rows date =
  match Array.findi rows ~f:(fun _ (d, _) -> String.equal d date) with
  | Some (i, _) -> i
  | None -> invalid_argf "no session on %s" date ()

let var_notional graph =
  Option.map (Graph.value_at_risk_notional graph) ~f:Notional.to_float

let create (window : Window.t) : t =
  let rows = Window.rows window in
  let first = index_of rows window.first in
  let log = Recompute_log.create () in
  let graph =
    Graph.create ~on_compute:(Recompute_log.note log)
      ~starting_cash:Synthetic_book.starting_cash ~instruments:Synthetic_book.instruments
      ~limits:Synthetic_book.limits ~confidence:Synthetic_book.confidence
      ~return_window:Synthetic_book.return_window ()
  in
  List.iter Synthetic_book.book ~f:(fun (symbol, _, mark, qty) ->
      let price = close rows first symbol in
      Graph.set_price graph symbol (Price.of_float price);
      Graph.set_qty graph symbol
        (Qty.of_float (Float.round_nearest (mark *. qty /. price)));
      Graph.set_returns graph symbol
        (Array.init Synthetic_book.return_window ~f:(fun i ->
             let day = first - Synthetic_book.return_window + 1 + i in
             (close rows day symbol /. close rows (day - 1) symbol) -. 1.0)));
  Graph.mark_equity graph;
  Graph.stabilize graph;
  ignore (Recompute_log.drain log : (string * int) list);
  {
    window;
    graph;
    log;
    rows;
    last = index_of rows window.last;
    at = first;
    equity_at_close = Notional.to_float (Graph.equity graph);
    forecast = var_notional graph;
  }

(* ------------------------------------------------------------------------ *)
(* What the graph published, as JSON                                         *)
(* ------------------------------------------------------------------------ *)

let num x : json = if Float.is_finite x then `Float x else `Null
let opt_num = function Some x -> num x | None -> `Null
let dollars n = num (Notional.to_float n)
let opt_dollars = function Some n -> dollars n | None -> `Null
let ran log : json = `List (List.map (Recompute_log.drain log) ~f:(fun (n, _) -> `String n))

let breach_json (b : Breach.t) : json =
  let limit = Breach.limit b in
  `Assoc
    [
      ("name", `String (Limit.name limit));
      ("observed", num (Breach.observed b));
      ("threshold", num (Breach.threshold b));
      ("utilisation", num (Limits.utilisation b));
      ("breached", `Bool (Breach.breached b));
      ("text", `String (Limits.to_string b));
    ]

let state (t : t) : json =
  let s = Graph.snapshot t.graph in
  (* [snapshot] settles the graph; by here it already is, so nothing it ran
     belongs to the next event. *)
  ignore (Recompute_log.drain t.log : (string * int) list);
  let component = Graph.Snapshot.component_var_by_instrument s in
  let positions =
    List.map Synthetic_book.book ~f:(fun (symbol, sector, _, _) ->
        `Assoc
          [
            ("symbol", `String (Symbol.to_string symbol));
            ("sector", `String (Sector.to_string sector));
            ("price", num (Price.to_float (Graph.price t.graph symbol)));
            ("qty", num (Qty.to_float (Graph.qty t.graph symbol)));
            ( "exposure",
              dollars (Map.find_exn (Graph.Snapshot.exposure_by_instrument s) symbol) );
            ("weight", num (Map.find_exn (Graph.Snapshot.weights s) symbol));
            ( "component_var",
              opt_dollars (Option.bind component ~f:(fun m -> Map.find m symbol)) );
          ])
  in
  `Assoc
    [
      ("date", `String (fst t.rows.(t.at)));
      ("done", `Bool (t.at >= t.last));
      ("equity", dollars (Graph.Snapshot.equity s));
      ("gross", dollars (Graph.Snapshot.gross_exposure s));
      ("net", dollars (Graph.Snapshot.net_exposure s));
      ("var", opt_dollars (Graph.Snapshot.value_at_risk_notional s));
      ("es", opt_dollars (Graph.Snapshot.expected_shortfall_notional s));
      ("parametric", opt_num (Graph.Snapshot.parametric_var s));
      ("ewma", opt_num (Graph.Snapshot.parametric_var_ewma s));
      ("drawdown", num (Graph.Snapshot.current_drawdown s));
      ("diversification", opt_num (Graph.Snapshot.diversification_ratio s));
      ("positions", `List positions);
      ("limits", `List (List.map (Graph.Snapshot.breaches s) ~f:breach_json));
      ( "unevaluated",
        `List
          (List.map (Graph.Snapshot.unevaluated_limits s) ~f:(fun n -> `String n)) );
    ]

let topology (t : t) : json =
  let topo = Graph.topology t.graph in
  let node (n : Graph.Topology.Node.t) : json =
    `Assoc
      [
        ("name", `String n.name);
        ("family", `String (Graph.Topology.Family.to_string n.family));
        ("rank", `Int n.rank);
        ("cost", match n.cost with Some c -> `String c | None -> `Null);
      ]
  in
  `Assoc
    [
      ("nodes", `List (List.map topo.nodes ~f:node));
      ( "edges",
        `List (List.map topo.edges ~f:(fun (a, b) -> `List [ `String a; `String b ])) );
      ("named", `Int topo.counts.named);
    ]

(* ------------------------------------------------------------------------ *)
(* Commands                                                                  *)
(* ------------------------------------------------------------------------ *)

let event ~kind ?symbol ~cells t : json =
  `Assoc
    [
      ("kind", `String kind);
      ( "symbol",
        match symbol with Some s -> `String (Symbol.to_string s) | None -> `Null );
      ("cells", `List (List.map cells ~f:(fun c -> `String c)));
      ("ran", ran t.log);
    ]

let tick t symbol price : json =
  Graph.apply_tick t.graph
    { Tick.symbol; price = Price.of_float price; time = Time.epoch };
  Graph.stabilize t.graph;
  event ~kind:"tick" ~symbol ~cells:[ Graph.Node_name.Input.price symbol ] t

(* One session: six ticks to the day's closes, then the bar. The loss is held
   against the VaR as of the close before, which is the only forecast that was
   made before the loss. *)
let step (t : t) : json =
  if t.at >= t.last then invalid_arg "the replay is over";
  let day = t.at + 1 in
  (* Before a tick moves anything: a price dragged by hand is undone by the
     day's real close, so the session's P&L is measured from the close. *)
  let ticks =
    List.map book_symbols ~f:(fun symbol -> tick t symbol (close t.rows day symbol))
  in
  let equity = Notional.to_float (Graph.equity t.graph) in
  let pnl = equity -. t.equity_at_close in
  let forecast = t.forecast in
  List.iter book_symbols ~f:(fun symbol ->
      Graph.push_return t.graph symbol
        ((close t.rows day symbol /. close t.rows (day - 1) symbol) -. 1.0));
  Graph.mark_equity t.graph;
  Graph.stabilize t.graph;
  let bar =
    event ~kind:"close"
      ~cells:
        (List.map book_symbols ~f:Graph.Node_name.Input.returns
        @ [ Graph.Node_name.Input.equity_history ])
      t
  in
  t.at <- day;
  t.equity_at_close <- equity;
  t.forecast <- var_notional t.graph;
  `Assoc
    [
      ("events", `List (ticks @ [ bar ]));
      ("pnl", num pnl);
      ("forecast", opt_num forecast);
      ( "exceeded",
        `Bool (match forecast with Some v -> Float.( < ) pnl (-.v) | None -> false) );
      ("state", state t);
    ]

let symbol_exn t s =
  let symbol = Symbol.of_string s in
  if Graph.knows_symbol t.graph symbol then symbol else invalid_argf "unknown name %S" s ()

let set_price t ~symbol ~price : json =
  if not (Float.is_finite price && Float.( > ) price 0.0) then
    invalid_arg "a price must be positive";
  let event = tick t (symbol_exn t symbol) price in
  `Assoc [ ("events", `List [ event ]); ("state", state t) ]

(* The pre-trade gate, on a fork, exactly as an order meets it. *)
let order t ~symbol ~qty ~(fill : bool) : json =
  if not (Float.is_finite qty) then invalid_arg "a quantity must be a number";
  let symbol = symbol_exn t symbol in
  let price = Graph.price t.graph symbol in
  let qty = Qty.of_float qty in
  let verdict = Gate.check t.graph ~fills:[ { Gate.Fill.symbol; qty; price } ] in
  let events =
    if fill && Gate.Verdict.passed verdict then (
      Graph.apply_fill t.graph { Fill.symbol; qty; price; time = Time.epoch };
      Graph.stabilize t.graph;
      [
        event ~kind:"fill" ~symbol
          ~cells:[ Graph.Node_name.Input.qty symbol; Graph.Node_name.Input.cash ]
          t;
      ])
    else []
  in
  `Assoc
    [
      ("passed", `Bool (Gate.Verdict.passed verdict));
      ("reasons", `List (List.map (Gate.Verdict.reasons verdict) ~f:(fun r -> `String r)));
      ("gross_before", dollars verdict.gross_before);
      ("gross_after", dollars verdict.gross_after);
      ("events", `List events);
      ("state", state t);
    ]

(* The standard suite and the book's sector shocks. A scenario that shocks the
   macro factor is left out: the crisis files hold no yield series, so every
   beta would be unestimable and the row would say nothing. *)
let stress t : json =
  let needs_factor (s : Stress.Scenario.t) =
    List.exists s.shocks ~f:(function Stress.Shock.Factor _ -> true | _ -> false)
  in
  let names bs =
    `List (List.map bs ~f:(fun b -> `String (Limit.name (Breach.limit b))))
  in
  `List
    (Stress.suite_for ~graph:t.graph
    |> List.filter ~f:(fun s -> not (needs_factor s))
    |> List.map ~f:(fun scenario ->
        let o = Stress.run ~graph:t.graph ~scenario in
        `Assoc
          [
            ("name", `String scenario.name);
            ("description", `String scenario.description);
            ("pnl", dollars o.pnl);
            ("pnl_fraction", num o.pnl_fraction);
            ("var", opt_dollars (Graph.Snapshot.value_at_risk_notional o.after));
            ("new_breaches", names o.new_breaches);
            ("cleared_breaches", names o.cleared_breaches);
          ]))

(* The tick against the full recompute, timed wherever this is running. The book
   and the baseline are bench/baseline.ml's, the ones `make bench` times.
   [now_ms] is the caller's clock. A browser's is coarse, so each side runs until
   [budget_ms] has passed and reports a mean over what it ran. *)
let bench ~(now_ms : unit -> float) ~names ~budget_ms : json =
  if names < 2 || names > 400 then invalid_arg "bench: 2 to 400 names";
  (* One count across the warm-up and the timed run. Restarting it would replay
     the warm-up's prices, and a price that has not changed is cut off at its
     cell: the graph would be timed doing nothing. *)
  let count = ref 0 in
  let mean_us f =
    let f _ =
      Int.incr count;
      f !count
    in
    let started = now_ms () in
    let rec go i =
      f i;
      let elapsed = now_ms () -. started in
      if Float.( >= ) elapsed budget_ms && i >= 3 then
        (elapsed *. 1000.0 /. float_of_int i, i)
      else go (i + 1)
    in
    go 1
  in
  let log = Recompute_log.create () in
  let graph, symbols =
    Baseline.seeded_graph ~on_compute:(Recompute_log.note log) ~instrument_count:names ()
  in
  let nodes = Recompute_log.distinct log in
  Exn.protect
    ~finally:(fun () -> Graph.destroy graph)
    ~f:(fun () ->
      ignore (Recompute_log.drain log : (string * int) list);
      let tick i =
        Graph.set_price graph
          symbols.(i % Array.length symbols)
          (Price.of_float (100.0 +. (0.01 *. float_of_int (i % 97))));
        Graph.stabilize graph
      in
      (* Warm both paths before timing either: the first runs are the
         JavaScript engine compiling, not the graph ticking. *)
      ignore (mean_us tick : float * int);
      let before = Recompute_log.total log in
      let graph_us, ticks = mean_us tick in
      let per_tick =
        float_of_int (Recompute_log.total log - before) /. float_of_int ticks
      in
      let polled = Baseline.Polled.create ~instrument_count:names in
      let poll_us, polls = mean_us (fun i -> Baseline.Polled.tick polled ~i) in
      `Assoc
        [
          ("names", `Int names);
          ("nodes", `Int nodes);
          ("per_tick", num per_tick);
          ("graph_us", num graph_us);
          ("poll_us", num poll_us);
          ("ticks", `Int ticks);
          ("polls", `Int polls);
        ])
