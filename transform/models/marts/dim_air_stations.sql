-- The CPCB reference monitors in and around Nagpur, with how much usable data each has.

with stations as (
    select
        location_id,
        any_value(location_name) as station_name,
        any_value(locality) as locality,
        any_value(latitude) as latitude,
        any_value(longitude) as longitude,
        any_value(provider) as provider,
        array_to_string(list_sort(list_distinct(list(parameter))), ',') as parameters,
        min(first_seen_utc) as first_seen_utc,
        max(last_seen_utc) as last_seen_utc
    from {{ ref('stg_openaq__locations') }}
    group by location_id
),

days as (
    select
        location_id,
        count(*) filter (where parameter = 'pm25' and is_valid_day) as pm25_valid_days,
        count(*) filter (where parameter = 'pm10' and is_valid_day) as pm10_valid_days,
        max(date_ist) filter (where is_valid_day) as last_valid_day
    from {{ ref('int_air__station_daily') }}
    group by location_id
)

select
    s.location_id,
    s.station_name,
    s.locality,
    s.latitude,
    s.longitude,
    round({{ haversine_km(var('nagpur_lat'), var('nagpur_lon'), 's.latitude', 's.longitude') }}, 1)
        as distance_from_zero_mile_km,
    s.provider,
    s.parameters,
    s.first_seen_utc,
    s.last_seen_utc,
    coalesce(d.pm25_valid_days, 0) as pm25_valid_days,
    coalesce(d.pm10_valid_days, 0) as pm10_valid_days,
    d.last_valid_day
from stations as s
left join days as d on s.location_id = d.location_id
