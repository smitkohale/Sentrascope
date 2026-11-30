-- Reference monitors in the Nagpur box and their PM sensors (one row per sensor).

select distinct
    location_id,
    location_name,
    locality,
    latitude,
    longitude,
    provider,
    sensor_id,
    lower(parameter) as parameter,
    units,
    datetime_first as first_seen_utc,
    datetime_last as last_seen_utc
from {{ source('raw', 'openaq_locations') }}
where sensor_id is not null
