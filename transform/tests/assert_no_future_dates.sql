-- No source should produce a date after today in India (UTC + 5:30).

select date_ist
from {{ ref('fct_nagpur_daily') }}
where date_ist > cast(current_timestamp at time zone 'UTC' + interval '5 hours 30 minutes' as date)
