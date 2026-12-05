/* Reweight the fixed replay panel displayed in lesson 13. */
(function () {
  "use strict";
  const lab = document.getElementById("workload-lab");
  const field = id => lab.querySelector("#" + id);
  const groups = Array.from(document.querySelectorAll("#query-panel tbody"), body =>
    Array.from(body.rows, row => ({a: Number(row.cells[1].textContent), b: Number(row.cells[2].textContent)})));
  const format = new Intl.NumberFormat("ru", {maximumFractionDigits: 4});
  const fmt = x => format.format(x);
  const signed = x => (x > 0 ? "+" : "") + fmt(x);

  // All weights are in percent. Four equiprobable IDs per class make even the
  // quarter-percent jumps exactly representable for all controls in this lab.
  function weightedRows(heavy, rotated) {
    return groups.flatMap((rows, c) => rows.map((row, i) => ({
      a: row.a,
      b: rotated ? rows[(i + 1) % rows.length].b : row.b,
      weight: (c === 0 ? 100 - heavy : heavy) / rows.length
    })));
  }

  function quantile(rows, version, level) {
    let mass = 0;
    for (const row of [...rows].sort((left, right) => left[version] - right[version])) {
      mass += row.weight;
      if (mass >= level) return row[version];
    }
    throw new RangeError("Уровень квантиля вне диапазона смеси.");
  }

  function score(b, a) {
    return b === a ? 0.5 : Number(b < a);
  }

  function render() {
    const heavyB = Number(field("heavy-b").value);
    const heavyTarget = Number(field("heavy-target").value);
    const level = Number(field("quantile-level").value);
    const rotated = field("matching").value === "cycle";
    const target = weightedRows(heavyTarget, rotated);
    const observedA = quantile(weightedRows(4, rotated), "a", level);
    const observedB = quantile(weightedRows(heavyB, rotated), "b", level);
    const targetA = quantile(target, "a", level);
    const targetB = quantile(target, "b", level);

    for (const [key, a, b] of [["observed", observedA, observedB], ["target", targetA, targetB]]) {
      field(key + "-a").textContent = fmt(a);
      field(key + "-b").textContent = fmt(b);
      field(key + "-delta").textContent = signed(b - a);
    }
    for (const [key, heavy] of [["a", 4], ["b", heavyB], ["target", heavyTarget]]) {
      const mix = field("mix-" + key);
      mix.style.setProperty("--simple", (100 - heavy) + "%");
      mix.style.setProperty("--level", level + "%");
      field("label-" + key).textContent = fmt(heavy) + "% широких · p" + level + " в классе " +
        (level <= 100 - heavy ? "узких" : "широких");
    }

    let paired = 0, independent = 0;
    for (const row of target) {
      paired += row.weight * score(row.b, row.a) / 100;
      for (const other of target) independent += row.weight * other.weight * score(row.b, other.a) / 10000;
    }
    field("paired-score").textContent = fmt(paired);
    field("independent-score").textContent = fmt(independent);
    field("paired-deltas").textContent = target.map(row => signed(row.b - row.a)).join(" · ");
    field("pair-description").textContent = rotated ?
      "Гипотетическое соответствие. Внутри каждого класса значения B сдвинуты по кругу на один ID." :
      "Наблюдаемые пары. Значения A и B относятся к одному ID из исходного журнала.";
  }

  lab.addEventListener("change", render);
  render();
}());
