"""Current-year observations never substitute a prior year or fill a gap."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.integrations.nasa.power_client import NasaPowerError
from app.services import climate_service
from main import app

client = TestClient(app)
URL = "/api/v1/environment/current"
COORDS = {"latitude": -29.7174, "longitude": -52.4254}


@pytest.fixture(autouse=True)
def isolated_current_cache():
    climate_service._get_current_climate.cache_clear()
    yield
    climate_service._get_current_climate.cache_clear()


def payload(temps, rains):
    return {"header": {"fill_value": -888}, "properties": {"parameter": {"T2M": temps, "PRECTOTCORR": rains}}}


def test_current_year_includes_only_published_closed_months(monkeypatch):
    monkeypatch.setattr(climate_service, "_today", lambda: date(2026, 6, 6))
    calls = []
    values = {
        "202512": 7, "202601": 20, "202602": 22, "202603": -999, "202604": 18,
        "202605": float("nan"), "202606": 24, "202612": 99, "202613": 21,
    }
    rains = dict.fromkeys(values, 3)
    rains["202604"] = -888
    rains["202602"] = 0

    def fetch(*args):
        calls.append(args)
        return payload(values, rains)

    monkeypatch.setattr(climate_service, "fetch_monthly_point", fetch)
    response = client.get(URL, params=COORDS)
    assert response.status_code == 200
    body = response.json()
    assert body["period"] == "2026"
    assert body["source"] == "NASA POWER" and body["is_mock"] is False
    assert [m["month"] for m in body["monthly"]] == ["2026-01", "2026-02"]
    assert body["monthly"][1]["precipitation_mm_day"] == 0
    assert body["temperature_avg_c"] == round((20 * 31 + 22 * 28) / 59, 2)
    assert body["precipitation_avg_mm_day"] == round(3 * 31 / 59, 2)
    assert client.get(URL, params=COORDS).json() == body
    assert calls == [(-29.717, -52.425, 2026, 2026)]


def test_january_never_substitutes_previous_year(monkeypatch):
    monkeypatch.setattr(climate_service, "_today", lambda: date(2026, 1, 10))
    monkeypatch.setattr(climate_service, "fetch_monthly_point", lambda *args: pytest.fail("Unexpected NASA request"))
    assert client.get(URL, params=COORDS).status_code == 404


@pytest.mark.parametrize("mode", ["missing", "provider", "invalid_json"])
def test_missing_current_data_never_falls_back(monkeypatch, mode):
    monkeypatch.setattr(climate_service, "_today", lambda: date(2026, 2, 10))
    calls = []

    def fetch(*args):
        calls.append(args)
        if mode == "provider":
            raise NasaPowerError("network error")
        if mode == "invalid_json":
            raise ValueError("not JSON")
        return payload({"202512": 7, "202601": 18}, {"202512": 4, "202601": -1})

    monkeypatch.setattr(climate_service, "fetch_monthly_point", fetch)
    response = client.get(URL, params=COORDS)
    assert response.status_code == 502
    assert response.json()["detail"] == "Dados do ano atual indisponíveis na NASA POWER."
    assert calls == [(-29.717, -52.425, 2026, 2026)]


def test_invalid_coordinates_do_not_reach_provider(monkeypatch):
    monkeypatch.setattr(climate_service, "fetch_monthly_point", lambda *args: pytest.fail("Unexpected NASA request"))
    assert client.get(URL, params={**COORDS, "latitude": 100}).status_code == 422
