"""Temporary file registry on disk with TTL cleanup.

Every stored file is `<dir>/<file_id>.<ext>` plus a `<file_id>.json` sidecar holding the
display name and mime type. IDs are 32 hex chars, so they can never traverse directories.
"""
import json
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from .. import config
from .security import ValidationFailed, new_id, validate_id

log = logging.getLogger("nexa.storage")


@dataclass
class StoredFile:
    file_id: str
    path: Path
    display_name: str
    mime: str
    size: int


def _sidecar(path: Path) -> Path:
    return path.with_suffix(".json")


def register(directory: Path, file_id: str, ext: str, display_name: str, mime: str) -> Path:
    path = directory / f"{file_id}.{ext.lstrip('.')}"
    _sidecar(path).write_text(json.dumps({"display_name": display_name, "mime": mime}))
    return path


def new_path(directory: Path, ext: str) -> "tuple[str, Path]":
    fid = new_id()
    return fid, directory / f"{fid}.{ext.lstrip('.')}"


def find(file_id: str, directory: Optional[Path] = None) -> StoredFile:
    """Locate a stored file by id in outputs (default) or the given directory."""
    validate_id(file_id)
    dirs = [directory] if directory else [config.OUTPUT_DIR, config.UPLOAD_DIR]
    for d in dirs:
        for p in d.glob(f"{file_id}.*"):
            if p.suffix == ".json":
                continue
            meta = {}
            sc = _sidecar(p)
            if sc.exists():
                try:
                    meta = json.loads(sc.read_text())
                except (OSError, ValueError):
                    meta = {}
            return StoredFile(file_id, p, meta.get("display_name", p.name),
                              meta.get("mime", "application/octet-stream"), p.stat().st_size)
    raise ValidationFailed("File not found or expired.")


def delete(file_id: str) -> int:
    validate_id(file_id)
    removed = 0
    for d in (config.OUTPUT_DIR, config.UPLOAD_DIR):
        for p in d.glob(f"{file_id}.*"):
            try:
                p.unlink()
                removed += 1
            except OSError:
                log.warning("could not delete %s", p)
    return removed


def purge_expired(now: Optional[float] = None) -> int:
    now = now or time.time()
    removed = 0
    for d in (config.OUTPUT_DIR, config.UPLOAD_DIR):
        for p in d.iterdir():
            if p.name == ".gitkeep" or not p.is_file():
                continue
            try:
                if now - p.stat().st_mtime > config.FILE_TTL_SECONDS:
                    p.unlink()
                    removed += 1
            except OSError:
                pass
    return removed
