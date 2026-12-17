-- Fire detections within max_fire_distance_km of Nagpur, with their distance, bearing and
-- distance band, and whether each lay upwind of the city that day (its bearing within
-- upwind_half_angle_deg of the direction the day's mean wind came from) or downwind
-- (within the same angle of the direction the wind blew towards). Downwind fires are a
-- placebo: their smoke shouldn't reach Nagpur, so they shouldn't predict its PM2.5.

with located as (
    select
        *,
        {{ haversine_km(var('nagpur_lat'), var('nagpur_lon'), 'latitude', 'longitude') }} as distance_km_raw,
        {{ bearing_deg(var('nagpur_lat'), var('nagpur_lon'), 'latitude', 'longitude') }} as bearing_deg_raw
    from {{ ref('stg_firms__detections') }}
),

nearby as (
    select *
    from located
    where distance_km_raw <= {{ var('max_fire_distance_km') }}
)

select
    n.detection_id,
    n.date_ist,
    n.acquired_at_utc,
    n.latitude,
    n.longitude,
    round(n.distance_km_raw, 1) as distance_km,
    round(n.bearing_deg_raw, 1) as bearing_from_nagpur_deg,
    case
        when n.distance_km_raw < 100 then '0-100'
        when n.distance_km_raw < 300 then '100-300'
        else '300-500'
    end as distance_band_km,
    n.frp_mw,
    n.confidence,
    -- VIIRS confidence is l(ow), n(ominal) or h(igh); low-confidence detections are dropped
    -- from the daily counts, as is common practice.
    coalesce(lower(substr(n.confidence, 1, 1)) in ('n', 'h'), false) as is_confident,
    s.cell_x is not null as is_likely_static,
    w.wind_from_deg,
    case
        when w.is_complete and w.wind_from_deg is not null
            then {{ angle_diff_deg('n.bearing_deg_raw', 'w.wind_from_deg') }} <= {{ var('upwind_half_angle_deg') }}
    end as is_upwind,
    case
        when w.is_complete and w.wind_from_deg is not null
            then {{ angle_diff_deg('n.bearing_deg_raw', '(w.wind_from_deg + 180) % 360') }}
                <= {{ var('upwind_half_angle_deg') }}
    end as is_downwind,
    n.daynight,
    n.satellite,
    n.firms_source
from nearby as n
left join {{ ref('int_fires__static_cells') }} as s
    on floor(n.latitude / 0.02)::bigint = s.cell_y
   and floor(n.longitude / 0.02)::bigint = s.cell_x
left join {{ ref('int_weather__daily') }} as w
    on n.date_ist = w.date_ist
