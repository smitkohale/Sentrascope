-- UTC days fetched from FIRMS, including days with no detections (those have empty files).
-- Without this, "no rows" could mean either "no fires" or "never fetched".

select distinct
    cast(regexp_extract(file, '(\d{4}-\d{2}-\d{2})\.parquet$', 1) as date) as acq_date_utc
from {{ source('raw', 'firms_files') }}
where regexp_matches(file, '\d{4}-\d{2}-\d{2}\.parquet$')
