/* Quantile effect curves and fixed-sample simultaneous DKW bounds. No DOM. */
(function (root) {
  "use strict";
  const stats = root.CourseStats || (typeof require === "function" ? require("./statistics.js") : null);
  function sortedSample(values) {
    if (!Array.isArray(values) || !values.length || !values.every(Number.isFinite)) {
      throw new RangeError("Expected a nonempty finite sample");
    }
    return values.every((x, i) => !i || values[i - 1] <= x) ? values : values.slice().sort((a, b) => a - b);
  }
  function dkwRadius(n, alpha) {
    if (!Number.isInteger(n) || n < 1 || !(alpha > 0 && alpha < 1)) {
      throw new RangeError("Expected n >= 1 and family error alpha in (0, 1)");
    }
    // Each group receives alpha/2, hence log(4/alpha).
    return Math.sqrt(Math.log(4 / alpha) / (2 * n));
  }
  function quantileSorted(sorted, p) {
    if (!Number.isFinite(p)) throw new RangeError("Expected finite probability level");
    if (p <= 0) return -Infinity;
    if (p > 1) return Infinity;
    let rank = Math.min(sorted.length, Math.ceil(p * sorted.length));
    // Compare the ECDF levels directly: multiplication can round n*(j/n)
    // slightly above j and incorrectly select the next rank.
    while (rank > 1 && (rank - 1) / sorted.length >= p) rank--;
    while (rank < sorted.length && rank / sorted.length < p) rank++;
    return sorted[rank - 1];
  }
  function quantileBand(sorted, p, epsilon) {
    return {lower: quantileSorted(sorted, p - epsilon), upper: quantileSorted(sorted, p + epsilon)};
  }
  function effectAt(a, b, p, epsilonA, epsilonB, metric) {
    const qa = quantileSorted(a, p), qb = quantileSorted(b, p);
    const ba = quantileBand(a, p, epsilonA), bb = quantileBand(b, p, epsilonB);
    if (metric === "shift") {
      return {p, qa, qb, estimate: qb - qa, lower: bb.lower - ba.upper, upper: bb.upper - ba.lower};
    }
    if (metric !== "ratio") throw new RangeError("Expected shift or ratio");
    // Positive support is checked in analyse. If a lower quantile bound is
    // nonpositive, positivity still supplies a valid zero lower ratio bound.
    return {p, qa, qb, estimate: qb / qa,
      lower: Math.max(0, bb.lower) / ba.upper,
      upper: ba.lower > 0 ? bb.upper / ba.lower : Infinity};
  }
  function cellUpper(a, b, left, right, epsilonA, epsilonB, metric) {
    // For EVERY p in [left,right], Q_B(p) <= U_B(right),
    // Q_A(p) >= L_A(left). This checks intervals, not just plotted points.
    const lowerA = quantileBand(a, left, epsilonA).lower;
    const upperB = quantileBand(b, right, epsilonB).upper;
    return metric === "shift" ? upperB - lowerA : lowerA > 0 ? upperB / lowerA : Infinity;
  }
  function populationQuantile(group, p, scenario) {
    if (!(p >= 0 && p < 1) || !["none", "tail", "crossing"].includes(scenario) ||
        !["a", "b"].includes(group)) throw new RangeError("Unknown population model");
    const base = 20 / Math.sqrt(1 - p);
    if (group === "a" || scenario === "none") return base;
    return scenario === "tail" ? 20 / Math.pow(1 - p, 0.35) : 1.3 * base - 15;
  }
  function drawSamples(n, scenario, seed) {
    if (!Number.isInteger(n) || n < 2 || n > 100000 ||
        !Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      throw new RangeError("Expected n in 2..100000 and a uint32 seed");
    }
    populationQuantile("b", 0.5, scenario);
    const rng = stats.mulberry32(seed), a = [], b = [], halfStep = 0.5 / 4294967296;
    for (let i = 0; i < n; i++) {
      a.push(populationQuantile("a", rng() + halfStep, scenario));
      b.push(populationQuantile("b", rng() + halfStep, scenario));
    }
    a.sort((x, y) => x - y); b.sort((x, y) => x - y);
    return {a, b, n, scenario, seed};
  }
  function analyse(valuesA, valuesB, options = {}) {
    const a = sortedSample(valuesA), b = sortedSample(valuesB);
    const {alpha = 0.05, p0 = 0.90, p1 = 0.99, metric = "shift", minimum = 5, cells = 200} = options;
    if (!(p0 > 0 && p0 < p1 && p1 < 1) || !["shift", "ratio"].includes(metric) ||
        !Number.isFinite(minimum) || minimum < 0 || (metric === "ratio" && minimum >= 1) ||
        !Number.isInteger(cells) || cells < 1 || cells > 10000) {
      throw new RangeError("Invalid effect-curve settings");
    }
    if (metric === "ratio" && (!(a[0] > 0) || !(b[0] > 0))) {
      throw new RangeError("Ratio bounds here require strictly positive observations");
    }
    const epsilonA = dkwRadius(a.length, alpha), epsilonB = dkwRadius(b.length, alpha);
    const threshold = metric === "shift" ? -minimum : 1 - minimum, neutral = metric === "shift" ? 0 : 1;
    let worstUpper = -Infinity, maxLower = -Infinity, worstCell = null, regressionAt = null;
    const curve = [];
    for (let i = 0; i <= cells; i++) {
      const p = i === cells ? p1 : p0 + (p1 - p0) * i / cells;
      const point = effectAt(a, b, p, epsilonA, epsilonB, metric);
      curve.push(point);
      if (point.lower > maxLower) { maxLower = point.lower; regressionAt = p; }
      if (i) {
        const left = curve[i - 1].p;
        const upper = cellUpper(a, b, left, p, epsilonA, epsilonB, metric);
        if (upper > worstUpper) { worstUpper = upper; worstCell = {left, right: p}; }
      }
    }
    const decision = worstUpper <= threshold ? "improvement" : maxLower > neutral ? "regression" : "inconclusive";
    return {alpha, p0, p1, metric, minimum, cells, threshold, neutral, epsilonA, epsilonB,
      worstUpper, worstCell, maxLower, regressionAt, decision, curve,
      rows: [0.5, 0.75, 0.9, 0.95, 0.99].map(p => effectAt(a, b, p, epsilonA, epsilonB, metric))};
  }
  const api = Object.freeze({dkwRadius, quantileSorted, quantileBand, effectAt, cellUpper, populationQuantile, drawSamples, analyse});
  root.CourseEffect = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof globalThis !== "undefined" ? globalThis : this));
