import type { FormEvent } from "react";
import type { FarmDraft, LocationStatus } from "../../hooks/useFarm";
import type { Crop } from "../../types/api";
import { FarmLocationMap } from "./FarmLocationMap";
import { SoilForm } from "./SoilForm";

interface Props {
  form: FarmDraft;
  crops: Crop[];
  catalogError: boolean;
  onRetryCatalog: () => void;
  loading: boolean;
  error: string | null;
  locationStatus: LocationStatus;
  onFieldChange: <K extends keyof FarmDraft>(key: K, value: FarmDraft[K]) => void;
  onUseCurrentLocation: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function FarmForm({ form, crops, catalogError, onRetryCatalog, loading, error,
  locationStatus, onFieldChange, onUseCurrentLocation, onSubmit }: Props) {
  return (
    <form className="farm-form card" onSubmit={onSubmit}>
      <h2>Cadastrar fazenda</h2>
      <fieldset className="form-section">
        <div className="form-grid">
          <label>Nome da fazenda
            <input value={form.name} maxLength={120} onChange={(e) => onFieldChange("name", e.target.value)} required />
          </label>
          <label>Área (ha)
            <input type="number" min="0.1" step="any" value={form.area_hectares || ""}
              onChange={(e) => onFieldChange("area_hectares", Number(e.target.value))} required />
          </label>
          <label>Cultura atual
            <select required value={form.crop_id} disabled={!crops.length} onChange={(e) =>
              onFieldChange("crop_id", crops.find((c) => c.id === e.target.value)?.id ?? "")}>
              <option value="" disabled>{crops.length ? "Selecione uma cultura" : "Carregando culturas…"}</option>
              {crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </div>
        {catalogError && <p role="alert">Catálogo indisponível.{" "}
          <button className="back-button" type="button" onClick={onRetryCatalog}>Tentar novamente</button></p>}
      </fieldset>
      <FarmLocationMap latitude={form.latitude} longitude={form.longitude} status={locationStatus}
        onLatitudeChange={(value) => onFieldChange("latitude", value)}
        onLongitudeChange={(value) => onFieldChange("longitude", value)} onUseCurrentLocation={onUseCurrentLocation} />
      <SoilForm soilType={form.soil_type} irrigation={form.irrigation}
        onSoilTypeChange={(value) => onFieldChange("soil_type", value)}
        onIrrigationChange={(value) => onFieldChange("irrigation", value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary-action" type="submit" disabled={loading || !crops.length}>
        {loading ? "Cadastrando…" : "Continuar"}
      </button>
    </form>
  );
}
