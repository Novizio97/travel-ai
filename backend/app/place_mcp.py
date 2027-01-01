from secrets import compare_digest
from typing import Annotated, Any, Literal, Self
from urllib.parse import urlsplit

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field, StringConstraints, model_validator
from starlette.middleware.authentication import AuthenticationMiddleware
from starlette.authentication import AuthCredentials, AuthenticationBackend, AuthenticationError, SimpleUser
from starlette.responses import JSONResponse
from starlette.applications import Starlette

from app.config import Settings
from app.db.database import get_conn
from app.services.places_service import create_or_merge_place, find_duplicate_candidates


class PlaceDetails(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    country: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    category: str | None = None
    address: str | None = None
    district: str | None = None
    description: str | None = None
    short_description: str | None = Field(default=None, description="A brief factual summary of the place.")
    opening_hours: str | None = None
    price_range: str | None = None
    food_type: str | None = Field(default=None, description="Cuisine or food type, when applicable.")
    reservation_required: Literal["yes", "no", "unknown"] = "unknown"
    maps_url: str | None = Field(default=None, description="A verified map listing for this exact place.")
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    source_urls: list[str] = Field(default_factory=list, max_length=10, description="Public pages supporting the supplied details.")

    @model_validator(mode="after")
    def validate_coordinate_pair(self) -> Self:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both coordinates or omit both.")
        return self


class McpTokenAuth(AuthenticationBackend):
    def __init__(self, token: str):
        self.token = token.encode()

    async def authenticate(self, conn):
        supplied = conn.headers.get("authorization", "").split()
        if len(supplied) != 2 or supplied[0].lower() != "bearer":
            raise AuthenticationError("Bearer token required")
        if not compare_digest(supplied[1].encode(), self.token):
            raise AuthenticationError("Invalid bearer token")
        return AuthCredentials(["authenticated"]), SimpleUser("mcp")


def unauthorized(conn, exc):
    return JSONResponse({"error": "Unauthorized"}, status_code=401, headers={"WWW-Authenticate": "Bearer"})


def create_place_mcp(settings: Settings) -> tuple[FastMCP, Starlette]:
    server = FastMCP(
        "Travel AI",
        instructions=(
            "Before calling save_place, identify the exact venue or branch and research missing essential "
            "details using available web tools. Prefer official venue pages and reliable map listings. "
            "Fill the full address, category, opening hours, price range and currency, reservation requirement, "
            "map link, coordinates, brief description and cuisine when supported and applicable. "
            "Include the supporting public URLs. Preserve explicit user details; ask if the place identity "
            "is ambiguous or sources conflict with the user's details. Never guess: omit unknown or unverified "
            "fields. If web research is unavailable, save only details the user provided."
        ),
        stateless_http=True,
        json_response=True,
        streamable_http_path="/",
    )

    @server.tool(annotations=ToolAnnotations(destructiveHint=False, idempotentHint=True, openWorldHint=False))
    def save_place(place: PlaceDetails) -> dict[str, Any]:
        """Research missing essential details for the exact venue before calling. Include sources and omit unverified fields. Saves one place, or skips a duplicate without updating it."""
        urls = [url.strip() for url in place.source_urls]
        maps_url = place.maps_url.strip() if place.maps_url else None
        for url in urls + ([maps_url] if maps_url else []):
            parts = urlsplit(url)
            if parts.scheme not in ("http", "https") or not parts.hostname or parts.username is not None:
                raise ValueError("Source and map URLs must be HTTP(S) links without credentials.")

        with get_conn(settings.db_path) as conn:
            # Hold the write reservation across lookup and insert, including concurrent MCP calls.
            conn.execute("BEGIN IMMEDIATE")
            duplicate = find_duplicate_candidates(
                conn, name=place.name, city_name=place.city, country_name=place.country,
                source_urls=urls, address=place.address,
            )
            if duplicate["matchType"] in ("strong_url", "strong_name_city"):
                return {"status": "skipped_duplicate", "placeId": duplicate["matchedPlaceId"]}
            if duplicate["matchType"] == "review_candidate":
                return {"status": "possible_duplicate", "candidates": duplicate["candidates"]}

            result = create_or_merge_place(
                conn,
                {
                    "name": place.name, "cityName": place.city, "countryName": place.country,
                    "category": place.category, "address": place.address, "description": place.description,
                    "district": place.district, "shortDescription": place.short_description,
                    "foodType": place.food_type, "reservationRequired": place.reservation_required,
                    "mapsUrl": maps_url, "lat": place.latitude, "lng": place.longitude,
                    "openingHours": place.opening_hours, "priceRange": place.price_range,
                    "sources": [{"url": url} for url in urls] or [
                        {"platform": "Manual", "label": "ChatGPT", "strength": "clue"}
                    ],
                    "inCollection": True, "isSaved": True,
                },
                actor_label="ChatGPT",
                actor_source="mcp",
                source_type="mcp",
                allow_strong_merge=False,
            )
            return {"status": "saved", "placeId": result["place"]["id"]}

    app = server.streamable_http_app()
    app.add_middleware(AuthenticationMiddleware, backend=McpTokenAuth(settings.mcp_access_token), on_error=unauthorized)
    return server, app
