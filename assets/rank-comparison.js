/* Small-sample rank comparisons. The second group receives the wins. */
(function (root) {
  "use strict";

  function pairScore(b, a) {
    if (b === a) return 0.5;
    return Number(b > a);
  }

  function midranks(values) {
    const order = values.map((value, index) => ({value, index}))
      .sort((left, right) => left.value - right.value);
    const ranks = new Array(values.length);
    let first = 0;
    while (first < order.length) {
      let end = first + 1;
      while (end < order.length && order[end].value === order[first].value) end++;
      const rank = (first + 1 + end) / 2;
      for (let i = first; i < end; i++) ranks[order[i].index] = rank;
      first = end;
    }
    return ranks;
  }

  function exactComparison(a, b) {
    for (const group of [a, b]) {
      if (!Array.isArray(group) || group.length < 1 || group.length > 8 ||
          !group.every(Number.isFinite)) {
        throw new RangeError("Для перебора нужны от 1 до 8 конечных чисел в каждой группе.");
      }
    }
    const matrix = b.map(value => a.map(other => pairScore(value, other)));
    const u = matrix.flat().reduce((sum, score) => sum + score, 0);
    const ranks = midranks(a.concat(b));
    const n = b.length;
    const offset = n * (n + 1) / 2;
    const histogram = new Map();

    // Each subset of n observation indices is one equally weighted assignment.
    function countAssignments(start, remaining, rankSum) {
      if (remaining === 0) {
        const score = rankSum - offset;
        histogram.set(score, (histogram.get(score) || 0) + 1);
        return;
      }
      for (let i = start; i <= ranks.length - remaining; i++) {
        countAssignments(i + 1, remaining - 1, rankSum + ranks[i]);
      }
    }
    countAssignments(0, n, 0);
    const distribution = [...histogram.entries()].sort((left, right) => left[0] - right[0]);
    let total = 0;
    let tail = 0;
    for (const [score, count] of distribution) {
      total += count;
      if (score >= u) tail += count;
    }
    return {matrix, u, theta: u / (a.length * n), rankSumB: ranks.slice(a.length).reduce((sum, rank) => sum + rank, 0),
      distribution, total, tail, p: tail / total};
  }

  const api = {exactComparison};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CourseRanks = api;
}(globalThis));
