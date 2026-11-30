{#- Great-circle distance in km between two points (haversine, mean Earth radius 6371 km). -#}
{% macro haversine_km(lat1, lon1, lat2, lon2) -%}
    2 * 6371.0 * asin(sqrt(
        pow(sin(radians(({{ lat2 }}) - ({{ lat1 }})) / 2), 2)
        + cos(radians({{ lat1 }})) * cos(radians({{ lat2 }}))
          * pow(sin(radians(({{ lon2 }}) - ({{ lon1 }})) / 2), 2)
    ))
{%- endmacro %}

{#- Initial compass bearing (0-360, clockwise from north) from point 1 to point 2. -#}
{% macro bearing_deg(lat1, lon1, lat2, lon2) -%}
    (degrees(atan2(
        sin(radians(({{ lon2 }}) - ({{ lon1 }}))) * cos(radians({{ lat2 }})),
        cos(radians({{ lat1 }})) * sin(radians({{ lat2 }}))
          - sin(radians({{ lat1 }})) * cos(radians({{ lat2 }})) * cos(radians(({{ lon2 }}) - ({{ lon1 }})))
    )) + 360) % 360
{%- endmacro %}

{#- Smallest angle between two compass directions, 0-180. -#}
{% macro angle_diff_deg(a, b) -%}
    abs(((({{ a }}) - ({{ b }}) + 540) % 360) - 180)
{%- endmacro %}
