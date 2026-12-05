(function () {
  "use strict";
  const lab = document.getElementById("rank-lab");
  const field = id => lab.querySelector("#" + id);
  const preset = field("rank-preset");
  const inputA = field("group-a"), inputB = field("group-b");
  const coding = field("rank-code");
  const formatter = new Intl.NumberFormat("ru", {maximumFractionDigits: 4});
  const format = value => formatter.format(value);
  const cases = {
    small: [[2, 3, 3], [3, 4, 5]],
    median: [[3, 3, 3, 3, 3], [3, 3, 3, 5, 5]],
    spread: [[3, 3, 3, 3, 3], [1, 1, 3, 5, 5]],
    coding: [[3, 3, 3, 3, 3], [1, 1, 1, 4, 5]]
  };

  function readGroup(input) {
    const raw = input.value.trim();
    const categories = raw.split(/[\s,;]+/u);
    if (categories.length > 8 || categories.some(item => !/^[1-5]$/.test(item))) {
      throw new RangeError("Введите от 1 до 8 оценок от 1 до 5 в группе " + input.dataset.group + ".");
    }
    return categories.map(Number);
  }

  function drawMatrix(a, b, matrix) {
    const table = field("rank-matrix");
    table.replaceChildren();
    table.createCaption().textContent = "Очки B в каждой паре. Строки — оценки B, столбцы — оценки A.";
    const header = table.createTHead().insertRow();
    for (const label of ["B / A", ...a]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [index, scores] of matrix.entries()) {
      const row = body.insertRow();
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = b[index];
      row.append(label);
      for (const score of scores) {
        const cell = row.insertCell();
        cell.dataset.score = score;
        cell.textContent = format(score);
      }
    }
  }

  function render() {
    const status = field("rank-status");
    const output = field("rank-output");
    let a, b;
    try {
      a = readGroup(inputA);
      b = readGroup(inputB);
    } catch (error) {
      output.hidden = true;
      status.textContent = error.message;
      return;
    }
    const encode = v => v === 5 ? Number(coding.value) : v;
    const codesA = a.map(encode), codesB = b.map(encode);
    const result = CourseRanks.exactComparison(codesA, codesB);
    const delta = CourseStats.mean(codesB) - CourseStats.mean(codesA);
    drawMatrix(a, b, result.matrix);
    field("rank-summary").textContent = "Сумма рангов B = " + format(result.rankSumB) + " · U = " + format(result.u) + " из " + a.length * b.length +
      " · θ̂ = " + format(result.theta);
    field("rank-mean").textContent = "Разность средних кодов (B − A) " + format(delta) + ".";
    field("rank-tail").textContent = "Одностороннее p-value = " + result.tail + " / " +
      result.total + " ≈ " + format(result.p) + ".";
    const rows = field("rank-counts");
    rows.replaceChildren();
    for (const [score, count] of result.distribution) {
      const row = rows.insertRow();
      for (const value of [format(score), count, score >= result.u ? "Да" : "Нет"]) {
        row.insertCell().textContent = value;
      }
    }
    status.textContent = "";
    output.hidden = false;
  }

  function loadPreset() {
    const [a, b] = cases[preset.value];
    inputA.value = a.join(" ");
    inputB.value = b.join(" ");
    coding.value = "5";
    render();
  }
  preset.addEventListener("change", loadPreset);
  for (const input of [inputA, inputB]) input.addEventListener("input", () => {
    preset.value = "custom";
    render();
  });
  coding.addEventListener("change", render);
  loadPreset();
}());
