-- Daily weather at Nagpur. Wind direction is averaged as a vector (u, v components), since
-- an arithmetic mean of 350° and 10° would wrongly give 180°. Steadiness is the length of
-- the mean wind vector divided by the mean speed: 1 means the wind held one direction all
-- day, near 0 means it swung around and the daily direction says little.

with components as (
    select
        date_ist,
        temperature_c,
        relative_humidity_pct,
        precipitation_mm,
        wind_speed_ms,
        cloud_cover_pct,
        boundary_layer_height_m,
        -wind_speed_ms * sin(radians(wind_from_deg)) as u_ms,
        -wind_speed_ms * cos(radians(wind_from_deg)) as v_ms
    from {{ ref('stg_weather__hourly') }}
),

daily as (
    select
        date_ist,
        count(temperature_c) as hours_reported,
        avg(temperature_c) as temperature_mean_c,
        min(temperature_c) as temperature_min_c,
        max(temperature_c) as temperature_max_c,
        avg(relative_humidity_pct) as relative_humidity_mean_pct,
        sum(precipitation_mm) as precipitation_mm,
        avg(wind_speed_ms) as wind_speed_mean_ms,
        avg(cloud_cover_pct) as cloud_cover_mean_pct,
        avg(boundary_layer_height_m) as boundary_layer_height_mean_m,
        max(boundary_layer_height_m) as boundary_layer_height_max_m,
        avg(u_ms) as u_mean_ms,
        avg(v_ms) as v_mean_ms
    from components
    group by date_ist
)

select
    date_ist,
    hours_reported,
    hours_reported >= {{ var('min_valid_hours_weather') }} as is_complete,
    round(temperature_mean_c, 1) as temperature_mean_c,
    round(temperature_min_c, 1) as temperature_min_c,
    round(temperature_max_c, 1) as temperature_max_c,
    round(relative_humidity_mean_pct, 1) as relative_humidity_mean_pct,
    round(precipitation_mm, 1) as precipitation_mm,
    round(wind_speed_mean_ms, 2) as wind_speed_mean_ms,
    round(cloud_cover_mean_pct, 1) as cloud_cover_mean_pct,
    round(boundary_layer_height_mean_m) as boundary_layer_height_mean_m,
    round(boundary_layer_height_max_m) as boundary_layer_height_max_m,
    -- Round before taking the modulus so a direction of 359.99999 comes out as 0, not 360.
    (round(degrees(atan2(-u_mean_ms, -v_mean_ms)), 1) + 360) % 360 as wind_from_deg,
    case
        when wind_speed_mean_ms > 0
            then round(sqrt(u_mean_ms * u_mean_ms + v_mean_ms * v_mean_ms) / wind_speed_mean_ms, 2)
    end as wind_steadiness
from daily
