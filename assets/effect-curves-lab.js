/* Offline controls and SVG for quantile effects. Statistical logic is separate. */
(function () {
  "use strict";
  const lab = document.querySelector("[data-effect-lab]");
  if (!lab) return;
  const engine = CourseEffect, byId = id => lab.querySelector("#" + id);
  const status = lab.querySelector("[data-effect-status]"), result = lab.querySelector("[data-effect-result]");
  const chart = lab.querySelector("[data-effect-chart]"), rows = lab.querySelector("[data-effect-rows]");
  const ns = "http://www.w3.org/2000/svg";
  let samples = null;
  const fmt = x => Number.isFinite(x) ? x.toLocaleString("ru-RU", {maximumFractionDigits: 2}) : x > 0 ? "+∞" : "−∞";
  const percent = x => (100 * x).toFixed(2).replace(".", ",") + "%";
  function node(tag, attrs, text) {
    const element = document.createElementNS(ns, tag);
    Object.entries(attrs || {}).forEach(([key, value]) => element.setAttribute(key, value));
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function renderChart(data) {
    chart.replaceChildren();
    const left = 62, right = 738, top = 34, bottom = 292;
    const truth = data.curve.map(point => {
      const qa = engine.populationQuantile("a", point.p, samples.scenario);
      const qb = engine.populationQuantile("b", point.p, samples.scenario);
      return data.metric === "shift" ? qb - qa : qb / qa;
    });
    const showTruth = byId("effect-truth").checked;
    const central = [data.neutral, data.threshold].concat(data.curve.map(p => p.estimate), showTruth ? truth : []);
    let low = Math.min.apply(null, central), high = Math.max.apply(null, central);
    const padding = Math.max(data.metric === "shift" ? 5 : 0.05, (high - low) * 0.35);
    low -= padding; high += padding;
    const x = p => left + (p - data.p0) / (data.p1 - data.p0) * (right - left);
    const y = value => bottom - (Math.max(low, Math.min(high, value)) - low) / (high - low) * (bottom - top);
    const linePath = (points, value) => points.map((point, i) => (i ? "L" : "M") + x(point.p).toFixed(2) + "," + y(value(point, i)).toFixed(2)).join(" ");
    for (let i = 0; i <= 4; i++) {
      const value = low + (high - low) * i / 4, py = y(value);
      chart.append(node("line", {x1: left, x2: right, y1: py, y2: py, class: "gridline"}));
      chart.append(node("text", {x: left - 10, y: py + 4, "text-anchor": "end"}, fmt(value)));
    }
    // The fill is a cellwise envelope, so it covers the entire p interval.
    // At cell boundaries the separate cells may over-cover conservatively.
    const envelope = [];
    for (let i = 1; i < data.curve.length; i++) {
      const a = data.curve[i - 1], b = data.curve[i];
      const boundA = engine.quantileBand(samples.a, b.p, data.epsilonA);
      const boundB = engine.quantileBand(samples.b, a.p, data.epsilonB);
      const lower = data.metric === "shift" ? boundB.lower - boundA.upper :
        Math.max(0, boundB.lower) / boundA.upper;
      const upper = engine.cellUpper(samples.a, samples.b, a.p, b.p, data.epsilonA, data.epsilonB, data.metric);
      envelope.push({left: x(a.p), right: x(b.p), lower: y(lower), upper: y(upper)});
    }
    const polygon = envelope.map(cell => cell.left.toFixed(2) + "," + cell.upper.toFixed(2) + " " + cell.right.toFixed(2) + "," + cell.upper.toFixed(2))
      .concat(envelope.slice().reverse().map(cell => cell.right.toFixed(2) + "," + cell.lower.toFixed(2) + " " + cell.left.toFixed(2) + "," + cell.lower.toFixed(2))).join(" ");
    chart.append(node("polygon", {points: polygon, fill: "#dfe6ee", stroke: "none"}));
    chart.append(node("line", {x1: left, x2: right, y1: y(data.neutral), y2: y(data.neutral), stroke: "#8d9895"}));
    chart.append(node("line", {x1: left, x2: right, y1: y(data.threshold), y2: y(data.threshold), stroke: "#aa4d2d", "stroke-width": 1.5, "stroke-dasharray": "6 5"}));
    if (showTruth) chart.append(node("path", {d: linePath(data.curve, (_, i) => truth[i]), fill: "none", stroke: "#176459", "stroke-width": 2, "stroke-dasharray": "4 4"}));
    // Type 1 is a step function; show sampled points without interpolating a
    // proof from the connecting line. The envelope calculation is independent.
    chart.append(node("path", {d: linePath(data.curve, point => point.estimate), fill: "none", stroke: "#45678c", "stroke-width": 2.5}));
    for (let i = 0; i <= 4; i++) {
      const p = data.p0 + (data.p1 - data.p0) * i / 4;
      chart.append(node("text", {x: x(p), y: bottom + 23, "text-anchor": "middle"}, percent(p)));
    }
    chart.append(node("text", {x: left, y: 18}, data.metric === "shift" ? "Δ(p), ms · меньше — лучше" : "R(p) · меньше — лучше"));
    chart.append(node("text", {x: (left + right) / 2, y: 340, "text-anchor": "middle"}, "Уровень квантиля p"));
    if (data.curve.some(point => !Number.isFinite(point.upper))) {
      chart.append(node("text", {x: right - 4, y: top + 16, "text-anchor": "end"}, "↑ +∞"));
    }
    if (data.curve.some(point => point.lower === -Infinity)) {
      chart.append(node("text", {x: right - 4, y: bottom - 8, "text-anchor": "end"}, "↓ −∞"));
    }
  }
  function refresh() {
    if (!samples) return;
    const metric = byId("effect-metric").value;
    const thresholdInput = byId(metric === "shift" ? "effect-ms" : "effect-pct");
    lab.querySelector("[data-effect-ms-control]").hidden = metric !== "shift";
    lab.querySelector("[data-effect-pct-control]").hidden = metric !== "ratio";
    const minimum = Number(thresholdInput.value) / (metric === "ratio" ? 100 : 1);
    try {
      if (!thresholdInput.value.trim()) throw new RangeError("Задай практический порог.");
      const data = engine.analyse(samples.a, samples.b, {metric, minimum,
        p0: Number(byId("effect-p0").value), p1: Number(byId("effect-p1").value)});
      thresholdInput.setAttribute("aria-invalid", "false");
      const pending = Number(byId("effect-n").value) !== samples.n ||
        byId("effect-scenario").value !== samples.scenario || Number(byId("effect-seed").value) !== samples.seed;
      status.textContent = "В каждой группе n=" + samples.n + "; seed=" + samples.seed +
        ". ε_A=ε_B=" + data.epsilonA.toFixed(5) + ". Совместный охват: не менее 95% при фиксированном n и i.i.d. внутри групп." +
        (pending ? " Новые параметры выборок ещё не применены; нажми «Построить выборки»." : "");
      const criterion = metric === "shift" ? "Δ(p) ≤ " + fmt(data.threshold) + " ms" : "R(p) ≤ " + fmt(data.threshold);
      result.dataset.decision = data.decision;
      const interval = "p ∈ [" + percent(data.p0) + "; " + percent(data.p1) + "]";
      const upper = " Максимум верхних границ по 200 подынтервалам: " + fmt(data.worstUpper) + (metric === "shift" ? " ms." : ".");
      result.textContent = (data.decision === "improvement" ? "Заданный критерий подтверждён на всём " + interval + ": " + criterion + "." :
        data.decision === "regression" ? "Подтверждена деградация хотя бы в одной точке выбранного участка: p=" + percent(data.regressionAt) + "." :
          "Данных недостаточно, чтобы подтвердить " + criterion + " на всём " + interval + ". Это не доказательство отсутствия выигрыша.") + upper;
      rows.replaceChildren();
      for (const point of data.rows) {
        const tr = document.createElement("tr");
        const values = ["p" + Math.round(point.p * 100), fmt(point.qa), fmt(point.qb), fmt(point.estimate),
          "[" + fmt(point.lower) + "; " + fmt(point.upper) + "]"];
        values.forEach(value => { const td = document.createElement("td"); td.textContent = value; tr.append(td); });
        rows.append(tr);
      }
      lab.querySelector("[data-effect-estimate-heading]").textContent = metric === "shift" ? "Δ̂, ms" : "R̂";
      renderChart(data);
    } catch (error) {
      result.dataset.decision = "invalid";
      result.textContent = "Проверь настройки: требуется 0 < начало < конец < 1; порог неотрицательный, для процентов — меньше 100%.";
      chart.replaceChildren(); rows.replaceChildren();
    }
  }
  function generate() {
    const input = byId("effect-seed"), seed = Number(input.value);
    try {
      if (!input.value.trim()) throw new RangeError("Empty seed");
      samples = engine.drawSamples(Number(byId("effect-n").value), byId("effect-scenario").value, seed);
      input.setAttribute("aria-invalid", "false");
      refresh();
    } catch (error) {
      input.setAttribute("aria-invalid", "true");
      status.textContent = "Seed должен быть целым числом от 0 до 4294967295.";
    }
  }
  lab.querySelector("[data-effect-generate]").addEventListener("click", generate);
  for (const id of ["effect-n", "effect-scenario", "effect-seed"]) {
    byId(id).addEventListener("change", () => {
      status.textContent = "Параметры выборок изменены. Нажми «Построить выборки»; пока показан предыдущий расчёт.";
    });
  }
  for (const id of ["effect-metric", "effect-ms", "effect-pct", "effect-p0", "effect-p1", "effect-truth"]) {
    byId(id).addEventListener("change", refresh);
  }
  generate();
}());
