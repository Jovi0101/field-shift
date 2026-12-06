from pydantic import BaseModel

from app.schemas.crop import CropId


class Municipality(BaseModel):
    code: int
    name: str


class AnnualCropProduction(BaseModel):
    year: int
    yield_kg_ha: float | None = None
    production_t: float | None = None


class CropProduction(BaseModel):
    crop_id: CropId
    years: list[AnnualCropProduction]


class MunicipalProduction(BaseModel):
    municipality: Municipality
    crops: list[CropProduction]


class StateForecast(BaseModel):
    crop_id: CropId
    product: str
    reference: str
    harvest_year: int
    yield_kg_ha: float
