-- One row per fire detection. When standard-processing (SP) data exists for a UTC day it
-- replaces the near-real-time (NRT) rows for that day, so no day is counted twice.

with source as (
    select * from {{ source('raw', 'firms') }}
),

typed as (
    select
        source as firms_source,
        latitude,
        longitude,
        acq_date as acq_date_utc,
        acq_time,
        acq_date::timestamp
            + to_hours(cast(substr(acq_time, 1, 2) as integer))
            + to_minutes(cast(substr(acq_time, 3, 2) as integer)) as acquired_at_utc,
        satellite,
        instrument,
        confidence,
        frp as frp_mw,
        daynight,
        bright_ti4,
        bright_ti5,
        fire_type,
        case when ends_with(source, '_SP') then 1 else 2 end as source_priority
    from source
    where latitude is not null
      and longitude is not null
      and acq_date is not null
),

preferred as (
    select acq_date_utc, min(source_priority) as source_priority
    from typed
    group by acq_date_utc
)

select
    md5(concat_ws('|', t.firms_source, t.latitude, t.longitude, t.acq_date_utc, t.acq_time,
                  coalesce(t.satellite, ''))) as detection_id,
    t.firms_source,
    t.latitude,
    t.longitude,
    t.acq_date_utc,
    t.acq_time,
    t.acquired_at_utc,
    cast(t.acquired_at_utc + interval '5 hours 30 minutes' as date) as date_ist,
    t.satellite,
    t.instrument,
    t.confidence,
    t.frp_mw,
    t.daynight,
    t.bright_ti4,
    t.bright_ti5,
    t.fire_type
from typed as t
inner join preferred as p
    on t.acq_date_utc = p.acq_date_utc
   and t.source_priority = p.source_priority
