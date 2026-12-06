import type {
  ClimateResponse,
  Crop,
  Farm,
  FarmCreate,
  Municipality,
  MunicipalProduction,
  RotationAnalyzeRequest,
  RotationAnalyzeResponse,
  SeasonalResponse,
  StateForecast,
} from "../types/api";

const BASE = "/api/v1";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  createFarm: (data: FarmCreate) =>
    request<Farm>("/farms", { method: "POST", body: JSON.stringify(data) }),

  listFarms: () => request<Farm[]>("/farms"),

  getFarm: (id: string) => request<Farm>(`/farms/${encodeURIComponent(id)}`),

  getClimate: (latitude: number, longitude: number) =>
    request<ClimateResponse>(
      `/environment/climate?latitude=${latitude}&longitude=${longitude}`,
    ),

  getCurrentClimate: (latitude: number, longitude: number) =>
    request<ClimateResponse>("/environment/current?latitude=" + latitude + "&longitude=" + longitude),

  getSeasonal: (latitude: number, longitude: number, signal: AbortSignal) =>
    request<SeasonalResponse>(
      `/environment/seasonal?latitude=${latitude}&longitude=${longitude}`,
      { signal },
    ),

  getCrops: () => request<Crop[]>("/crops"),
  getMunicipalities: (uf: string, signal: AbortSignal) =>
    request<Municipality[]>("/producao/municipios?uf=" + encodeURIComponent(uf), { signal }),
  getStateForecast: (uf: string, signal: AbortSignal) =>
    request<StateForecast[]>("/producao/prognostico?uf=" + encodeURIComponent(uf), { signal }),
  getMunicipalProduction: (code: number, signal: AbortSignal) =>
    request<MunicipalProduction>("/producao/municipios/" + code, { signal }),

  analyzeRotation: (data: RotationAnalyzeRequest) =>
    request<RotationAnalyzeResponse>("/rotation/analyze", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};
