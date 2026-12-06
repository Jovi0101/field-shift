from fastapi import APIRouter, HTTPException

from app.integrations.nasa.power_client import NasaPowerError
from app.repositories.farm_repository import farm_repository
from app.schemas.rotation import RotationAnalyzeRequest, RotationAnalyzeResponse
from app.services import rotation_service

router = APIRouter()


@router.post("/analyze", response_model=RotationAnalyzeResponse)
def analyze_rotation(payload: RotationAnalyzeRequest) -> RotationAnalyzeResponse:
    farm = farm_repository.get(payload.farm_id)
    if farm is None:
        raise HTTPException(status_code=404, detail="Farm not found")
    try:
        return rotation_service.analyze(farm, payload.plans)
    except NasaPowerError as exc:
        raise HTTPException(status_code=502, detail="NASA POWER daily data is unavailable. No rotation analysis was generated.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
