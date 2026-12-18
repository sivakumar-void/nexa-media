"""Pydantic request models. Server-side validation lives here and in services."""
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

AudioFormat = Literal["mp3", "wav", "m4a", "aac"]
Quality = Literal["low", "medium", "high", "best"]


class UrlRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)


class MediaInfoRequest(BaseModel):
    url: Optional[str] = Field(None, max_length=2048)
    file_id: Optional[str] = Field(None, min_length=32, max_length=32)

    @field_validator("file_id")
    @classmethod
    def _hex(cls, v):
        if v is not None and not all(c in "0123456789abcdef" for c in v):
            raise ValueError("invalid file id")
        return v


class MediaProcessRequest(MediaInfoRequest):
    resolution: int = Field(720, description="Target max height: 360, 480, 720 or 1080")
    output: Literal["mp4"] = "mp4"


class Effects(BaseModel):
    """Every effect is optional and independent: leave a field at its default to disable it."""
    fade_in: float = Field(0, ge=0, le=60, description="Fade-in seconds (0 = off)")
    fade_out: float = Field(0, ge=0, le=60, description="Fade-out seconds (0 = off)")
    volume_db: float = Field(0, ge=-30, le=30, description="Gain in dB (0 = off)")
    speed: float = Field(1.0, ge=0.5, le=2.0, description="Tempo multiplier (1 = off)")
    remove_silence: bool = False


class ConvertRequest(Effects):
    file_id: str = Field(..., min_length=32, max_length=32)
    output_format: AudioFormat = "mp3"
    quality: Quality = "high"


class TrimRequest(Effects):
    file_id: str = Field(..., min_length=32, max_length=32)
    start: float = Field(..., ge=0, description="Start in seconds")
    end: float = Field(..., gt=0, description="End in seconds")
    output_format: AudioFormat = "mp3"
    quality: Quality = "high"


class PreviewRequest(TrimRequest):
    pass


class EffectsRequest(ConvertRequest):
    start: Optional[float] = Field(None, ge=0)
    end: Optional[float] = Field(None, gt=0)
