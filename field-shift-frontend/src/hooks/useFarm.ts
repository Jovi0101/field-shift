import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { Crop, CropId, Farm, FarmCreate } from "../types/api";

export type FarmDraft = Omit<FarmCreate, "latitude" | "longitude" | "crop_id"> & {
  latitude: number | null;
  longitude: number | null;
  crop_id: CropId | "";
};

export type LocationStatus =
  | { state: "idle" | "locating" | "located" | "manual" }
  | { state: "error"; message: string };

const INITIAL_FORM: FarmDraft = {
  name: "", latitude: null, longitude: null, area_hectares: 0,
  soil_type: "clay", irrigation: false, crop_id: "",
};

export function useFarm(onCreated: (farm: Farm) => void) {
  const [form, setForm] = useState<FarmDraft>(INITIAL_FORM);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>({ state: "idle" });
  const locationRequest = useRef(0);

  useEffect(() => {
    let active = true;
    setCatalogError(false);
    api.getCrops().then((data) => {
      if (!active) return;
      setCrops(data);
      setCatalogError(data.length === 0);
    }).catch(() => { if (active) setCatalogError(true); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => () => { locationRequest.current += 1; }, []);

  const setField = <K extends keyof FarmDraft>(key: K, value: FarmDraft[K]) => {
    if (key === "latitude" || key === "longitude") {
      locationRequest.current += 1;
      setLocationStatus({ state: "manual" });
    }
    setForm((current) => ({ ...current, [key]: value }));
  };

  function locateCurrentPosition() {
    if (!navigator.geolocation) {
      setLocationStatus({ state: "error", message: "Localização indisponível. Digite as coordenadas." });
      return;
    }
    const requestId = ++locationRequest.current;
    setLocationStatus({ state: "locating" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (locationRequest.current !== requestId) return;
        setForm((current) => ({ ...current, latitude: coords.latitude, longitude: coords.longitude }));
        setLocationStatus({ state: "located" });
      },
      () => {
        if (locationRequest.current === requestId) {
          setLocationStatus({ state: "error", message: "Não foi possível localizar. Digite as coordenadas." });
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { latitude, longitude, crop_id } = form;
    if (!crop_id || !crops.some((c) => c.id === crop_id)) {
      setError("Escolha uma cultura da lista.");
      return;
    }
    if (latitude === null || longitude === null) {
      setError("Informe a localização da fazenda.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onCreated(await api.createFarm({ ...form, name: form.name.trim(), latitude, longitude, crop_id }));
    } catch {
      setError("Não foi possível cadastrar a fazenda. Confira os dados e tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return { form, crops, catalogError, retryCatalog: () => setAttempt((n) => n + 1), loading, error,
    locationStatus, setField, locateCurrentPosition, submit };
}
