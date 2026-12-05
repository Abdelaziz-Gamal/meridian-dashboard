(function () {
  "use strict";

  function col(hex) {
    return am5.color(hex);
  }

  const FACTORY_COLORS = { F1: PALETTE.cairo, F2: PALETTE.hamburg, F3: PALETTE.istanbul };

  function makeChart(root, title) {
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none",
      layout: root.verticalLayout, paddingRight: 45
    }));
    chart.children.unshift(am5.Label.new(root, {
      text: title, fontSize: 18, fontWeight: "600",
      x: am5.p50, centerX: am5.p50, paddingBottom: 10
    }));
    chart.set("cursor", am5xy.XYCursor.new(root, { behavior: "none" }));
    return chart;
  }

  function axisTitle(root, axis, text, vertical) {
    if (vertical) {
      axis.children.unshift(am5.Label.new(root, {
        text: text, rotation: -90, y: am5.p50, centerX: am5.p50
      }));
    } else {
      axis.children.push(am5.Label.new(root, {
        text: text, x: am5.p50, centerX: am5.p50
      }));
    }
  }

  function addLegend(root, chart, data) {
    const legend = chart.children.push(am5.Legend.new(root, {
      centerX: am5.p50, x: am5.p50, marginTop: 10
    }));
    legend.data.setAll(data);
  }

  async function renderDowntimePareto(containerId, filters) {
    const rows = await fetchJSON("/api/downtime_pareto" + toQuery(filters));
    const root = mountRoot(containerId);

    let running = 0;
    const data = rows.map(function (r) {
      running += r.pct;
      return {
        cause: r.cause, hours: r.hours, type: r.type, pct: r.pct,
        cumulative: Math.min(100, Math.round(running * 10) / 10),
        fill: col(r.type === "planned" ? PALETTE.neutral : PALETTE.main)
      };
    });

    const chart = makeChart(root, "Downtime by cause (Pareto)");

    chart.children.insertIndex(1, am5.Label.new(root, {
      text: "Blue = unplanned   |   Grey = planned   |   Red line = cumulative %",
      fontSize: 12, x: am5.p50, centerX: am5.p50, paddingBottom: 10
    }));

    const x = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "cause",
      renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 })
    }));
    x.get("renderer").labels.template.setAll({
      fontSize: 11, oversizedBehavior: "wrap", maxWidth: 90, textAlign: "center"
    });
    x.data.setAll(data);

    const y = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, numberFormat: "#,###",
      renderer: am5xy.AxisRendererY.new(root, {})
    }));
    axisTitle(root, y, "Downtime (hours)", true);

    const y2 = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, max: 100, strictMinMax: true, numberFormat: "#'%'",
      renderer: am5xy.AxisRendererY.new(root, { opposite: true })
    }));
    y2.get("renderer").grid.template.set("forceHidden", true);

    const columns = chart.series.push(am5xy.ColumnSeries.new(root, {
      name: "Hours", xAxis: x, yAxis: y,
      valueYField: "hours", categoryXField: "cause",
      tooltip: am5.Tooltip.new(root, {
        labelText: "{categoryX} ({type})\n{valueY.formatNumber('#,###.0')} h = {pct}%"
      })
    }));
    columns.columns.template.setAll({
      cornerRadiusTL: 4, cornerRadiusTR: 4, templateField: "columnSettings"
    });
    columns.columns.template.adapters.add("fill", function (fill, target) {
      return target.dataItem ? target.dataItem.dataContext.fill : fill;
    });
    columns.columns.template.adapters.add("stroke", function (stroke, target) {
      return target.dataItem ? target.dataItem.dataContext.fill : stroke;
    });
    columns.data.setAll(data);

    const line = chart.series.push(am5xy.LineSeries.new(root, {
      name: "Cumulative %", xAxis: x, yAxis: y2,
      valueYField: "cumulative", categoryXField: "cause",
      stroke: col(PALETTE.highlight),
      tooltip: am5.Tooltip.new(root, { labelText: "Cumulative: {valueY}%" })
    }));
    line.strokes.template.setAll({ strokeWidth: 3 });
    line.bullets.push(function () {
      return am5.Bullet.new(root, {
        sprite: am5.Circle.new(root, { radius: 4, fill: col(PALETTE.highlight) })
      });
    });
    line.data.setAll(data);

  }

  async function renderProductMix(containerId, filters) {
    const rows = await fetchJSON("/api/product_mix" + toQuery(filters));
    const root = mountRoot(containerId);

    const data = rows.slice().sort(function (a, b) { return b.revenue - a.revenue; })
      .map(function (r) {
        return {
          label: r.product + "\nmargin " + r.margin_pct + "%",
          revenue: r.revenue, units: r.units, category: r.category,
          margin: r.margin_pct,
          fill: col(r.margin_pct < 20 ? PALETTE.highlight : PALETTE.main)
        };
      });

    const chart = makeChart(root, "Revenue by product (red = margin below 20%)");

    const y = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "label",
      renderer: am5xy.AxisRendererY.new(root, { inversed: true, minGridDistance: 20 })
    }));
    y.get("renderer").labels.template.setAll({ fontSize: 12 });
    y.data.setAll(data);

    const x = chart.xAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, numberFormat: "'$'#,###.#a",
      renderer: am5xy.AxisRendererX.new(root, {})
    }));
    axisTitle(root, x, "Revenue (USD)", false);

    const series = chart.series.push(am5xy.ColumnSeries.new(root, {
      name: "Revenue", xAxis: x, yAxis: y,
      valueXField: "revenue", categoryYField: "label",
      tooltip: am5.Tooltip.new(root, {
        labelText: "{category}\nRevenue: ${valueX.formatNumber('#,###')}\nUnits: {units.formatNumber('#,###')}\nMargin: {margin}%"
      })
    }));
    series.columns.template.setAll({ height: am5.percent(65), cornerRadiusTR: 4, cornerRadiusBR: 4 });
    series.columns.template.adapters.add("fill", function (fill, target) {
      return target.dataItem ? target.dataItem.dataContext.fill : fill;
    });
    series.columns.template.adapters.add("stroke", function (stroke, target) {
      return target.dataItem ? target.dataItem.dataContext.fill : stroke;
    });
    series.data.setAll(data);
  }

  async function renderSpeedVsDefects(containerId, filters) {
    const rows = await fetchJSON("/api/speed_vs_defects" + toQuery(filters));
    const root = mountRoot(containerId);

    const chart = makeChart(root, "Line speed vs defect rate");

    const x = chart.xAxes.push(am5xy.ValueAxis.new(root, {
      min: 0.84, max: 1.06, strictMinMax: true, numberFormat: "#.00",
      renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 50 })
    }));
    axisTitle(root, x, "Speed ratio (average speed / designed speed)", false);

    const y = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, numberFormat: "#.0",
      renderer: am5xy.AxisRendererY.new(root, {})
    }));
    axisTitle(root, y, "Defect rate (%)", true);

    const factories = [["F1", "Cairo"], ["F2", "Hamburg"], ["F3", "Istanbul"]];
    factories.forEach(function (f) {
      const color = col(FACTORY_COLORS[f[0]]);
      const series = chart.series.push(am5xy.LineSeries.new(root, {
        name: f[1], xAxis: x, yAxis: y,
        valueXField: "speed_ratio", valueYField: "defect_rate",
        stroke: color, fill: color,
        tooltip: am5.Tooltip.new(root, {
          labelText: "{line}, {month}\nspeed ratio: {valueX}\ndefect rate: {valueY}%"
        })
      }));
      series.strokes.template.set("visible", false);
      series.bullets.push(function () {
        return am5.Bullet.new(root, {
          sprite: am5.Circle.new(root, { radius: 4.5, fill: color, fillOpacity: 0.65, stroke: color })
        });
      });
      series.data.setAll(rows.filter(function (r) { return r.factory_id === f[0]; }));
    });

    addLegend(root, chart, chart.series.values);
  }

  async function renderFactoryMap(containerId, filters) {
    const rows = await fetchJSON("/api/factory_map?year=" + filters.year);
    const root = mountRoot(containerId);

    const chart = root.container.children.push(am5map.MapChart.new(root, {
      panX: "none", panY: "none", wheelY: "none",
      projection: am5map.geoMercator(),
      width: am5.percent(100), height: am5.percent(100),

      homeZoomLevel: 3.6,
      homeGeoPoint: { longitude: 21, latitude: 42 }
    }));

    const land = chart.series.push(am5map.MapPolygonSeries.new(root, {
      geoJSON: am5geodata_worldLow, exclude: ["AQ"]
    }));
    land.mapPolygons.template.setAll({ fill: col(0xe3e3e3), stroke: col(0xffffff), strokeWidth: 0.5 });

    setTimeout(function () {
      if (!chart.isDisposed()) { chart.goHome(0); }
    }, 300);

    root.container.children.push(am5.Label.new(root, {
      text: "Factories: bubble size = units produced",
      fontSize: 16, fontWeight: "600", x: am5.p50, centerX: am5.p50, y: 6,
      paddingTop: 4, paddingBottom: 4, paddingLeft: 10, paddingRight: 10,
      background: am5.RoundedRectangle.new(root, { fill: col(0xffffff), fillOpacity: 0.85 })
    }));

    const points = chart.series.push(am5map.MapPointSeries.new(root, {}));
    const biggest = Math.max.apply(null, rows.map(function (r) { return r.units; }));

    points.bullets.push(function (root, series, dataItem) {
      const d = dataItem.dataContext;
      const color = col(FACTORY_COLORS[d.factory_id]);
      const radius = 8 + 14 * Math.sqrt(d.units / biggest);
      const container = am5.Container.new(root, {});
      container.children.push(am5.Circle.new(root, {
        radius: radius, fill: color, fillOpacity: 0.75, stroke: col(0xffffff), strokeWidth: 2,
        tooltipText: "{city}, {country}\nUnits: {units.formatNumber('#,###')}\nDefect rate: {defect_rate}%"
      }));
      container.children.push(am5.Label.new(root, {
        text: d.city, centerX: am5.p50, centerY: am5.p50, fontSize: 12, fontWeight: "600",
        fill: col(0x000000), dy: radius + 10
      }));
      return am5.Bullet.new(root, { sprite: container });
    });

    points.data.setAll(rows.map(function (r) {
      return {
        geometry: { type: "Point", coordinates: [r.lon, r.lat] },
        city: r.city, country: r.country, units: r.units,
        defect_rate: r.defect_rate, factory_id: r.factory_id
      };
    }));
  }

  async function renderOutputHierarchy(containerId, filters) {
    const rows = await fetchJSON("/api/output_hierarchy?year=" + filters.year);
    const root = mountRoot(containerId);

    const byFactory = {};
    const tree = [];
    rows.forEach(function (r) {
      if (!byFactory[r.factory]) {
        byFactory[r.factory] = { name: r.factory, children: [] };
        tree.push(byFactory[r.factory]);
      }
      byFactory[r.factory].children.push({ name: r.line, value: r.units });
    });

    root.container.children.push(am5.Label.new(root, {
      text: "Output by factory and line (area = units produced)",
      fontSize: 18, fontWeight: "600", x: am5.p50, centerX: am5.p50, paddingBottom: 10
    }));

    root.container.set("layout", root.verticalLayout);
    const container = root.container;

    const series = container.children.push(am5hierarchy.Treemap.new(root, {
      singleBranchOnly: false, downDepth: 1, initialDepth: 2, topDepth: 1,
      valueField: "value", categoryField: "name", childDataField: "children",
      nodePaddingOuter: 0, nodePaddingInner: 2,
      colors: am5.ColorSet.new(root, {
        colors: [col(PALETTE.cairo), col(PALETTE.hamburg), col(PALETTE.istanbul)]
      })
    }));
    series.rectangles.template.setAll({ strokeWidth: 2, stroke: col(0xffffff) });
    series.labels.template.setAll({ fontSize: 13, fill: col(0xffffff), oversizedBehavior: "truncate" });
    series.nodes.template.set("tooltipText", "{category}: {value.formatNumber('#,###')} units");
    series.data.setAll([{ name: "All factories", children: tree }]);
    series.set("selectedDataItem", series.dataItems[0]);
  }

  window.renderDowntimePareto = renderDowntimePareto;
  window.renderProductMix = renderProductMix;
  window.renderSpeedVsDefects = renderSpeedVsDefects;
  window.renderFactoryMap = renderFactoryMap;
  window.renderOutputHierarchy = renderOutputHierarchy;
})();
