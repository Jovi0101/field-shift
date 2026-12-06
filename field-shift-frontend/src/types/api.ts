// Espelho dos schemas Pydantic em field-shift-backend/app/schemas/.
// Se mudar um lado, mude o outro no MESMO pull request.

export type SoilType = "clay" | "sandy" | "loam" | "silt";

export type CropId = "soybean" | "corn" | "wheat" | "oats" | "bean";

export interface FarmCreate {
  name: string;
  latitude: number;
  longitude: number;
  area_hectares: number;
  soil_type: SoilType;
  irrigation: boolean;
  crop_id: CropId;
}

export interface Farm extends FarmCreate {
  id: string;
}

export interface MonthlyClimate {
  month: string; // YYYY-MM
  temperature_c: number;
  precipitation_mm_day: number;
}

export interface ClimateResponse {
  location: { latitude: number; longitude: number };
  period: string;
  temperature_avg_c: number;
  precipitation_avg_mm_day: number;
  monthly: MonthlyClimate[];
  source: string;
  is_mock: boolean;
}

export interface Planting {
  crop_id: string;
  start: string;
  end: string;
  wheat_rs_rainfed: boolean;
}

export interface RotationPlan {
  name: string;
  plantings: Planting[];
}

export interface RotationAnalyzeRequest {
  farm_id: string;
  plans: RotationPlan[];
}

export interface HistoricalSample {
  start: string;
  end: string;
  rainfall_mm: number;
  longest_dry_streak_days: number;
  cold_days: number;
  hottest_day_c: number;
  wettest_5_days_mm: number | null;
  maturity_rainfall_mm: number | null;
}

export interface CropReplay {
  planting: Planting;
  family: string;
  historical_samples: HistoricalSample[];
}

export interface RotationAnalyzeResponse {
  farm_id: string;
  source: string;
  source_url: string;
  candidate_start_years: number[];
  plans: Array<{
    name: string;
    same_family_transitions: number;
    crops: CropReplay[];
  }>;
}


export interface Crop {
  id: CropId;
  name: string;
  scientific_name: string;
  family: string;
}

export interface SeasonalResponse {
  source: "Open-Meteo";
  model: "ECMWF SEAS5";
  approximate_resolution_km: number;
  fetched_at: string;
  months: Array<{
    month: string;
    precipitation_mm: number | null;
    precipitation_anomaly_mm: number | null;
    temperature_anomaly_c: number | null;
  }>;
}

export interface Municipality {
  code: number;
  name: string;
}

export interface AnnualCropProduction {
  year: number;
  yield_kg_ha: number | null;
  production_t: number | null;
}

export interface MunicipalProduction {
  municipality: Municipality;
  crops: Array<{ crop_id: CropId; years: AnnualCropProduction[] }>;
}

export interface StateForecast {
  crop_id: CropId;
  product: string;
  reference: string;
  harvest_year: number;
  yield_kg_ha: number;
}
