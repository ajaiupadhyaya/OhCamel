(* The eight Owl functions the engine's risk path calls, in plain OCaml.

   WHY THIS EXISTS. Owl is C and BLAS underneath, and neither compiles to
   JavaScript. Everything else the browser build needs -- the graph, the limits,
   the estimators, the gate, the stress suite -- is lib/'s own source, copied in
   by browser/dune and compiled unmodified. This module takes Owl's name inside
   that build only, so those sources do not know the difference. The native
   engine never sees this file.

   WHAT IT MUST BE. The same numbers. [browser/parity/parity.mjs]
   runs the browser build and the native build over the same crisis window and
   compares every published figure. *)

module Mat = struct
  type mat = { rows : int; cols : int; data : float array }

  let zeros rows cols = { rows; cols; data = Array.make (rows * cols) 0.0 }

  let of_array data rows cols =
    if Array.length data <> rows * cols then
      invalid_arg "owl shim: of_array: wrong length";
    { rows; cols; data = Array.copy data }

  let init_2d rows cols f =
    { rows; cols; data = Array.init (rows * cols) (fun i -> f (i / cols) (i mod cols)) }

  let shape m = (m.rows, m.cols)
  let get m i j = m.data.((i * m.cols) + j)
  let set m i j v = m.data.((i * m.cols) + j) <- v
  let transpose m = init_2d m.cols m.rows (fun i j -> get m j i)

  (* The graph's hot path at 400 names. Rows of [b] are walked in order and the
     arrays are held in locals, which a JavaScript engine compiles to a plain
     loop over floats. In bounds by the shape check above the loops. *)
  let dot a b =
    if a.cols <> b.rows then invalid_arg "owl shim: dot: shapes do not match";
    let n = a.cols and p = b.cols in
    let ad = a.data and bd = b.data in
    let out = Array.make (a.rows * p) 0.0 in
    for i = 0 to a.rows - 1 do
      if p = 1 then begin
        let sum = ref 0.0 in
        for k = 0 to n - 1 do
          sum := !sum +. (Array.unsafe_get ad ((i * n) + k) *. Array.unsafe_get bd k)
        done;
        out.(i) <- !sum
      end
      else
        for k = 0 to n - 1 do
          let aik = Array.unsafe_get ad ((i * n) + k) in
          for j = 0 to p - 1 do
            let at = (i * p) + j in
            Array.unsafe_set out at
              (Array.unsafe_get out at +. (aik *. Array.unsafe_get bd ((k * p) + j)))
          done
        done
    done;
    { rows = a.rows; cols = p; data = out }
end

module Stats = struct
  (* Not reachable from here: only the options nodes read these two, and the
     replayed book holds no options. Refused rather than approximated, because
     js_of_ocaml's [erfc] is good to about 1e-7 and Owl's is good to 1e-16. *)
  let gaussian_pdf _ ~mu:_ ~sigma:_ : float =
    invalid_arg "owl shim: options are not part of the browser build"

  let gaussian_cdf = gaussian_pdf

  (* Wichura's AS 241 (PPND16), accurate to about 1 part in 1e16. *)
  let gaussian_ppf p ~mu ~sigma =
    let horner coefficients x =
      Array.fold_left (fun acc k -> (acc *. x) +. k) 0.0 coefficients
    in
    if p <= 0.0 then neg_infinity
    else if p >= 1.0 then infinity
    else
      let q = p -. 0.5 in
      let z =
        if Float.abs q <= 0.425 then
          let r = 0.180625 -. (q *. q) in
          q
          *. horner
               [|
                 2.5090809287301226727e+3;
                 3.3430575583588128105e+4;
                 6.7265770927008700853e+4;
                 4.5921953931549871457e+4;
                 1.3731693765509461125e+4;
                 1.9715909503065514427e+3;
                 1.3314166789178437745e+2;
                 3.3871328727963666080e+0;
               |]
               r
          /. horner
               [|
                 5.2264952788528545610e+3;
                 2.8729085735721942674e+4;
                 3.9307895800092710610e+4;
                 2.1213794301586595867e+4;
                 5.3941960214247511077e+3;
                 6.8718700749205790830e+2;
                 4.2313330701600911252e+1;
                 1.0;
               |]
               r
        else
          let r = sqrt (-.log (if q < 0.0 then p else 1.0 -. p)) in
          let x =
            if r <= 5.0 then
              let r = r -. 1.6 in
              horner
                [|
                  7.74545014278341407640e-4;
                  2.27238449892691845833e-2;
                  2.41780725177450611770e-1;
                  1.27045825245236838258e+0;
                  3.64784832476320460504e+0;
                  5.76949722146069140550e+0;
                  4.63033784615654529590e+0;
                  1.42343711074968357734e+0;
                |]
                r
              /. horner
                   [|
                     1.05075007164441684324e-9;
                     5.47593808499534494600e-4;
                     1.51986665636164571966e-2;
                     1.48103976427480074590e-1;
                     6.89767334985100004550e-1;
                     1.67638483018380384940e+0;
                     2.05319162663775882187e+0;
                     1.0;
                   |]
                   r
            else
              let r = r -. 5.0 in
              horner
                [|
                  2.01033439929228813265e-7;
                  2.71155556874348757815e-5;
                  1.24266094738807843860e-3;
                  2.65321895265761230930e-2;
                  2.96560571828504891230e-1;
                  1.78482653991729133580e+0;
                  5.46378491116411436990e+0;
                  6.65790464350110377720e+0;
                |]
                r
              /. horner
                   [|
                     2.04426310338993978564e-15;
                     1.42151175831644588870e-7;
                     1.84631831751005468180e-5;
                     7.86869131145613259100e-4;
                     1.48753612908506148525e-2;
                     1.36929880922735805310e-1;
                     5.99832206555887937690e-1;
                     1.0;
                   |]
                   r
          in
          if q < 0.0 then -.x else x
      in
      mu +. (sigma *. z)
end
