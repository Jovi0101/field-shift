import pytest
from fastapi.testclient import TestClient

from app.services import production_service as service
from main import app


def test_parse_ibge_missing_vs_real_and_zeros():
    location = {"id": "4316808", "nome": "Santa Cruz do Sul (RS)"}
    raw = [
        {"id": "112", "resultados": [
            {"classificacoes": [{"categoria": {"2713": "Soja"}}],
             "series": [{"localidade": location, "serie": {"2023": "1500", "2024": "-", "2025": "2290"}}]},
            {"classificacoes": [{"categoria": {"2693": "Aveia"}}],
             "series": [{"localidade": location, "serie": {"2025": "-"}}]},
        ]},
        {"id": "214", "resultados": [
            {"classificacoes": [{"categoria": {"2713": "Soja"}}],
             "series": [{"localidade": location, "serie": {"2023": "9000", "2024": "-", "2025": "7557"}}]},
        ]},
    ]
    report = service.parse_production(raw, 4316808)
    crops = {crop.crop_id: crop.years for crop in report.crops}
    assert crops["soybean"][-1].yield_kg_ha == 2290
    assert crops["soybean"][-1].production_t == 7557
    assert crops["soybean"][1].yield_kg_ha is None and crops["soybean"][1].production_t == 0
    assert crops["oats"][0].yield_kg_ha is None
    assert not crops["corn"]


def test_invalid_uf_does_not_hit_ibge():
    assert TestClient(app).get("/api/v1/producao/municipios?uf=ZZ").status_code == 422


def test_empty_ibge_response_is_not_mocked():
    with pytest.raises(service.IbgeUnavailable):
        service.parse_production([], 4316808)


def test_production_upstream_failure_is_visible(monkeypatch):
    def unavailable(_):
        raise service.IbgeUnavailable("offline")
    monkeypatch.setattr(service, "get_production", unavailable)
    assert TestClient(app).get("/api/v1/producao/municipios/4316808").status_code == 502


def test_forecast_is_a_separate_state_series_and_keeps_crop_seasons():
    location = {"id": 43, "nome": "Rio Grande do Sul"}
    raw = [{"id": "36", "resultados": [
        {"classificacoes": [{"categoria": {"39441": "Milho 1ª safra"}}],
         "series": [{"localidade": location, "serie": {"202610": "7951"}}]},
        {"classificacoes": [{"categoria": {"39442": "Milho 2ª safra"}}],
         "series": [{"localidade": location, "serie": {"202610": "-"}}]},
    ]}]
    rows = service.parse_forecast(raw, 43)
    assert [(r.crop_id, r.harvest_year, r.yield_kg_ha) for r in rows] == [("corn", 2027, 7951)]
