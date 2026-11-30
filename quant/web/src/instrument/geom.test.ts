import { describe, expect, it } from "vitest";
import { extent, niceStep, placeLabels, scale, webOf } from "./geom";

const fmt = (v: number) => String(v);

describe("niceStep", () => {
  it("is 1, 2, 2.5 or 5 times a power of ten and gives at most the asked number of ticks", () => {
    for (const [span, most] of [[1, 5], [0.037, 7], [240, 4], [9, 9]] as const) {
      const step = niceStep(span, most);
      expect(span / step).toBeLessThanOrEqual(most);
      const lead = step / 10 ** Math.floor(Math.log10(step));
      expect([1, 2, 2.5, 5].some((s) => Math.abs(lead - s) < 1e-9)).toBe(true);
    }
  });
  it("does not divide by a zero or negative span", () => {
    expect(niceStep(0, 5)).toBe(1);
    expect(niceStep(-3, 5)).toBe(1);
  });
});

describe("extent", () => {
  it("ignores what is not finite", () => {
    expect(extent([3, NaN, -1, Infinity])).toEqual([-1, 3]);
  });
  it("is null when nothing is finite", () => {
    expect(extent([])).toBeNull();
    expect(extent([NaN])).toBeNull();
  });
});

describe("scale", () => {
  it("maps the padded extent onto the pixel range, linear", () => {
    const X = scale([0, 10], { label: "", fmt }, 100, 300);
    expect(X.domain).toEqual([-1, 11]);
    expect(X(-1)).toBeCloseTo(100);
    expect(X(11)).toBeCloseTo(300);
    expect(X(5)).toBeCloseTo(200);
  });
  it("keeps zero in the domain and among the ticks when asked", () => {
    const Y = scale([0.01, 0.03], { label: "", fmt, zero: true }, 400, 0);
    expect(Y.domain[0]).toBeLessThanOrEqual(0);
    expect(Y.ticks).toContain(0);
  });
  it("honours a forced domain without padding", () => {
    const X = scale([2, 3], { label: "", fmt, domain: [0, 10] }, 0, 100);
    expect(X.domain).toEqual([0, 10]);
    expect(X(5)).toBeCloseTo(50);
  });
  it("is logarithmic when asked, with ticks inside the domain", () => {
    const X = scale([0.05, 0.8], { label: "", fmt, log: true }, 0, 100);
    expect(X(0.2) - X(0.1)).toBeCloseTo(X(0.4) - X(0.2));
    for (const t of X.ticks) {
      expect(t).toBeGreaterThan(X.domain[0]);
      expect(t).toBeLessThan(X.domain[1]);
    }
  });
  it("does not throw or return NaN on no data or a single value", () => {
    expect(Number.isFinite(scale([], { label: "", fmt }, 0, 100)(0.5))).toBe(true);
    expect(Number.isFinite(scale([7], { label: "", fmt }, 0, 100)(7))).toBe(true);
    expect(Number.isFinite(scale([0, -1], { label: "", fmt, log: true }, 0, 100)(1))).toBe(true);
  });
});

describe("placeLabels", () => {
  const bounds = { l: 0, r: 400, t: 0, b: 300 };
  it("puts a lone label to the right of its point", () => {
    const out = placeLabels([{ id: "a", x: 100, y: 100, chars: 3, rank: 2 }], bounds);
    expect(out.get("a")).toMatchObject({ anchor: "start", x: 109 });
  });
  it("never lets two placed labels overlap", () => {
    const asks = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, x: 100 + i * 3, y: 100 + i * 2, chars: 4, rank: 2 }));
    const out = placeLabels(asks, bounds);
    const boxes = [...out.values()].map((p) => {
      const w = 4 * 6.6 + 4;
      const x0 = p.anchor === "start" ? p.x : p.anchor === "end" ? p.x - w : p.x - w / 2;
      return [x0, p.y - 10, x0 + w, p.y + 2];
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]).toBe(false);
      }
  });
  it("leaves out a crowded label of low rank but always places the selection and its web", () => {
    const crowd = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, x: 200 + (i % 6) * 4, y: 150 + Math.floor(i / 6) * 4, chars: 5, rank: 2 }));
    const out = placeLabels([...crowd, { id: "sel", x: 210, y: 158, chars: 5, rank: 0 }, { id: "web", x: 212, y: 160, chars: 9, rank: 1 }], bounds);
    expect(out.has("sel")).toBe(true);
    expect(out.has("web")).toBe(true);
    expect(out.size).toBeLessThan(32);
  });
  it("keeps labels inside the bounds", () => {
    const out = placeLabels([{ id: "edge", x: 396, y: 100, chars: 6, rank: 2 }], bounds);
    expect(out.get("edge")?.anchor).not.toBe("start");
  });
});

describe("webOf", () => {
  const links = [
    { a: "A", b: "B", v: 0.9 },
    { a: "C", b: "A", v: -0.4 },
    { a: "B", b: "C", v: 0.1 },
  ];
  it("is what the selection is tied to, either way round, with the link's value", () => {
    expect([...webOf(links, "A")]).toEqual([["B", 0.9], ["C", -0.4]]);
  });
  it("is empty with nothing selected or an unknown id", () => {
    expect(webOf(links, null).size).toBe(0);
    expect(webOf(links, "Z").size).toBe(0);
  });
});
