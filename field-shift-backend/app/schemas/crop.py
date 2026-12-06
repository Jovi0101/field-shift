"""Taxonomic identity exposed by the crop catalog."""
from typing import Literal

from pydantic import BaseModel

CropId = Literal["soybean", "corn", "wheat", "oats", "bean"]


class CropRead(BaseModel):
    id: CropId
    name: str
    scientific_name: str
    family: str
