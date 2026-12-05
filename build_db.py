import os
import sqlite3
import pandas as pd

RAW = "raw_data"
DB = "data.db"

SCHEMA = """
CREATE TABLE factories (
    factory_id   TEXT PRIMARY KEY,
    factory_name TEXT NOT NULL,
    city         TEXT NOT NULL,
    country      TEXT NOT NULL,
    latitude     REAL,
    longitude    REAL,
    opened_year  INTEGER
);

CREATE TABLE products (
    product_id   TEXT PRIMARY KEY,
    product_name TEXT NOT NULL,
    category     TEXT NOT NULL,
    unit_cost    REAL,
    unit_price   REAL
);

CREATE TABLE production_lines (
    line_id        TEXT PRIMARY KEY,
    factory_id     TEXT NOT NULL REFERENCES factories(factory_id),
    product_id     TEXT NOT NULL REFERENCES products(product_id),
    line_name      TEXT NOT NULL,
    designed_speed REAL
);

CREATE TABLE downtime_causes (
    cause_id   TEXT PRIMARY KEY,
    cause_name TEXT NOT NULL,
    type       TEXT NOT NULL
);

CREATE TABLE daily_production (
    date            TEXT NOT NULL,
    line_id         TEXT NOT NULL REFERENCES production_lines(line_id),
    planned_units   INTEGER,
    produced_units  INTEGER,
    defective_units INTEGER,
    runtime_hours   REAL,
    downtime_hours  REAL,
    avg_speed       REAL,
    PRIMARY KEY (date, line_id)
);

CREATE TABLE downtime_events (
    event_id       TEXT PRIMARY KEY,
    date           TEXT NOT NULL,
    line_id        TEXT NOT NULL REFERENCES production_lines(line_id),
    cause_id       TEXT NOT NULL REFERENCES downtime_causes(cause_id),
    duration_hours REAL
);

CREATE TABLE monthly_targets (
    factory_id         TEXT NOT NULL REFERENCES factories(factory_id),
    month              TEXT NOT NULL,
    target_units       INTEGER,
    target_defect_rate REAL,
    PRIMARY KEY (factory_id, month)
);
"""

def read(name):

    return pd.read_csv(os.path.join(RAW, name), dtype=str, keep_default_na=False)

def fix_date(text):

    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%b %d, %Y"):
        try:
            return pd.to_datetime(text, format=fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None

def numbers(df, columns):
    for col in columns:
        df[col] = pd.to_numeric(df[col], errors="coerce")

def main():

    factories = read("factories.csv")

    factories["city"] = factories["city"].str.strip().str.split().str[0].str.title()
    numbers(factories, ["latitude", "longitude", "opened_year"])
    city_of = dict(zip(factories["factory_id"], factories["city"]))

    products = read("products.csv")
    products["category"] = products["category"].str.strip().str.title()
    numbers(products, ["unit_cost", "unit_price"])

    lines = read("production_lines.csv")
    numbers(lines, ["designed_speed_units_per_hour"])
    lines = lines.rename(columns={"designed_speed_units_per_hour": "designed_speed"})

    lines["line_name"] = [
        city_of[f] + " Line " + n.strip()[-1]
        for f, n in zip(lines["factory_id"], lines["line_name"])
    ]

    causes = read("downtime_causes.csv")
    causes["type"] = causes["type"].str.strip().str.lower()

    daily = read("daily_production.csv")
    start = len(daily)
    daily = daily.drop_duplicates()
    print("daily: removed", start - len(daily), "duplicate rows")

    daily["date"] = daily["date"].map(fix_date)
    numbers(daily, ["planned_units", "produced_units", "defective_units",
                    "runtime_hours", "downtime_hours", "avg_speed_units_per_hour"])
    daily = daily.rename(columns={"avg_speed_units_per_hour": "avg_speed"})

    before = len(daily)
    daily = daily[daily["line_id"].isin(lines["line_id"])]
    print("daily: removed", before - len(daily), "rows with a line that doesn't exist")

    before = len(daily)
    daily = daily[(daily["produced_units"] >= 0) &
                  (daily["defective_units"] <= daily["produced_units"])]
    print("daily: removed", before - len(daily), "rows with impossible numbers")

    daily = daily.drop_duplicates(subset=["date", "line_id"])

    print("daily: left", daily["runtime_hours"].isna().sum(), "empty runtime_hours and",
          daily["avg_speed"].isna().sum(), "empty avg_speed as NULL")
    for col in ["planned_units", "produced_units", "defective_units"]:
        daily[col] = daily[col].astype(int)

    events = read("downtime_events.csv")
    events["date"] = events["date"].map(fix_date)
    numbers(events, ["duration_hours"])
    before = len(events)
    events = events[events["line_id"].isin(lines["line_id"]) &
                    events["cause_id"].isin(causes["cause_id"])]
    print("events: removed", before - len(events), "rows with a line or cause that doesn't exist")

    targets = read("monthly_targets.csv")
    targets["target_units"] = targets["target_units"].str.replace(",", "").astype(int)
    numbers(targets, ["target_defect_rate"])

    if os.path.exists(DB):
        os.remove(DB)
    con = sqlite3.connect(DB)
    con.execute("PRAGMA foreign_keys = ON")
    con.executescript(SCHEMA)

    tables = [
        ("factories", factories), ("products", products), ("production_lines", lines),
        ("downtime_causes", causes), ("daily_production", daily),
        ("downtime_events", events), ("monthly_targets", targets),
    ]
    for name, df in tables:
        df.to_sql(name, con, if_exists="append", index=False)
    con.commit()

    print("\nrows in the database:")
    for name, df in tables:
        n = con.execute("SELECT COUNT(*) FROM " + name).fetchone()[0]
        print(" ", name, n)
    con.close()

if __name__ == "__main__":
    main()
