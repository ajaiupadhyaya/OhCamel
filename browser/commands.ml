(* The engine's commands: a line of JSON in, a line of JSON out. Free of
   JavaScript so parity/ can run the same commands through the native engine.

   An exception becomes [{ "error": ... }]. The session it happened in is still
   the caller's: every command validates before it writes a cell. *)

open Core

let session : Session.t option ref = ref None

let current () =
  match !session with
  | Some s -> s
  | None -> invalid_arg "no session: send `open` first"

let dispatch ~now_ms (cmd : string) (args : Yojson.Safe.t) : Yojson.Safe.t =
  let open Yojson.Safe.Util in
  let str k = member k args |> to_string and number k = member k args |> to_number in
  match cmd with
  | "open" ->
      let window = Session.Window.find (str "window") in
      (* One graph at a time: every graph shares Incremental's one state, so an
         abandoned one would be recomputed for ever. *)
      Option.iter !session ~f:(fun s -> Ohcamel.Graph.destroy s.Session.graph);
      let s = Session.create window in
      session := Some s;
      `Assoc
        [
          ("topology", Session.topology s);
          ("sessions", `Int (s.last - s.at));
          ("state", Session.state s);
        ]
  | "step" -> Session.step (current ())
  | "price" -> Session.set_price (current ()) ~symbol:(str "symbol") ~price:(number "price")
  | "order" ->
      Session.order (current ()) ~symbol:(str "symbol") ~qty:(number "qty")
        ~fill:(member "fill" args |> to_bool)
  | "stress" -> Session.stress (current ())
  | "bench" ->
      Session.bench ~now_ms
        ~names:(member "names" args |> to_int)
        ~budget_ms:(number "budget_ms")
  | _ -> invalid_argf "unknown command %S" cmd ()

let call ~(now_ms : unit -> float) (line : string) : string =
  let reply =
    try
      let request = Yojson.Safe.from_string line in
      let open Yojson.Safe.Util in
      dispatch ~now_ms (member "cmd" request |> to_string) (member "args" request)
    with exn ->
      let message =
        match exn with Invalid_argument m -> m | exn -> Exn.to_string exn
      in
      `Assoc [ ("error", `String message) ]
  in
  Yojson.Safe.to_string reply
