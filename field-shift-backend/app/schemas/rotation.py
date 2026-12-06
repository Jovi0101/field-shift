"""Compare user-provided crop calendars against historical local weather."""
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.crop import CropId


class Planting(BaseModel):
    model_config = ConfigDict(extra="forbid")

    crop_id: CropId
    start: date
    end: date
    wheat_rs_rainfed: bool = False

    @model_validator(mode="after")
    def validate_window(self) -> "Planting":
        if not 1900 <= self.start.year <= 2100 or not 1900 <= self.end.year <= 2100:
            raise ValueError("Use calendar years between 1900 and 2100.")
        if not 0 <= (self.end - self.start).days < 366:
            raise ValueError("Each crop needs an ordered window of 1 to 366 days.")
        if self.wheat_rs_rainfed and (self.crop_id != "wheat" or (self.end - self.start).days < 19):
            raise ValueError("The rainfed wheat criterion needs a wheat window of at least 20 days.")
        return self


class RotationPlan(BaseModel):
    name: str = Field(min_length=1, max_length=70)
    plantings: list[Planting] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def ordered_plantings(self) -> "RotationPlan":
        if any(b.start <= a.end for a, b in zip(self.plantings, self.plantings[1:])):
            raise ValueError("Crop windows within a plan must be chronological and must not overlap.")
        return self


class RotationAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    farm_id: str = Field(min_length=1, max_length=120)
    plans: list[RotationPlan] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def shared_horizon(self) -> "RotationAnalyzeRequest":
        start_year = min(p.plantings[0].start.year for p in self.plans)
        end_year = max(p.plantings[-1].end.year for p in self.plans)
        if end_year - start_year > 3:
            raise ValueError("Compare plans within at most four calendar years.")
        return self


class HistoricalSample(BaseModel):
    start: date
    end: date
    rainfall_mm: float
    longest_dry_streak_days: int
    cold_days: int
    hottest_day_c: float
    wettest_5_days_mm: float | None
    maturity_rainfall_mm: float | None = None


class CropReplay(BaseModel):
    planting: Planting
    family: str
    historical_samples: list[HistoricalSample]


class RotationComparison(BaseModel):
    name: str
    same_family_transitions: int
    crops: list[CropReplay]


class RotationAnalyzeResponse(BaseModel):
    farm_id: str
    source: str = "NASA POWER daily"
    source_url: str = "https://power.larc.nasa.gov/docs/services/api/temporal/daily/"
    candidate_start_years: list[int]
    plans: list[RotationComparison]
