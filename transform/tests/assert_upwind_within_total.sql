-- Upwind fires are a subset of all fires within 500 km.

select date_ist, fires_upwind_500km, fires_0_100km + fires_100_300km + fires_300_500km as total
from {{ ref('fct_nagpur_daily') }}
where fires_upwind_500km > fires_0_100km + fires_100_300km + fires_300_500km
