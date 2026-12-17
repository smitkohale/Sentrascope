-- Grid cells (about 2 km) that look like fixed heat sources rather than fires: steel
-- plants, kilns, flares. Vegetation and crop fires are seasonal, so a cell with detections
-- in many different months of the year is more likely industrial. Months are counted
-- January to December, not per year, so a field burnt every April for five years counts
-- once. FIRMS also labels static sources directly (type = 2), but only in
-- standard-processing data.
-- This is a heuristic; it needs a long history to work and can't catch everything.

select
    floor(latitude / 0.02)::bigint as cell_y,
    floor(longitude / 0.02)::bigint as cell_x,
    count(*) as detections,
    count(distinct month(date_ist)) as calendar_months,
    bool_or(coalesce(fire_type = 2, false)) as labelled_static
from {{ ref('stg_firms__detections') }}
group by 1, 2
having count(distinct month(date_ist)) >= {{ var('static_min_months') }}
    or bool_or(coalesce(fire_type = 2, false))
