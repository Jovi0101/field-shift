from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class SeasonalMonth(BaseModel):
    month: date
    precipitation_mm: float | None
    precipitation_anomaly_mm: float | None
    temperature_anomaly_c: float | None


class SeasonalResponse(BaseModel):
    source: Literal["Open-Meteo"] = "Open-Meteo"
    model: Literal["ECMWF SEAS5"] = "ECMWF SEAS5"
    approximate_resolution_km: int = 36
    fetched_at: datetime
    months: list[SeasonalMonth]
