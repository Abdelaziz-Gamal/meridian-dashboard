const filters = { factory: "ALL", year: "ALL" };

const charts = [
  ["renderOutputByMonth", "chart-output-month"],
  ["renderOutputByFactory", "chart-output-factory"],
  ["renderDefectTrend", "chart-defect-trend"],
  ["renderDowntimeByCause", "chart-downtime-cause"],
  ["renderTargetVsActual", "chart-target-actual"],
  ["renderDowntimePareto", "chart-pareto"],
  ["renderProductMix", "chart-product-mix"],
  ["renderSpeedVsDefects", "chart-speed-defects"],
  ["renderFactoryMap", "chart-map"],
  ["renderOutputHierarchy", "chart-hierarchy"],
];

function drawAll() {
  for (const [name, id] of charts) {

    if (typeof window[name] !== "function") {
      continue;
    }
    Promise.resolve(window[name](id, filters)).catch(function (error) {
      console.error(name + " failed:", error);
    });
  }
}

function fillSelect(id, options) {
  const select = document.getElementById(id);
  if (!select) {
    return;
  }
  select.innerHTML = "";
  for (const [value, label] of options) {
    select.add(new Option(label, value));
  }
}

async function start() {
  const options = await fetchJSON("/api/filters");

  fillSelect("filter-factory", [["ALL", "All factories"]].concat(
    options.factories.map(function (f) { return [f.id, f.name]; })));
  fillSelect("filter-year", [["ALL", "All years"]].concat(
    options.years.map(function (y) { return [String(y), String(y)]; })));

  const factorySelect = document.getElementById("filter-factory");
  const yearSelect = document.getElementById("filter-year");
  if (factorySelect) {
    factorySelect.addEventListener("change", function () {
      filters.factory = factorySelect.value;
      drawAll();
    });
  }
  if (yearSelect) {
    yearSelect.addEventListener("change", function () {
      filters.year = yearSelect.value;
      drawAll();
    });
  }

  drawAll();
}

document.addEventListener("DOMContentLoaded", function () {
  start().catch(function (error) {
    console.error("could not start the dashboard:", error);
  });
});
