"""IBGE municipal PAM values; missing or nonnumeric entries stay unavailable."""
from functools import lru_cache
from math import isfinite
from time import time

import httpx

from app.schemas.production import AnnualCropProduction, CropProduction, MunicipalProduction, Municipality, StateForecast

BASE = "https://servicodados.ibge.gov.br/api"
CROP_CATEGORIES = {"2713": "soybean", "2711": "corn", "2716": "wheat", "2693": "oats", "2702": "bean"}
VARIABLES = {"112": "yield_kg_ha", "214": "production_t"}


class IbgeUnavailable(Exception):
    pass


def _get(url: str, params: dict | None = None):
    try:
        response = httpx.get(url, params=params, timeout=15, follow_redirects=True)
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise IbgeUnavailable("IBGE indisponível.") from exc


@lru_cache(maxsize=27)
def _municipalities(uf: str, cache_week: int) -> list[Municipality]:
    raw = _get(f"{BASE}/v1/localidades/estados/{uf}/municipios", {"orderBy": "nome"})
    if not isinstance(raw, list) or not raw:
        raise IbgeUnavailable("Lista de municípios indisponível.")
    try:
        return [Municipality(code=item["id"], name=item["nome"]) for item in raw]
    except (KeyError, TypeError, ValueError) as exc:
        raise IbgeUnavailable("Formato de municípios inválido.") from exc


def list_municipalities(uf: str) -> list[Municipality]:
    return _municipalities(uf, int(time() // (7 * 86400)))


def _value(value, field: str) -> float | None:
    if value == "-" and field == "production_t":
        return 0
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if not isfinite(n) or n < 0 or (field == "yield_kg_ha" and n == 0):
        return None
    return n


def parse_production(raw, municipality: int) -> MunicipalProduction:
    if not isinstance(raw, list):
        raise IbgeUnavailable("Formato da produção municipal inválido.")
    data: dict[str, dict[int, dict]] = {crop: {} for crop in CROP_CATEGORIES.values()}
    name = None
    try:
        for variable in raw:
            field = VARIABLES.get(str(variable["id"]))
            if not field:
                continue
            for result in variable["resultados"]:
                category = result["classificacoes"][0]["categoria"]
                crop = CROP_CATEGORIES.get(str(next(iter(category))))
                if not crop:
                    continue
                for pair in result["series"]:
                    location = pair["localidade"]
                    if str(location["id"]) != str(municipality):
                        continue
                    name = location["nome"]
                    for year, value in pair["serie"].items():
                        if not year.isascii() or not year.isdecimal() or len(year) != 4:
                            continue
                        entry = data[crop].setdefault(int(year), {})
                        entry[field] = _value(value, field)
    except (IndexError, KeyError, TypeError, AttributeError, StopIteration) as exc:
        raise IbgeUnavailable("Série IBGE em formato inesperado.") from exc
    if not name:
        raise IbgeUnavailable("A série municipal não foi retornada pelo IBGE.")
    return MunicipalProduction(municipality=Municipality(code=municipality, name=name), crops=[
        CropProduction(crop_id=crop, years=[
            AnnualCropProduction(year=year, **entry) for year, entry in sorted(years.items())
        ]) for crop, years in data.items()
    ])


@lru_cache(maxsize=128)
def _production(municipality: int, cache_day: int) -> MunicipalProduction:
    categories = ",".join(CROP_CATEGORIES)
    raw = _get(f"{BASE}/v3/agregados/1612/periodos/-5/variaveis/112|214", {
        "localidades": f"N6[{municipality}]", "classificacao": f"81[{categories}]",
    })
    return parse_production(raw, municipality)


def get_production(municipality: int) -> MunicipalProduction:
    return _production(municipality, int(time() // 86400))


FORECAST_PRODUCTS = {
    "39433": "oats", "39436": "bean", "39437": "bean", "39438": "bean",
    "39441": "corn", "39442": "corn", "39443": "soybean", "39445": "wheat",
}


def parse_forecast(raw, state_code: int) -> list[StateForecast]:
    if not isinstance(raw, list):
        raise IbgeUnavailable("Formato do prognóstico estadual inválido.")
    forecasts = []
    try:
        for variable in raw:
            if str(variable["id"]) != "36":
                continue
            for result in variable["resultados"]:
                category = result["classificacoes"][0]["categoria"]
                code, name = next(iter(category.items()))
                crop = FORECAST_PRODUCTS.get(str(code))
                if not crop:
                    continue
                for item in result["series"]:
                    if str(item["localidade"]["id"]) != str(state_code):
                        continue
                    for reference, value in item["serie"].items():
                        n = _value(value, "yield_kg_ha")
                        if not reference.isdecimal() or len(reference) != 6 or not 1 <= int(reference[4:]) <= 12 or n is None:
                            continue
                        forecasts.append(StateForecast(crop_id=crop, product=name, reference=reference,
                                                       harvest_year=int(reference[:4]) + 1, yield_kg_ha=n))
    except (KeyError, IndexError, TypeError, AttributeError, StopIteration) as exc:
        raise IbgeUnavailable("Série de prognóstico em formato inesperado.") from exc
    return forecasts


@lru_cache(maxsize=27)
def _forecasts(state_code: int, cache_day: int) -> list[StateForecast]:
    return parse_forecast(_get(f"{BASE}/v3/agregados/7878/periodos/-1/variaveis/36", {
        "localidades": f"N3[{state_code}]", "classificacao": f"48[{','.join(FORECAST_PRODUCTS)}]",
    }), state_code)


def get_forecasts(state_code: int) -> list[StateForecast]:
    return _forecasts(state_code, int(time() // 86400))
