-- The daily distance-band counts must add up to the confident, non-industrial detections
-- in fct_fire_detections for that date. Returns the dates where they don't.

with detail as (
    select date_ist, count(*) as detections
    from {{ ref('fct_fire_detections') }}
    where is_confident and not is_likely_static
    group by date_ist
)

select
    d.date_ist,
    d.fires_0_100km + d.fires_100_300km + d.fires_300_500km as banded,
    coalesce(detail.detections, 0) as detections
from {{ ref('fct_nagpur_daily') }} as d
left join detail on d.date_ist = detail.date_ist
where d.fires_known
  and d.fires_0_100km + d.fires_100_300km + d.fires_300_500km <> coalesce(detail.detections, 0)
