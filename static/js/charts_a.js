(function () {
  "use strict";

  function col(hex) {
    return am5.color(hex);
  }

  function makeChart(root, title) {
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none",
      layout: root.verticalLayout,
      paddingRight: 45
    }));
    chart.children.unshift(am5.Label.new(root, {
      text: title, fontSize: 18, fontWeight: "600",
      x: am5.p50, centerX: am5.p50, paddingBottom: 10
    }));
    chart.set("cursor", am5xy.XYCursor.new(root, { behavior: "none" }));
    return chart;
  }

  function monthAxis(root, chart) {
    const axis = chart.xAxes.push(am5xy.DateAxis.new(root, {
      baseInterval: { timeUnit: "month", count: 1 },
      renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 55 }),
      tooltipDateFormat: "MMM yyyy",
      tooltip: am5.Tooltip.new(root, {})
    }));
    axis.children.push(am5.Label.new(root, {
      text: "Month", x: am5.p50, centerX: am5.p50
    }));
    return axis;
  }

  function numberAxis(root, chart, title, format) {
    const axis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0,
      numberFormat: format || "#,###",
      renderer: am5xy.AxisRendererY.new(root, {})
    }));
    axis.children.unshift(am5.Label.new(root, {
      text: title, rotation: -90, y: am5.p50, centerX: am5.p50
    }));
    return axis;
  }

  function addLegend(root, chart) {
    const legend = chart.children.push(am5.Legend.new(root, {
      centerX: am5.p50, x: am5.p50, marginTop: 10
    }));
    legend.data.setAll(chart.series.values);
  }

  function addLine(root, chart, x, y, name, field, color, tip, dashed, data) {
    const series = chart.series.push(am5xy.LineSeries.new(root, {
      name: name, xAxis: x, yAxis: y,
      valueXField: "ts", valueYField: field,
      stroke: color, fill: color,
      tooltip: am5.Tooltip.new(root, { labelText: tip })
    }));
    series.strokes.template.setAll({ strokeWidth: 3 });
    if (dashed) {
      series.strokes.template.set("strokeDasharray", [8, 5]);
    }
    series.bullets.push(function () {
      return am5.Bullet.new(root, {
        sprite: am5.Circle.new(root, { radius: 3, fill: color })
      });
    });
    series.data.setAll(data);
  }

  async function renderOutputByMonth(containerId, filters) {
    const data = await fetchJSON("/api/output_by_month" + toQuery(filters));
    const root = mountRoot(containerId);

    const chart = makeChart(root, "Monthly output vs target");
    const x = monthAxis(root, chart);
    const y = numberAxis(root, chart, "Units produced");

    addLine(root, chart, x, y, "Produced units", "units", col(PALETTE.main),
      "{name}: {valueY.formatNumber('#,###')}", false, data);
    addLine(root, chart, x, y, "Target", "target", col(PALETTE.neutral),
      "{name}: {valueY.formatNumber('#,###')}", true, data);

    addLegend(root, chart);
  }

  async function renderOutputByFactory(containerId, filters) {
    const rows = await fetchJSON("/api/output_by_factory" + toQuery(filters));
    const root = mountRoot(containerId);

    const byFactory = {};
    const years = [];
    rows.forEach(function (r) {
      if (!byFactory[r.factory]) {
        byFactory[r.factory] = { factory: r.factory };
      }
      byFactory[r.factory]["y" + r.year] = r.units;
      if (years.indexOf(r.year) === -1) {
        years.push(r.year);
      }
    });
    years.sort();
    const data = Object.keys(byFactory).map(function (name) {
      return byFactory[name];
    });

    const chart = makeChart(root, "Total output by factory and year");
    const x = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "factory",
      renderer: am5xy.AxisRendererX.new(root, {
        minGridDistance: 30, cellStartLocation: 0.15, cellEndLocation: 0.85
      })
    }));
    x.data.setAll(data);
    x.children.push(am5.Label.new(root, {
      text: "Factory", x: am5.p50, centerX: am5.p50
    }));
    const y = numberAxis(root, chart, "Units produced");

    const yearColors = [col(PALETTE.neutral), col(PALETTE.main)];
    years.forEach(function (year, i) {
      const series = chart.series.push(am5xy.ColumnSeries.new(root, {
        name: String(year), xAxis: x, yAxis: y,
        valueYField: "y" + year, categoryXField: "factory",
        fill: yearColors[i % yearColors.length],
        stroke: yearColors[i % yearColors.length],
        tooltip: am5.Tooltip.new(root, {
          labelText: "{name}, {categoryX}: {valueY.formatNumber('#,###')}"
        })
      }));
      series.columns.template.setAll({ cornerRadiusTL: 4, cornerRadiusTR: 4 });
      series.data.setAll(data);
    });

    addLegend(root, chart);
  }

  async function renderDefectTrend(containerId, filters) {
    const data = await fetchJSON("/api/defect_rate_trend" + toQuery(filters));
    const root = mountRoot(containerId);

    const chart = makeChart(root, "Defect rate by factory");
    const x = monthAxis(root, chart);
    const y = numberAxis(root, chart, "Defect rate (%)", "#.0");

    const tip = "{name}: {valueY.formatNumber('#.00')}%";
    addLine(root, chart, x, y, "Cairo", "cairo", col(PALETTE.cairo), tip, false, data);
    addLine(root, chart, x, y, "Hamburg", "hamburg", col(PALETTE.hamburg), tip, false, data);
    addLine(root, chart, x, y, "Istanbul", "istanbul", col(PALETTE.istanbul), tip, false, data);

    addLegend(root, chart);
  }

  async function renderDowntimeByCause(containerId, filters) {
    const data = await fetchJSON("/api/downtime_by_cause_month" + toQuery(filters));
    const root = mountRoot(containerId);

    const chart = makeChart(root, "Downtime hours by cause");
    const x = monthAxis(root, chart);
    const y = numberAxis(root, chart, "Downtime (hours)");

    const causes = [
      ["machine_failure", "Machine Failure", col(PALETTE.highlight)],
      ["material_shortage", "Material Shortage", col(PALETTE.main)],
      ["power_outage", "Power Outage", col(PALETTE.neutral)],
      ["operator_shortage", "Operator Shortage", col(PALETTE.cairo)],
      ["quality_hold", "Quality Hold", col(0xcc79a7)],
      ["changeover", "Changeover", col(PALETTE.istanbul)],
      ["scheduled_maintenance", "Scheduled Maintenance", col(0xf0e442)]
    ];

    causes.forEach(function (c) {
      const series = chart.series.push(am5xy.ColumnSeries.new(root, {
        name: c[1], stacked: true, xAxis: x, yAxis: y,
        valueXField: "ts", valueYField: c[0],
        fill: c[2], stroke: c[2],
        tooltip: am5.Tooltip.new(root, {
          labelText: "{name}: {valueY.formatNumber('#,###.0')} h"
        })
      }));
      series.columns.template.setAll({ width: am5.percent(80) });
      series.data.setAll(data);
    });

    addLegend(root, chart);
  }

  async function renderTargetVsActual(containerId, filters) {
    const month = (filters.year === "ALL" ? "2025" : filters.year) + "-12";
    let rows = await fetchJSON("/api/target_vs_actual?month=" + month);
    if (filters.factory !== "ALL") {
      rows = rows.filter(function (r) { return r.factory_id === filters.factory; });
    }
    const root = mountRoot(containerId);

    let biggest = 0;
    const data = rows.map(function (r) {
      const pct = r.target > 0 ? (r.actual / r.target) * 100 : 0;
      biggest = Math.max(biggest, r.actual, r.target);
      return {
        label: r.factory + "\n" + pct.toFixed(0) + "% of target",
        actual: r.actual,
        target: r.target,
        actualText: r.actual.toLocaleString("en-US"),
        targetText: r.target.toLocaleString("en-US")
      };
    });

    const chart = makeChart(root, "Actual vs target by factory (December " + month.slice(0, 4) + ")");
    chart.children.insertIndex(1, am5.Label.new(root, {
      text: "Bar = actual units   |   Red tick = target",
      fontSize: 12, x: am5.p50, centerX: am5.p50, paddingBottom: 10
    }));

    const y = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "label",
      renderer: am5xy.AxisRendererY.new(root, { inversed: true, minGridDistance: 20 })
    }));
    y.data.setAll(data);

    const x = chart.xAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, max: biggest * 1.15, strictMinMax: true,
      numberFormat: "#,###",
      renderer: am5xy.AxisRendererX.new(root, {})
    }));
    x.children.push(am5.Label.new(root, {
      text: "Units produced", x: am5.p50, centerX: am5.p50
    }));

    const actual = chart.series.push(am5xy.ColumnSeries.new(root, {
      name: "Actual", xAxis: x, yAxis: y, clustered: false,
      valueXField: "actual", categoryYField: "label",
      fill: col(PALETTE.main), stroke: col(PALETTE.main),
      tooltip: am5.Tooltip.new(root, {
        labelText: "Actual: {actualText}\nTarget: {targetText}"
      })
    }));
    actual.columns.template.setAll({ height: am5.percent(40) });
    actual.data.setAll(data);

    const target = chart.series.push(am5xy.ColumnSeries.new(root, {
      name: "Target", xAxis: x, yAxis: y, clustered: false,
      valueXField: "target", categoryYField: "label"
    }));
    target.columns.template.setAll({
      height: am5.percent(70), fillOpacity: 0, strokeOpacity: 0
    });
    target.bullets.push(function () {
      return am5.Bullet.new(root, {
        locationX: 1,
        sprite: am5.Rectangle.new(root, {
          width: 4, height: 44, centerX: am5.p50, centerY: am5.p50,
          fill: col(PALETTE.highlight)
        })
      });
    });
    target.data.setAll(data);
  }

  window.renderOutputByMonth = renderOutputByMonth;
  window.renderOutputByFactory = renderOutputByFactory;
  window.renderDefectTrend = renderDefectTrend;
  window.renderDowntimeByCause = renderDowntimeByCause;
  window.renderTargetVsActual = renderTargetVsActual;
})();
