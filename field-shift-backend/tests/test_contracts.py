"""Testes de contrato: garantem que as rotas respeitam o formato combinado.

Rodar a partir de field-shift-backend/:  pytest
"""
import pytest
from fastapi.testclient import TestClient

from app.services import climate_service, rotation_service
from main import app

client = TestClient(app)

# Recorte real da NASA POWER (lat -29.717, lon -52.425), incluindo a chave anual "202013" e um -999.
NASA_SAMPLE = {
    "properties": {
        "parameter": {
            "T2M": {"202001": 24.08, "202002": 23.89, "202003": -999.0, "202013": 18.82},
            "PRECTOTCORR": {"202001": 4.31, "202002": 1.1, "202003": 0.71, "202013": 3.02},
        }
    },
    "messages": [],
}


@pytest.fixture(autouse=True)
def offline_nasa(monkeypatch):
    """Os testes nunca chamam a NASA de verdade: usam o recorte acima."""
    # O recorte acima é de 2020: fixa o período para não depender da data em que o teste roda.
    monkeypatch.setattr(climate_service, "_climate_period", lambda: (2016, 2020))
    # O recorte tem só 2 meses válidos; a regra dos 12 meses é testada em test_climate_period.py.
    monkeypatch.setattr(climate_service, "REQUIRED_END_YEAR_MONTHS", 1)
    monkeypatch.setattr(climate_service, "fetch_monthly_point", lambda *args: NASA_SAMPLE)
    climate_service._get_real_climate.cache_clear()

FARM = {
    "name": "Farm Demo",
    "latitude": -29.717,
    "longitude": -52.425,
    "area_hectares": 120,
    "soil_type": "clay",
    "irrigation": False,
    "crop_id": "soybean",
}


def test_health():
    assert client.get("/health").json() == {"status": "ok"}


def test_create_and_get_farm():
    created = client.post("/api/v1/farms", json=FARM)
    assert created.status_code == 201
    body = created.json()
    assert body["id"].startswith("farm-")
    assert client.get(f"/api/v1/farms/{body['id']}").json() == body


def test_climate_contract():
    res = client.get("/api/v1/environment/climate", params={"latitude": -29.717, "longitude": -52.425})
    assert res.status_code == 200
    body = res.json()
    for key in ("location", "period", "temperature_avg_c", "precipitation_avg_mm_day", "monthly", "source"):
        assert key in body
    assert body["is_mock"] is False


def test_nasa_normalization_skips_annual_and_missing():
    body = client.get("/api/v1/environment/climate", params={"latitude": -29.717, "longitude": -52.425}).json()
    assert [m["month"] for m in body["monthly"]] == ["2020-01", "2020-02"]
    assert body["temperature_avg_c"] == round((24.08 + 23.89) / 2, 2)
    assert body["precipitation_avg_mm_day"] == round((4.31 + 1.1) / 2, 2)


def test_bad_nasa_response_returns_502(monkeypatch):
    monkeypatch.setattr(climate_service, "fetch_monthly_point", lambda *args: {"messages": ["error"]})
    res = client.get("/api/v1/environment/climate", params={"latitude": 1, "longitude": 1})
    assert res.status_code == 502


def _plan(start="2027-10-01", end="2028-02-28", next_start="2028-05-01"):
    return [{"name": "Plan", "plantings": [
        {"crop_id": "soybean", "start": start, "end": end},
        {"crop_id": "wheat", "start": next_start, "end": "2028-09-01"},
    ]}]


def test_rotation_contract(monkeypatch):
    monkeypatch.setattr(rotation_service, "_get_daily", lambda *args: {})
    farm_id = client.post("/api/v1/farms", json=FARM).json()["id"]
    res = client.post("/api/v1/rotation/analyze", json={"farm_id": farm_id, "plans": _plan()})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "NASA POWER daily"
    assert body["plans"][0]["crops"][0]["historical_samples"] == []
    assert "recommendations" not in body


def test_catalog_contract():
    res = client.get("/api/v1/crops")
    assert res.status_code == 200
    assert {c["id"] for c in res.json()} == {"soybean", "corn", "wheat", "oats", "bean"}
    assert {"id", "name", "family", "scientific_name"} <= res.json()[0].keys()


def test_overlapping_calendar_returns_422():
    farm_id = client.post("/api/v1/farms", json=FARM).json()["id"]
    res = client.post("/api/v1/rotation/analyze", json={"farm_id": farm_id, "plans": _plan(next_start="2028-02-28")})
    assert res.status_code == 422


def test_rotate_failed_source_returns_502_without_fake_scores(monkeypatch):
    def unavailable(*args):
        raise rotation_service.NasaPowerError("Offline")
    monkeypatch.setattr(rotation_service, "_get_daily", unavailable)
    farm_id = client.post("/api/v1/farms", json=FARM).json()["id"]
    res = client.post("/api/v1/rotation/analyze", json={"farm_id": farm_id, "plans": _plan()})
    assert res.status_code == 502
    assert "No rotation analysis" in res.json()["detail"]


def test_unknown_farm_returns_404():
    res = client.post("/api/v1/rotation/analyze", json={"farm_id": "nope", "plans": _plan()})
    assert res.status_code == 404


@pytest.mark.parametrize("selection", [{}, {"crop_id": "rice"}, {"crop_id": ""}])
def test_farm_requires_a_crop_from_the_catalog(selection):
    data = {k: v for k, v in FARM.items() if k != "crop_id"} | selection
    assert client.post("/api/v1/farms", json=data).status_code == 422


def test_one_cycle_per_scenario_is_valid(monkeypatch):
    monkeypatch.setattr(rotation_service, "_get_daily", lambda *args: {})
    farm = client.post("/api/v1/farms", json=FARM | {"crop_id": "oats"}).json()
    assert farm["crop_id"] == "oats"
    payload = {"farm_id": farm["id"], "plans": [
        {"name": "Cenário A", "plantings": [{"crop_id": farm["crop_id"], "start": "2027-05-01", "end": "2027-08-01"}]},
        {"name": "Cenário B", "plantings": [{"crop_id": "wheat", "start": "2027-05-01", "end": "2027-09-01"}]},
    ]}
    result = client.post("/api/v1/rotation/analyze", json=payload)
    assert result.status_code == 200
    assert [p["crops"][0]["planting"]["crop_id"] for p in result.json()["plans"]] == ["oats", "wheat"]
