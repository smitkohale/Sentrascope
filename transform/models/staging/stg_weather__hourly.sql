-- Hourly weather at Nagpur, Asia/Kolkata time. Wind direction is where the wind comes FROM.

select
    time_local as time_ist,
    date_local as date_ist,
    temperature_2m as temperature_c,
    relative_humidity_2m as relative_humidity_pct,
    precipitation as precipitation_mm,
    wind_speed_10m as wind_speed_ms,
    wind_direction_10m as wind_from_deg,
    cloud_cover as cloud_cover_pct,
    boundary_layer_height as boundary_layer_height_m,
    latitude as grid_latitude,
    longitude as grid_longitude
from {{ source('raw', 'weather_hourly') }}
where time_local is not null
