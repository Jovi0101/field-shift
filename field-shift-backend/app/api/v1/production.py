from fastapi import APIRouter, HTTPException, Path, Query

from app.schemas.production import MunicipalProduction, Municipality, StateForecast
from app.services import production_service

router = APIRouter()
BRAZIL_STATES = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split()


@router.get("/municipios", response_model=list[Municipality])
def municipios(uf: str = Query(min_length=2, max_length=2)) -> list[Municipality]:
    uf = uf.upper()
    if uf not in BRAZIL_STATES:
        raise HTTPException(status_code=422, detail="UF inválida.")
    try:
        return production_service.list_municipalities(uf)
    except production_service.IbgeUnavailable as exc:
        raise HTTPException(status_code=502, detail="Municípios indisponíveis no IBGE.") from exc


@router.get("/municipios/{municipality}", response_model=MunicipalProduction)
def production(municipality: int = Path(ge=1000000, le=9999999)) -> MunicipalProduction:
    try:
        return production_service.get_production(municipality)
    except production_service.IbgeUnavailable as exc:
        raise HTTPException(status_code=502, detail="Produção municipal indisponível no IBGE.") from exc


STATE_CODES = dict(zip(
    "RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF".split(),
    (11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53),
))


@router.get("/prognostico", response_model=list[StateForecast])
def forecasts(uf: str = Query(min_length=2, max_length=2)) -> list[StateForecast]:
    code = STATE_CODES.get(uf.upper())
    if code is None:
        raise HTTPException(status_code=422, detail="UF inválida.")
    try:
        return production_service.get_forecasts(code)
    except production_service.IbgeUnavailable as exc:
        raise HTTPException(status_code=502, detail="Prognóstico estadual indisponível no IBGE.") from exc
