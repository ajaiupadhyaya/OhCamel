(* The browser's door to the engine: one function, [OhCamel.call], from a JSON
   command to a JSON reply (see commands.ml). In a Web Worker it answers
   messages; in anything else (Node, for the tests) the function is on the
   global object. *)

open Js_of_ocaml

let now_ms () = Js.to_float (Js.Unsafe.global##.performance##now)
let call line = Js.string (Commands.call ~now_ms (Js.to_string line))

let () =
  let g = Js.Unsafe.global in
  g##._OhCamel :=
    object%js
      method call line = call line
    end;
  (* A worker scope has [importScripts]; a page and Node do not. A message is
     [{ id, line }], and its reply carries the same id. *)
  if Js.Optdef.test g##.importScripts then
    Worker.set_onmessage (fun message ->
        Worker.post_message
          (object%js
             val id = message##.id
             val line = call message##.line
          end))
