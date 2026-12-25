(* Commands on stdin, replies on stdout, one per line. *)
let () =
  let now_ms () = Stdlib.Sys.time () *. 1000.0 in
  Core.In_channel.iter_lines Core.In_channel.stdin ~f:(fun line ->
      Stdlib.print_endline (Commands.call ~now_ms line))
