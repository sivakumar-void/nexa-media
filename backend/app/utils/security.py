"""Filename, extension, id and SSRF validation helpers."""
import ipaddress
import re
import socket
import uuid
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from .. import config

_ID_RE = re.compile(r"^[a-f0-9]{32}$")
_SAFE_CHARS = re.compile(r"[^A-Za-z0-9._ -]")


class ValidationFailed(ValueError):
    """Raised for any user-input problem; routes translate it into HTTP 400/422."""


def new_id() -> str:
    return uuid.uuid4().hex


def validate_id(value: str) -> str:
    if not isinstance(value, str) or not _ID_RE.match(value):
        raise ValidationFailed("Invalid identifier.")
    return value


def safe_filename(name: Optional[str], fallback: str = "file") -> str:
    """Strip directories and unsafe characters. Never returns an empty or hidden name."""
    base = Path((name or "").replace("\\", "/")).name
    base = _SAFE_CHARS.sub("_", base).strip(" .")
    base = re.sub(r"_{2,}", "_", base)
    if not base:
        base = fallback
    return base[:120]


def extension_of(name: str) -> str:
    return Path(name).suffix.lower()


def validate_upload_name(name: str, allow_video: bool = True) -> str:
    ext = extension_of(name or "")
    allowed = config.ALLOWED_UPLOAD_EXTENSIONS if allow_video else config.AUDIO_EXTENSIONS
    if ext not in allowed:
        pretty = ", ".join(sorted(e.lstrip(".").upper() for e in allowed))
        raise ValidationFailed(f"Unsupported file type '{ext or 'none'}'. Allowed: {pretty}.")
    return ext


# --------------------------------------------------------------------------- SSRF

def _is_public_ip(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    return not (
        addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_multicast
        or addr.is_reserved or addr.is_unspecified
        or (addr.version == 6 and addr.ipv4_mapped is not None and not _is_public_ip(str(addr.ipv4_mapped)))
    )


def _host_matches(host: str, domains: set) -> bool:
    return any(host == d or host.endswith("." + d) for d in domains)


def validate_remote_url(url: str) -> str:
    """Validate a user supplied media URL and return the (stripped) URL.

    Rules: http/https only, no credentials, standard ports, hostname must resolve only to
    public IPs, optional host allow-list, and known streaming platforms are refused because
    NEXA MEDIA only handles direct media files (never DRM / platform-restricted content).
    """
    if not isinstance(url, str) or not url.strip():
        raise ValidationFailed("Please enter a URL.")
    url = url.strip()
    if len(url) > 2048:
        raise ValidationFailed("URL is too long.")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValidationFailed("Only http and https URLs are supported.")
    if not parsed.hostname:
        raise ValidationFailed("URL has no host.")
    if parsed.username or parsed.password:
        raise ValidationFailed("URLs with embedded credentials are not allowed.")
    if parsed.port not in (None, 80, 443, 8080, 8443):
        raise ValidationFailed("This URL port is not allowed.")

    host = parsed.hostname.lower().rstrip(".")
    if _host_matches(host, config.BLOCKED_PLATFORM_HOSTS):
        raise ValidationFailed(
            "This is a streaming/social platform page. NEXA MEDIA only processes direct links "
            "to media files you are authorized to use, or files you upload yourself."
        )
    if config.ALLOWED_REMOTE_HOSTS and not _host_matches(host, config.ALLOWED_REMOTE_HOSTS):
        raise ValidationFailed("This host is not on the server's allowed-hosts list.")

    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80),
                                   proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ValidationFailed("Could not resolve the URL's host.")
    ips = {i[4][0] for i in infos}
    if not ips or not all(_is_public_ip(ip) for ip in ips):
        raise ValidationFailed("URLs pointing to private or internal addresses are not allowed.")
    return url
