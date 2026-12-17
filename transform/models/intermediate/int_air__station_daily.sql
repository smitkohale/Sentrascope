-- 24-hour average per station and pollutant, by IST date. Following CPCB practice, a day
-- needs at least 16 valid hourly values; otherwise the average is left NULL. If a station
-- has two sensors for the same pollutant, their valid values are averaged hour by hour.
-- Hours are assigned to the IST date in which they start.

with station_hours as (
    select
        location_id,
        parameter,
        date_ist,
        hour_start_utc,
        avg(value) filter (where is_valid) as value,
        bool_or(is_valid) as is_valid,
        bool_or(flag_stuck) as any_stuck,
        bool_or(flag_implausible or flag_non_positive) as any_out_of_range
    from {{ ref('int_air__hourly_qc') }}
    group by location_id, parameter, date_ist, hour_start_utc
)

select
    location_id,
    parameter,
    date_ist,
    count(*) as hours_reported,
    count(*) filter (where is_valid) as hours_valid,
    count(*) filter (where any_stuck) as hours_stuck,
    count(*) filter (where any_out_of_range) as hours_out_of_range,
    count(*) filter (where is_valid) >= {{ var('min_valid_hours_air') }} as is_valid_day,
    case
        when count(*) filter (where is_valid) >= {{ var('min_valid_hours_air') }}
            then round(avg(value) filter (where is_valid), 1)
    end as daily_mean_ugm3
from station_hours
group by location_id, parameter, date_ist
