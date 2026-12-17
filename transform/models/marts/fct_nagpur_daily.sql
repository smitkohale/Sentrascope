-- One row per IST date: Nagpur's particulate levels, its weather, and fires around it.
-- Every date from the first to the last date of any source gets a row, so gaps show up as
-- NULLs instead of missing rows. NULL always means "unknown", never zero.

with air as (
    select
        date_ist,
        round(avg(daily_mean_ugm3) filter (where parameter = 'pm25'), 1) as pm25_mean_ugm3,
        count(daily_mean_ugm3) filter (where parameter = 'pm25') as pm25_stations,
        round(avg(daily_mean_ugm3) filter (where parameter = 'pm10'), 1) as pm10_mean_ugm3,
        count(daily_mean_ugm3) filter (where parameter = 'pm10') as pm10_stations
    from {{ ref('int_air__station_daily') }}
    group by date_ist
),

-- An IST date runs from 18:30 UTC the day before to 18:30 UTC on the day, so its fire
-- counts are only known once both of those UTC days have been fetched.
fire_coverage as (
    select today.acq_date_utc as date_ist
    from {{ ref('stg_firms__coverage') }} as today
    inner join {{ ref('stg_firms__coverage') }} as yesterday
        on yesterday.acq_date_utc = today.acq_date_utc - 1
),

fires as (
    select
        date_ist,
        count(*) filter (where not is_likely_static and distance_band_km = '0-100') as fires_0_100km,
        count(*) filter (where not is_likely_static and distance_band_km = '100-300') as fires_100_300km,
        count(*) filter (where not is_likely_static and distance_band_km = '300-500') as fires_300_500km,
        count(*) filter (where not is_likely_static and is_upwind) as fires_upwind_500km,
        count(*) filter (where not is_likely_static and is_downwind) as fires_downwind_500km,
        round(sum(frp_mw) filter (where not is_likely_static), 1) as frp_sum_500km_mw,
        count(*) filter (where is_likely_static) as static_detections_excluded
    from {{ ref('fct_fire_detections') }}
    where is_confident
    group by date_ist
),

weather as (
    select * from {{ ref('int_weather__daily') }}
),

bounds as (
    select min(date_ist) as first_day, max(date_ist) as last_day
    from (
        select date_ist from air
        union all
        select date_ist from weather
        union all
        select date_ist from fire_coverage
    )
),

spine as (
    select cast(unnest(generate_series(first_day::timestamp, last_day::timestamp, interval 1 day)) as date)
        as date_ist
    from bounds
    where first_day is not null
)

select
    spine.date_ist,

    air.pm25_mean_ugm3,
    coalesce(air.pm25_stations, 0) as pm25_stations,
    air.pm10_mean_ugm3,
    coalesce(air.pm10_stations, 0) as pm10_stations,

    case when weather.is_complete then weather.temperature_mean_c end as temperature_mean_c,
    case when weather.is_complete then weather.temperature_min_c end as temperature_min_c,
    case when weather.is_complete then weather.temperature_max_c end as temperature_max_c,
    case when weather.is_complete then weather.relative_humidity_mean_pct end as relative_humidity_mean_pct,
    case when weather.is_complete then weather.precipitation_mm end as precipitation_mm,
    case when weather.is_complete then weather.wind_speed_mean_ms end as wind_speed_mean_ms,
    case when weather.is_complete then weather.wind_from_deg end as wind_from_deg,
    case when weather.is_complete then weather.wind_steadiness end as wind_steadiness,
    case when weather.is_complete then weather.cloud_cover_mean_pct end as cloud_cover_mean_pct,
    case when weather.is_complete then weather.boundary_layer_height_mean_m end as boundary_layer_height_mean_m,
    case when weather.is_complete then weather.boundary_layer_height_max_m end as boundary_layer_height_max_m,

    fire_coverage.date_ist is not null as fires_known,
    case when fire_coverage.date_ist is not null then coalesce(fires.fires_0_100km, 0) end as fires_0_100km,
    case when fire_coverage.date_ist is not null then coalesce(fires.fires_100_300km, 0) end as fires_100_300km,
    case when fire_coverage.date_ist is not null then coalesce(fires.fires_300_500km, 0) end as fires_300_500km,
    case
        when fire_coverage.date_ist is not null and weather.is_complete
            then coalesce(fires.fires_upwind_500km, 0)
    end as fires_upwind_500km,
    case
        when fire_coverage.date_ist is not null and weather.is_complete
            then coalesce(fires.fires_downwind_500km, 0)
    end as fires_downwind_500km,
    case when fire_coverage.date_ist is not null then coalesce(fires.frp_sum_500km_mw, 0) end as frp_sum_500km_mw,
    case
        when fire_coverage.date_ist is not null then coalesce(fires.static_detections_excluded, 0)
    end as static_detections_excluded
from spine
left join air on spine.date_ist = air.date_ist
left join weather on spine.date_ist = weather.date_ist
left join fire_coverage on spine.date_ist = fire_coverage.date_ist
left join fires on spine.date_ist = fires.date_ist
