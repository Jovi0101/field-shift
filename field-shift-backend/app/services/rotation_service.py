"""Replay real daily regional weather in the grower's crop windows. Never score missing data."""
from datetime import date, timedelta
from functools import lru_cache
from math import isfinite
from time import time
from typing import NamedTuple

from app.integrations.nasa.power_client import NasaPowerError, fetch_daily_point
from app.schemas.farm import FarmRead
from app.schemas.rotation import (
    CropReplay,
    HistoricalSample,
    Planting,
    RotationAnalyzeResponse,
    RotationComparison,
    RotationPlan,
)
from app.services.crop_catalog import CROPS

ANALOGUE_YEARS = 10
DAY = timedelta(days=1)


class Weather(NamedTuple):
    rain: float
    minimum: float
    maximum: float


@lru_cache(maxsize=48)
def _get_daily(lat: float, lon: float, start_year: int, end_year: int, cache_day: int) -> dict[date, Weather]:
    raw = fetch_daily_point(lat, lon, start_year, end_year)
    try:
        parameters = raw["properties"]["parameter"]
        rains, minimums, maximums = (parameters[k] for k in ("PRECTOTCORR", "T2M_MIN", "T2M_MAX"))
        fill = float(raw.get("header", {}).get("fill_value", -999))
    except (KeyError, TypeError, AttributeError, ValueError) as exc:
        raise NasaPowerError("NASA POWER did not return a usable daily series.") from exc
    if not all(isinstance(values, dict) for values in (rains, minimums, maximums)):
        raise NasaPowerError("NASA POWER did not return daily weather maps.")

    daily = {}
    for key, value in rains.items():
        if not isinstance(key, str) or len(key) != 8 or not key.isascii() or not key.isdecimal():
            continue
        try:
            day = date(int(key[:4]), int(key[4:6]), int(key[6:]))
            rain, low, high = map(float, (value, minimums[key], maximums[key]))
        except (KeyError, ValueError, TypeError, OverflowError):
            continue
        if (start_year <= day.year <= end_year and rain >= 0 and low <= high
                and all(isfinite(v) and v not in (fill, -999) for v in (rain, low, high))):
            daily[day] = Weather(rain, low, high)
    if not daily:
        raise NasaPowerError("NASA POWER returned no valid daily records for this location.")
    return daily


def _replay(planting: Planting, year_offset: int, daily: dict[date, Weather]) -> HistoricalSample | None:
    try:
        start = planting.start.replace(year=planting.start.year + year_offset)
        end = planting.end.replace(year=planting.end.year + year_offset)
    except ValueError:  # An explicit Feb 29 window has no exact analogue in other years.
        return None

    rows = []
    day = start
    while day <= end:
        row = daily.get(day)
        if row is None:
            return None
        rows.append(row)
        day += DAY

    rain = [row.rain for row in rows]
    dry_run = longest = 0
    for mm in rain:
        dry_run = dry_run + 1 if mm < 1 else 0
        longest = max(longest, dry_run)
    wettest = max((sum(rain[i : i + 5]) for i in range(len(rain) - 4)), default=None)
    return HistoricalSample(
        start=start,
        end=end,
        rainfall_mm=round(sum(rain), 2),
        longest_dry_streak_days=longest,
        cold_days=sum(row.minimum < 0 for row in rows),
        hottest_day_c=round(max(row.maximum for row in rows), 2),
        wettest_5_days_mm=round(wettest, 2) if wettest is not None else None,
        maturity_rainfall_mm=round(sum(rain[-20:]), 2) if planting.wheat_rs_rainfed and len(rain) >= 20 else None,
    )


def analyze(farm: FarmRead, plans: list[RotationPlan], today: date | None = None) -> RotationAnalyzeResponse:
    first_year = min(plan.plantings[0].start.year for plan in plans)
    last_year = max(plan.plantings[-1].end.year for plan in plans)
    latest_complete = (today or date.today()).year - 1
    newest_anchor = latest_complete - (last_year - first_year)
    years = list(range(newest_anchor - ANALOGUE_YEARS + 1, newest_anchor + 1))
    if farm.irrigation and any(p.wheat_rs_rainfed for plan in plans for p in plan.plantings):
        raise ValueError("The rainfed wheat criterion cannot be applied to an irrigated farm.")

    # One real series shared by all alternatives; avoids one HTTP request per crop and per season.
    daily = _get_daily(round(farm.latitude, 3), round(farm.longitude, 3), years[0], latest_complete, int(time() // 86400))
    output = []
    for plan in plans:
        families = [CROPS[p.crop_id].family for p in plan.plantings]
        output.append(RotationComparison(
            name=plan.name,
            same_family_transitions=sum(a == b for a, b in zip(families, families[1:])),
            crops=[
                CropReplay(
                    planting=p,
                    family=family,
                    historical_samples=[
                        sample for year in years
                        if (sample := _replay(p, year - first_year, daily)) is not None
                    ],
                )
                for p, family in zip(plan.plantings, families)
            ],
        ))
    return RotationAnalyzeResponse(farm_id=farm.id, candidate_start_years=years, plans=output)
