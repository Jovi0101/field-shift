"""Taxonomic identities only; no unverified optimal growth numbers."""
from app.schemas.crop import CropRead

CROPS = {
    crop.id: crop
    for crop in (
        CropRead(id="soybean", name="Soja", scientific_name="Glycine max", family="Fabaceae"),
        CropRead(id="corn", name="Milho", scientific_name="Zea mays", family="Poaceae"),
        CropRead(id="wheat", name="Trigo", scientific_name="Triticum aestivum", family="Poaceae"),
        CropRead(id="oats", name="Aveia", scientific_name="Avena spp.", family="Poaceae"),
        CropRead(id="bean", name="Feijão-comum", scientific_name="Phaseolus vulgaris", family="Fabaceae"),
    )
}


def list_crops() -> list[CropRead]:
    return list(CROPS.values())
