import os
import re
import sqlite3
from datetime import datetime, timezone

from flask import Flask, jsonify, render_template, request

app = Flask(__name__)
DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.db")

DAILY = """FROM daily_production d
           JOIN production_lines l ON d.line_id = l.line_id"""
EVENTS = """FROM downtime_events e
            JOIN production_lines l ON e.line_id = l.line_id
            JOIN downtime_causes c ON e.cause_id = c.cause_id"""

FACTORY = "(? = 'ALL' OR l.factory_id = ?)"
YEAR_D = "(? = 'ALL' OR substr(d.date, 1, 4) = ?)"
YEAR_E = "(? = 'ALL' OR substr(e.date, 1, 4) = ?)"

def run(sql, args=()):

    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    rows = [dict(r) for r in con.execute(sql, args).fetchall()]
    con.close()
    return rows

def month_ts(month):

    year, mon = month.split("-")
    return int(datetime(int(year), int(mon), 1, tzinfo=timezone.utc).timestamp() * 1000)

def get_filters():
    factory = request.args.get("factory", "ALL")
    year = request.args.get("year", "ALL")
    if factory not in ("ALL", "F1", "F2", "F3"):
        raise ValueError("factory must be ALL, F1, F2 or F3")
    if year not in ("ALL", "2024", "2025"):
        raise ValueError("year must be ALL, 2024 or 2025")
    return factory, year

@app.errorhandler(ValueError)
def bad_request(error):
    return jsonify(error=str(error)), 400

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/filters")
def filters():
    return jsonify({
        "factories": [{"id": f["factory_id"], "name": f["city"]}
                      for f in run("SELECT factory_id, city FROM factories ORDER BY factory_id")],
        "years": [2024, 2025],
        "products": [p["product_name"]
                     for p in run("SELECT product_name FROM products ORDER BY product_id")],
    })

@app.route("/api/output_by_month")
def output_by_month():
    factory, _ = get_filters()
    rows = run("SELECT substr(d.date, 1, 7) AS month, SUM(d.produced_units) AS units "
               + DAILY + " WHERE " + FACTORY + " GROUP BY month ORDER BY month",
               (factory, factory))
    targets = run("SELECT month, SUM(target_units) AS target FROM monthly_targets "
                  "WHERE (? = 'ALL' OR factory_id = ?) GROUP BY month", (factory, factory))
    target_of = {t["month"]: t["target"] for t in targets}
    return jsonify([{"month": r["month"], "ts": month_ts(r["month"]), "units": r["units"],
                     "target": target_of.get(r["month"], 0)} for r in rows])

@app.route("/api/output_by_factory")
def output_by_factory():
    rows = run("SELECT f.factory_id, f.city AS factory, "
               "CAST(substr(d.date, 1, 4) AS INTEGER) AS year, SUM(d.produced_units) AS units "
               + DAILY + " JOIN factories f ON l.factory_id = f.factory_id "
               "GROUP BY f.factory_id, year ORDER BY f.factory_id, year")
    return jsonify(rows)

@app.route("/api/defect_rate_trend")
def defect_rate_trend():
    names = {f["factory_id"]: f["city"].lower()
             for f in run("SELECT factory_id, city FROM factories")}
    rows = run("SELECT substr(d.date, 1, 7) AS month, l.factory_id, "
               "ROUND(100.0 * SUM(d.defective_units) / SUM(d.produced_units), 2) AS rate "
               + DAILY + " GROUP BY month, l.factory_id ORDER BY month")
    table = {}
    for r in rows:
        table.setdefault(r["month"], {})[names[r["factory_id"]]] = r["rate"]
    return jsonify([{"month": m, "ts": month_ts(m), **table[m]} for m in sorted(table)])

@app.route("/api/downtime_by_cause_month")
def downtime_by_cause_month():
    factory, year = get_filters()
    months = run("SELECT DISTINCT substr(date, 1, 7) AS month FROM daily_production "
                 "WHERE (? = 'ALL' OR substr(date, 1, 4) = ?) ORDER BY month", (year, year))

    keys = {c["cause_name"]: c["cause_name"].lower().replace(" ", "_")
            for c in run("SELECT cause_name FROM downtime_causes ORDER BY cause_name")}
    table = {m["month"]: {k: 0 for k in keys.values()} for m in months}

    rows = run("SELECT substr(e.date, 1, 7) AS month, c.cause_name, "
               "SUM(e.duration_hours) AS hours " + EVENTS
               + " WHERE " + FACTORY + " AND " + YEAR_E + " GROUP BY month, c.cause_name",
               (factory, factory, year, year))
    for r in rows:
        table[r["month"]][keys[r["cause_name"]]] = round(r["hours"], 1)
    return jsonify([{"month": m, "ts": month_ts(m), **table[m]} for m in sorted(table)])

