from datetime import date, timedelta

import pytest

from app.integrations.nasa.power_client import NasaPowerError
from app.schemas.farm import FarmRead
from app.schemas.rotation import Planting, RotationPlan
from app.services import rotation_service as service

BASE = date(2024, 9, 1)
FARM = FarmRead(id="test", name="Test", latitude=-29.72, longitude=-52.43, soil_type="clay", area_hectares=10, crop_id="wheat")


def crop(start="2026-09-01", end="2026-09-30", crop_id="wheat", wheat=True):
    return Planting(crop_id=crop_id, start=start, end=end, wheat_rs_rainfed=wheat)


def weather(series, start=BASE):
    return {start + timedelta(days=i): service.Weather(mm, -1 if i == 4 else 3, 20+i)
            for i, mm in enumerate(series)}


def test_same_total_different_maturity_risk():
    a = service._replay(crop(), -2, weather([0]*10 + [9.5]*20))
    b = service._replay(crop(), -2, weather([10]*10 + [4.5]*20))
    assert a.rainfall_mm == b.rainfall_mm == 190
    assert (a.maturity_rainfall_mm, b.maturity_rainfall_mm) == (190, 90)
    assert (a.longest_dry_streak_days, b.longest_dry_streak_days) == (10, 0)
    assert a.cold_days == b.cold_days == 1
    assert a.hottest_day_c == 49


def test_missing_day_does_not_count_as_dry_or_zero():
    daily = weather([3]*30)
    del daily[BASE + timedelta(days=8)]
    assert service._replay(crop(), -2, daily) is None


def test_rolling_window_not_available_for_four_days():
    test = crop(end="2026-09-04", crop_id="bean", wheat=False)
    row = service._replay(test, -2, weather([0, 0.99, 1, 0]))
    assert row.rainfall_mm == 1.99
    assert row.longest_dry_streak_days == 2
    assert row.wettest_5_days_mm is None
    assert row.maturity_rainfall_mm is None


@pytest.mark.parametrize("crop_id", ["soybean", "corn", "wheat", "oats", "bean"])
def test_every_catalog_crop_compares_the_actual_window(crop_id):
    p = crop(crop_id=crop_id, wheat=False)
    result = service._replay(p, -2, weather([2]*30))
    assert (result.start, result.end, result.rainfall_mm) == (BASE, date(2024, 9, 30), 60)


def test_cross_year_dates_are_preserved():
    planting = crop("2026-12-31", "2027-01-02", "corn", False)
    result = service._replay(planting, -2, weather([1]*3, date(2024, 12, 31)))
    assert (result.start, result.end) == (date(2024, 12, 31), date(2025, 1, 2))


def test_february_29_without_calendar_analogue():
    planting = crop("2028-02-29", "2028-03-03", "bean", False)
    assert service._replay(planting, -1, {}) is None


def test_sources_without_valid_data_do_not_return_a_recommendation(monkeypatch):
    monkeypatch.setattr(service, "fetch_daily_point", lambda *args: {"properties": {"parameter": {
        "PRECTOTCORR":{"20250101": 0}, "T2M_MIN":{"20250101": -999}, "T2M_MAX":{"20250101": 20}
    }}})
    service._get_daily.cache_clear()
    with pytest.raises(NasaPowerError, match="no valid daily records"):
        service._get_daily(1, 1, 2025, 2025, 1)


def test_one_series_for_multiple_plans_and_shared_years(monkeypatch):
    recorded = []
    def load(*args):
        recorded.append(args)
        return {date(2024, 9, 1): service.Weather(0, 5, 20), date(2024, 10, 2): service.Weather(5, 10, 30)}
    monkeypatch.setattr(service, "_get_daily", load)
    plan = RotationPlan(name="Plan", plantings=[
        crop("2027-09-01", "2027-09-01", "bean", False),
        crop("2027-10-02", "2027-10-02", "soybean", False)
    ])
    response = service.analyze(FARM, [plan, plan], date(2026, 12, 6))
    assert len(recorded) == 1 and recorded[0][2:4] == (2016, 2025)
    assert response.candidate_start_years == list(range(2016, 2026))
    assert response.plans[0].same_family_transitions == 1
    assert response.plans[0].crops[0].historical_samples[0].rainfall_mm == 0


def test_rainfed_wheat_rule_not_used_for_irrigated_site():
    plan = RotationPlan(name="Plan", plantings=[crop(), crop("2026-10-01", "2026-10-02", "corn", False)])
    with pytest.raises(ValueError, match="irrigated"):
        service.analyze(FARM.model_copy(update={"irrigation": True}), [plan])
