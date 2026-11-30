-- A station-day may only have an average when it has enough valid hours, and must have one
-- when it does.

select location_id, parameter, date_ist, hours_valid, daily_mean_ugm3
from {{ ref('int_air__station_daily') }}
where (daily_mean_ugm3 is not null and hours_valid < {{ var('min_valid_hours_air') }})
   or (daily_mean_ugm3 is null and hours_valid >= {{ var('min_valid_hours_air') }})
