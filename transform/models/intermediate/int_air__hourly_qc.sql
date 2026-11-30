-- Quality flags for each hourly PM value. An hour is valid when it has a value, the value
-- is physically plausible, and it isn't part of a run of identical readings (a stuck
-- instrument). Runs are found with gaps-and-islands: a new run starts whenever the value
-- changes or an hour is missing.

with hours as (
    select *
    from {{ ref('stg_openaq__hours') }}
    where parameter in ('pm25', 'pm10')
),

marked as (
    select
        *,
        case
            when lag(value) over w is distinct from value then 1
            when lag(hour_start_utc) over w <> hour_start_utc - interval 1 hour then 1
            else 0
        end as starts_run
    from hours
    window w as (partition by sensor_id order by hour_start_utc)
),

runs as (
    select
        *,
        sum(starts_run) over (partition by sensor_id order by hour_start_utc
                              rows between unbounded preceding and current row) as run_id
    from marked
),

sized as (
    select
        *,
        count(*) over (partition by sensor_id, run_id) as run_length
    from runs
)

select
    location_id,
    sensor_id,
    parameter,
    units,
    hour_start_utc,
    hour_start_ist,
    date_ist,
    value,
    percent_complete,
    value is null as flag_missing,
    value is not null and value <= 0 as flag_non_positive,
    value is not null and (
        (parameter = 'pm25' and value > 1000) or (parameter = 'pm10' and value > 2000)
    ) as flag_implausible,
    value is not null and run_length >= {{ var('stuck_run_hours') }} as flag_stuck,
    value is not null
        and value > 0
        and not ((parameter = 'pm25' and value > 1000) or (parameter = 'pm10' and value > 2000))
        and run_length < {{ var('stuck_run_hours') }} as is_valid
from sized