@app.route("/api/target_vs_actual")
def target_vs_actual():
    month = request.args.get("month", "2025-12")
    if not re.fullmatch(r"\d{4}-\d{2}", month):
        raise ValueError("month must look like 2025-06")
    rows = run("SELECT f.factory_id, f.city AS factory, "
               "(SELECT SUM(d.produced_units) FROM daily_production d "
               "  JOIN production_lines l ON d.line_id = l.line_id "
               "  WHERE l.factory_id = f.factory_id AND substr(d.date, 1, 7) = ?) AS actual, "
               "(SELECT t.target_units FROM monthly_targets t "
               "  WHERE t.factory_id = f.factory_id AND t.month = ?) AS target "
               "FROM factories f ORDER BY f.factory_id", (month, month))
    return jsonify([{"factory_id": r["factory_id"], "factory": r["factory"],
                     "actual": r["actual"] or 0, "target": r["target"] or 0} for r in rows])

@app.route("/api/downtime_pareto")
def downtime_pareto():
    factory, year = get_filters()
    rows = run("SELECT c.cause_name AS cause, c.type, SUM(e.duration_hours) AS hours "
               + EVENTS + " WHERE " + FACTORY + " AND " + YEAR_E
               + " GROUP BY c.cause_id ORDER BY hours DESC", (factory, factory, year, year))
    total = sum(r["hours"] for r in rows)
    return jsonify([{"cause": r["cause"], "type": r["type"], "hours": round(r["hours"], 1),
                     "pct": round(100 * r["hours"] / total, 1)} for r in rows])

@app.route("/api/product_mix")
def product_mix():
    factory, year = get_filters()
    rows = run("SELECT p.product_name AS product, p.category, SUM(d.produced_units) AS units, "
               "SUM(d.produced_units * p.unit_price) AS revenue, "
               "ROUND(100.0 * (p.unit_price - p.unit_cost) / p.unit_price, 1) AS margin_pct "
               + DAILY + " JOIN products p ON l.product_id = p.product_id "
               "WHERE " + FACTORY + " AND " + YEAR_D + " GROUP BY p.product_id "
               "ORDER BY p.product_id", (factory, factory, year, year))
    for r in rows:
        r["revenue"] = round(r["revenue"])
    return jsonify(rows)

@app.route("/api/speed_vs_defects")
def speed_vs_defects():
    factory, _ = get_filters()
    rows = run("SELECT l.line_name AS line, l.factory_id, substr(d.date, 1, 7) AS month, "
               "AVG(d.avg_speed / l.designed_speed) AS speed_ratio, "
               "100.0 * SUM(d.defective_units) / SUM(d.produced_units) AS defect_rate, "
               "SUM(d.produced_units) AS units "
               + DAILY + " WHERE d.avg_speed IS NOT NULL AND " + FACTORY
               + " GROUP BY l.line_id, month ORDER BY l.line_id, month", (factory, factory))
    for r in rows:
        r["speed_ratio"] = round(r["speed_ratio"], 3)
        r["defect_rate"] = round(r["defect_rate"], 2)
    return jsonify(rows)

@app.route("/api/factory_map")
def factory_map():
    _, year = get_filters()
    rows = run("SELECT f.factory_id, f.city, f.country, f.latitude AS lat, f.longitude AS lon, "
               "SUM(d.produced_units) AS units, "
               "100.0 * SUM(d.defective_units) / SUM(d.produced_units) AS defect_rate "
               "FROM factories f "
               "JOIN production_lines l ON l.factory_id = f.factory_id "
               "JOIN daily_production d ON d.line_id = l.line_id "
               "WHERE (? = 'ALL' OR substr(d.date, 1, 4) = ?) "
               "GROUP BY f.factory_id ORDER BY f.factory_id", (year, year))
    for r in rows:
        r["defect_rate"] = round(r["defect_rate"], 2)
    return jsonify(rows)

@app.route("/api/output_hierarchy")
def output_hierarchy():
    _, year = get_filters()
    rows = run("SELECT f.city AS factory, l.line_name AS line, SUM(d.produced_units) AS units "
               + DAILY + " JOIN factories f ON l.factory_id = f.factory_id "
               "WHERE " + YEAR_D + " GROUP BY l.line_id ORDER BY l.line_id", (year, year))
    return jsonify(rows)

if __name__ == "__main__":
    app.run(debug=True)
