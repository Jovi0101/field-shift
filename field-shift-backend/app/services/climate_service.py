"""Histórico mensal da NASA POWER, sem dados de demonstração."""
from calendar import monthrange
from datetime import date
from functools import lru_cache
from math import isfinite

from app.integrations.nasa.power_client import NasaPowerError, fetch_monthly_point
from app.schemas.climate import ClimateResponse, Location, MonthlyClimate

PERIOD_YEARS = 5
# END_YEAR só vale se tiver os 12 meses: ano incompleto distorce a média.
REQUIRED_END_YEAR_MONTHS = 12
MISSING = -999.0  # fill_value da NASA POWER


class NoClosedClimateMonth(Exception):
    """Não há mês fechado do ano corrente em janeiro."""


def _climate_period(today: date | None = None) -> tuple[int, int]:
    """Últimos cinco anos completos."""
    end_year = (today or date.today()).year - 1
    return end_year - (PERIOD_YEARS - 1), end_year


def _today() -> date:
    return date.today()


def get_current_climate(latitude: float, longitude: float) -> ClimateResponse:
    today = _today()
    if today.month == 1:
        raise NoClosedClimateMonth("Ainda não há meses completos no ano atual.")
    # NASA pode publicar meses passados com atraso; renova a consulta a cada dia.
    return _get_current_climate(round(latitude, 3), round(longitude, 3), today)


@lru_cache(maxsize=256)
def _get_current_climate(latitude: float, longitude: float, today: date) -> ClimateResponse:
    raw = _fetch_months(latitude, longitude, today.year, today.year)
    return _normalize(
        raw, latitude, longitude, today.year, today.year, last_month=today.month - 1
    )


def get_climate(latitude: float, longitude: float) -> ClimateResponse:
    start_year, end_year = _climate_period()
    # A grade da NASA POWER tem ~0.5°; arredondar evita chamadas repetidas para o mesmo ponto.
    lat, lon = round(latitude, 3), round(longitude, 3)
    try:
        return _get_real_climate(lat, lon, start_year, end_year)
    except NasaPowerError:
        # Recua o período histórico uma vez. O ano corrente nunca usa esse fallback.
        return _get_real_climate(lat, lon, start_year - 1, end_year - 1)


def _fetch_months(latitude: float, longitude: float, start_year: int, end_year: int) -> dict:
    try:
        return fetch_monthly_point(latitude, longitude, start_year, end_year)
    except ValueError as exc:
        raise NasaPowerError("A NASA POWER retornou uma resposta inválida.") from exc


@lru_cache(maxsize=256)
def _get_real_climate(latitude: float, longitude: float, start_year: int, end_year: int) -> ClimateResponse:
    raw = _fetch_months(latitude, longitude, start_year, end_year)
    climate = _normalize(raw, latitude, longitude, start_year, end_year)
    end_year_months = sum(1 for m in climate.monthly if m.month.startswith(f"{end_year}-"))
    if end_year_months < REQUIRED_END_YEAR_MONTHS:
        raise NasaPowerError(
            f"NASA POWER has only {end_year_months}/12 valid months for {end_year}; the year is not complete yet"
        )
    return climate


def _is_valid_number(value: object, fill: float) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and isfinite(value)
        and value != MISSING
        and value != fill
    )


def _normalize(
    raw: dict, latitude: float, longitude: float, start_year: int, end_year: int, *, last_month: int = 12
) -> ClimateResponse:
    """Converte chaves YYYYMM válidas, ignorando YYYY13, faltas e meses ainda abertos."""
    try:
        params = raw["properties"]["parameter"]
        temps, precs = params["T2M"], params["PRECTOTCORR"]
        if not isinstance(temps, dict) or not isinstance(precs, dict):
            raise TypeError("invalid monthly series")
    except (KeyError, TypeError) as exc:
        raise NasaPowerError("A NASA POWER não retornou as séries de temperatura e chuva.") from exc

    header = raw.get("header")
    fill = header.get("fill_value", MISSING) if isinstance(header, dict) else MISSING
    if not isinstance(fill, (int, float)) or not isfinite(fill):
        fill = MISSING

    monthly: list[MonthlyClimate] = []
    coverage_days: list[int] = []
    for year in range(start_year, end_year + 1):
        for month in range(1, (last_month if year == end_year else 12) + 1):
            key = f"{year:04d}{month:02d}"
            t, p = temps.get(key), precs.get(key)
            if not _is_valid_number(t, fill) or not _is_valid_number(p, fill) or p < 0:
                continue
            monthly.append(MonthlyClimate(
                month=f"{year:04d}-{month:02d}", temperature_c=t, precipitation_mm_day=p
            ))
            coverage_days.append(monthrange(year, month)[1])

    if not monthly:
        raise NasaPowerError("A NASA POWER ainda não tem dados mensais válidos para este local e período.")

    current_year_only = start_year == end_year and last_month < 12
    # O histórico mantém o cálculo anterior. No ano corrente, pondera pelo número de dias publicados.
    weights = coverage_days if current_year_only else [1] * len(monthly)
    count = sum(weights)
    return ClimateResponse(
        location=Location(latitude=latitude, longitude=longitude),
        period=str(end_year) if current_year_only else f"{start_year}-{end_year}",
        temperature_avg_c=round(sum(m.temperature_c * w for m, w in zip(monthly, weights)) / count, 2),
        precipitation_avg_mm_day=round(sum(m.precipitation_mm_day * w for m, w in zip(monthly, weights)) / count, 2),
        monthly=monthly,
    )
