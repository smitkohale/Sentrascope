-- Upwind and downwind fires are disjoint subsets of all fires within 500 km, so together
-- they can never exceed the total.

select
    date_ist,
    fires_upwind_500km,
    fires_downwind_500km,
    fires_0_100km + fires_100_300km + fires_300_500km as total
from {{ ref('fct_nagpur_daily') }}
where fires_upwind_500km + fires_downwind_500km > fires_0_100km + fires_100_300km + fires_300_500km
