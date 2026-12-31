from __future__ import annotations

import ipaddress
import re
import socket
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

TRACKING_QUERY_KEYS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "igshid",
    "igsh",
    "si",
    "is_from_webapp",
    "sender_device",
    "_r",
    "_t",
    "tt_from",
}

SOCIAL_VIDEO_DOMAINS = (
    "tiktok.com",
    "vt.tiktok.com",
    "vm.tiktok.com",
    "instagram.com",
    "instagr.am",
)


def detect_platform(url: str | None) -> str:
    if not url:
        return "Manual"
    host = (urlparse(url).hostname or "").lower()
    if "tiktok.com" in host:
        return "TikTok"
    if "instagram.com" in host or "instagr.am" in host:
        return "Instagram"
    if "t.me" in host or "telegram." in host:
        return "Telegram"
    return "Website"


def is_restricted_media_platform(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return any(host == dom or host.endswith(f".{dom}") for dom in SOCIAL_VIDEO_DOMAINS)


def canonicalize_url(raw_url: str) -> str:
    raw = raw_url.strip()
    if not raw:
        return ""
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "https").lower()
    netloc = (parsed.netloc or "").lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    path = re.sub(r"/+$", "", parsed.path or "")
    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in TRACKING_QUERY_KEYS
    ]
    kept_params.sort()
    query = urlencode(kept_params)
    return urlunparse((scheme, netloc, path, "", query, ""))


def validate_public_url(raw_url: str, resolve_dns: bool = True) -> tuple[bool, str, str]:
    """Validate that a URL is public HTTP(S) and does not point to private/loopback networks."""
    url = raw_url.strip()
    if not url:
        return False, "", "URL kosong."
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        return False, "", "Hanya URL http:// atau https:// yang diizinkan."
    host = parsed.hostname
    if not host:
        return False, "", "Hostname URL tidak valid."

    lower_host = host.lower()
    if lower_host in ("localhost", "localhost.localdomain") or lower_host.endswith(".local"):
        return False, "", "URL ke host lokal tidak diizinkan."

    def _is_forbidden_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
        return (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        )

    try:
        ip_literal = ipaddress.ip_address(lower_host)
        if _is_forbidden_ip(ip_literal):
            return False, "", "Alamat IP privat/lokal tidak diizinkan."
    except ValueError:
        if resolve_dns:
            try:
                infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
                for info in infos:
                    addr_str = info[4][0]
                    ip_obj = ipaddress.ip_address(addr_str)
                    if _is_forbidden_ip(ip_obj):
                        return False, "", "URL mengarah ke alamat jaringan privat/lokal."
            except socket.gaierror:
                # DNS lookup may fail offline; allow canonical URL recording without fetching
                pass

    return True, canonicalize_url(url), ""


def extract_urls_from_text(text: str) -> list[str]:
    pattern = re.compile(r"https?://[^\s<>\"'()]+", re.IGNORECASE)
    found = pattern.findall(text or "")
    cleaned: list[str] = []
    for item in found:
        stripped = item.rstrip(".,;:!?]")
        if stripped not in cleaned:
            cleaned.append(stripped)
    return cleaned
