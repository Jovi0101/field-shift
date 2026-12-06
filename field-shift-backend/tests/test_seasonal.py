import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.integrations.open_meteo import seasonal_client as seasonal
from main import app

client = TestClient(app)
path = "/api/v1/environment/seasonal"
coords = {"latitude": -29.717, "longitude": -52.425}


@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setattr(settings, "enable_noncommercial_seasonal", True)
    seasonal._request.cache_clear()
    yield {
        "monthly_units": {
            "precipitation_mean": "mm",
            "precipitation_anomaly": "mm",
            "temperature_2m_anomaly": "K",
        },
        "monthly": {
            "time": ["2026-12-01", "2027-01-01"],
            "precipitation_mean": [249.8, None],
            "precipitation_anomaly": [100.6, 0.0],
            "temperature_2m_anomaly": [0.4, -0.3],
        },
    }
    seasonal._request.cache_clear()


def mock_response(monkeypatch, payload):
    seen = []

    def get(url, *, params, timeout):
        seen.append(params)
        return httpx.Response(200, json=payload, request=httpx.Request("GET", url))

    monkeypatch.setattr(seasonal.httpx, "get", get)
    return seen


def test_monthly_outlook_and_approximate_coordinate_cache(monkeypatch, provider):
    seen = mock_response(monkeypatch, provider)
    monkeypatch.setattr(seasonal, "monotonic", lambda: 100)
    response = client.get(path, params=coords)
    assert response.status_code == 200
    assert response.json()["model"] == "ECMWF SEAS5"
    assert response.json()["months"] == [
        {"month": "2026-12-01", "precipitation_mm": 249.8, "precipitation_anomaly_mm": 100.6,
         "temperature_anomaly_c": 0.4},
        {"month": "2027-01-01", "precipitation_mm": None, "precipitation_anomaly_mm": 0.0,
         "temperature_anomaly_c": -0.3},
    ]
    assert client.get(path, params=coords).status_code == 200
    assert len(seen) == 1
    assert seen[0]["latitude"] == -29.72
    assert seen[0]["longitude"] == -52.42
    assert seen[0]["models"] == "ecmwf_seas5_ensemble_mean"


def test_disabled_does_not_call_provider(monkeypatch, provider):
    seen = mock_response(monkeypatch, provider)
    monkeypatch.setattr(settings, "enable_noncommercial_seasonal", False)
    assert client.get(path, params=coords).status_code == 503
    assert not seen


def test_invalid_coordinate_does_not_call_provider(monkeypatch, provider):
    seen = mock_response(monkeypatch, provider)
    assert client.get(path, params={**coords, "latitude": 100}).status_code == 422
    assert not seen


@pytest.mark.parametrize("problem", ["empty", "units", "short", "nulls"])
def test_unusable_provider_data(monkeypatch, provider, problem):
    monthly, units = provider["monthly"], provider["monthly_units"]
    if problem == "empty":
        monthly["time"] = []
    elif problem == "units":
        units["precipitation_mean"] = "inch"
    elif problem == "short":
        monthly["precipitation_mean"] = [0.0]
    else:
        for name in units:
            monthly[name] = [None, None]
    mock_response(monkeypatch, provider)
    assert client.get(path, params=coords).status_code == 502


def test_timeout_isolated(monkeypatch, provider):
    def timed_out(*args, **kwargs):
        raise httpx.ReadTimeout("slow provider")

    monkeypatch.setattr(seasonal.httpx, "get", timed_out)
    assert client.get(path, params=coords).status_code == 502
    assert client.get("/health").status_code == 200
