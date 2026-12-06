from datetime import UTC, date, datetime
from functools import lru_cache
from math import isfinite
from time import monotonic

import httpx

from app.schemas.seasonal import SeasonalMonth, SeasonalResponse

ENDPOINT = "https://seasonal-api.open-meteo.com/v1/seasonal"
COLUMNS = {
    "precipitation_mean": ("precipitation_mm", {"mm"}),
    "precipitation_anomaly": ("precipitation_anomaly_mm", {"mm"}),
    "temperature_2m_anomaly": ("temperature_anomaly_c", {"K", "°C"}),
}


class SeasonalProviderError(RuntimeError):
    pass


def get_seasonal(latitude: float, longitude: float) -> SeasonalResponse:
    # Reduce precision of farm coordinates before sending them to a third party.
    return _request(round(latitude, 2), round(longitude, 2), int(monotonic() // 3600))


@lru_cache(maxsize=256)
def _request(latitude: float, longitude: float, _hour_bucket: int) -> SeasonalResponse:
    try:
        response = httpx.get(
            ENDPOINT,
            params={
                "latitude": latitude,
                "longitude": longitude,
                "monthly": ",".join(COLUMNS),
                "models": "ecmwf_seas5_ensemble_mean",
                "precipitation_unit": "mm",
            },
            timeout=8.0,
        )
        response.raise_for_status()
        return _parse(response.json())
    except (httpx.HTTPError, ValueError, TypeError, KeyError, ImportError) as exc:
        raise SeasonalProviderError("Seasonal forecast temporarily unavailable.") from exc


def _parse(payload: object) -> SeasonalResponse:
    if not isinstance(payload, dict):
        raise ValueError("Expected a seasonal response object.")
    units, monthly = payload["monthly_units"], payload["monthly"]
    if not isinstance(units, dict) or not isinstance(monthly, dict):
        raise ValueError("Missing monthly values or units.")
    dates = monthly["time"]
    if not isinstance(dates, list) or not dates:
        raise ValueError("Missing forecast months.")
    for key, (_, accepted_units) in COLUMNS.items():
        if units[key] not in accepted_units:
            raise ValueError("Unexpected seasonal unit.")
        if not isinstance(monthly[key], list) or len(monthly[key]) != len(dates):
            raise ValueError("Inconsistent lengths for seasonal data.")

    months = []
    for index, raw_date in enumerate(dates):
        month = date.fromisoformat(raw_date)
        if month.day != 1 or (months and month <= months[-1].month):
            raise ValueError("Invalid forecast month ordering.")
        values = {}
        for key, (field, _) in COLUMNS.items():
            value = monthly[key][index]
            if value is not None and (
                isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value)
            ):
                raise ValueError("Invalid seasonal forecast value.")
            values[field] = value
        # Temperature anomalies in kelvins and Celsius have the same magnitude.
        months.append(SeasonalMonth(month=month, **values))
    months = months[:6]
    if not any(
        month.precipitation_mm is not None
        or month.precipitation_anomaly_mm is not None
        or month.temperature_anomaly_c is not None
        for month in months
    ):
        raise ValueError("Seasonal forecast has no usable values.")
    return SeasonalResponse(fetched_at=datetime.now(UTC), months=months)
