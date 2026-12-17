"""Arrow schemas for the raw Parquet files. Timestamps are naive UTC unless named *_local."""

import pyarrow as pa

FIRMS = pa.schema(
    [
        ("source", pa.string()),
        ("latitude", pa.float64()),
        ("longitude", pa.float64()),
        ("acq_date", pa.date32()),  # UTC date of the satellite pass
        ("acq_time", pa.string()),  # UTC time, HHMM
        ("satellite", pa.string()),
        ("instrument", pa.string()),
        ("confidence", pa.string()),
        ("version", pa.string()),
        ("bright_ti4", pa.float64()),
        ("bright_ti5", pa.float64()),
        ("frp", pa.float64()),  # fire radiative power, MW
        ("daynight", pa.string()),
        ("scan", pa.float64()),
        ("track", pa.float64()),
        # Standard processing only: 0 vegetation fire, 1 volcano, 2 other static land source, 3 offshore.
        ("fire_type", pa.int64()),
        ("ingested_at", pa.timestamp("us")),
    ]
)

OPENAQ_LOCATIONS = pa.schema(
    [
        ("location_id", pa.int64()),
        ("location_name", pa.string()),
        ("locality", pa.string()),
        ("latitude", pa.float64()),
        ("longitude", pa.float64()),
        ("provider", pa.string()),
        ("is_monitor", pa.bool_()),
        ("sensor_id", pa.int64()),
        ("parameter", pa.string()),
        ("units", pa.string()),
        ("datetime_first", pa.timestamp("us")),
        ("datetime_last", pa.timestamp("us")),
        ("ingested_at", pa.timestamp("us")),
    ]
)

OPENAQ_HOURS = pa.schema(
    [
        ("location_id", pa.int64()),
        ("sensor_id", pa.int64()),
        ("parameter", pa.string()),
        ("units", pa.string()),
        ("hour_start", pa.timestamp("us")),  # UTC, start of the averaging hour
        ("hour_date", pa.date32()),  # UTC date of hour_start (file partition key)
        ("value", pa.float64()),
        ("observed_count", pa.int64()),
        ("expected_count", pa.int64()),
        ("percent_complete", pa.float64()),
        ("ingested_at", pa.timestamp("us")),
    ]
)

WEATHER_HOURLY = pa.schema(
    [
        ("time_local", pa.timestamp("us")),  # Asia/Kolkata wall-clock time
        ("date_local", pa.date32()),  # file partition key
        ("temperature_2m", pa.float64()),  # °C
        ("relative_humidity_2m", pa.float64()),  # %
        ("precipitation", pa.float64()),  # mm in the hour
        ("wind_speed_10m", pa.float64()),  # m/s
        ("wind_direction_10m", pa.float64()),  # degrees, direction the wind comes FROM
        ("cloud_cover", pa.float64()),  # % of the sky
        ("boundary_layer_height", pa.float64()),  # m above ground
        ("latitude", pa.float64()),  # grid point actually used by Open-Meteo
        ("longitude", pa.float64()),
        ("ingested_at", pa.timestamp("us")),
    ]
)
