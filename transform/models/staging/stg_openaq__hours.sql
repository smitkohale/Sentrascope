-- Hourly mean per sensor. The hour is labelled by its start, stored in UTC and shifted to
-- Asia/Kolkata (UTC+5:30, no daylight saving) for daily grouping.

select
    location_id,
    sensor_id,
    lower(parameter) as parameter,
    units,
    hour_start as hour_start_utc,
    hour_start + interval '5 hours 30 minutes' as hour_start_ist,
    cast(hour_start + interval '5 hours 30 minutes' as date) as date_ist,
    value,
    observed_count,
    expected_count,
    percent_complete
from {{ source('raw', 'openaq_hours') }}
where hour_start is not null
