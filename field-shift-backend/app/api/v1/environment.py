from fastapi import APIRouter, HTTPException, Query

from app.core.config import settings
from app.integrations.open_meteo import seasonal_client
from app.schemas.seasonal import SeasonalResponse
from app.integrations.nasa.power_client import NasaPowerError
from app.schemas.climate import ClimateResponse
from app.services import climate_service

router = APIRouter()


@router.get("/climate", response_model=ClimateResponse)
def get_climate(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
) -> ClimateResponse:
    try:
        return climate_service.get_climate(latitude, longitude)
    except NasaPowerError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/current", response_model=ClimateResponse)
def get_current_climate(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
) -> ClimateResponse:
    try:
        return climate_service.get_current_climate(latitude, longitude)
    except climate_service.NoClosedClimateMonth as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except NasaPowerError as exc:
        raise HTTPException(status_code=502, detail="Dados do ano atual indisponíveis na NASA POWER.") from exc



@router.get("/seasonal", response_model=SeasonalResponse)
def get_seasonal(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
) -> SeasonalResponse:
    if not settings.enable_noncommercial_seasonal:
        raise HTTPException(status_code=503, detail="Non-commercial seasonal forecast is disabled.")
    try:
        return seasonal_client.get_seasonal(latitude, longitude)
    except seasonal_client.SeasonalProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
