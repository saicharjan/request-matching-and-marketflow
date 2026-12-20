import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.v1.endpoints.marketplace import router as marketplace_router
from app.api.v1.endpoints.procurement import router as procurement_router
from app.api.v1.endpoints.simulator import router as simulator_router
from app.api.v1.endpoints.telemetry import router as telemetry_router
from app.shared.security import SecurityHardeningMiddleware


_is_prod = bool(os.environ.get("VERCEL"))

app = FastAPI(
    title="MarketFlow API",
    description="Marketplace Intelligence and Matching Platform (Module 1: Procurement, Module 2: Dispatch Simulator)",
    version="0.3.0",
    # Disable public interactive OpenAPI/Redoc enumeration in production
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    openapi_url=None if _is_prod else "/openapi.json",
)

cors_origins = [
    "https://marketflow-platform.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
extra_origin = os.environ.get("FRONTEND_ORIGIN")
if extra_origin:
    cors_origins.extend([o.strip() for o in extra_origin.split(",") if o.strip()])

app.add_middleware(SecurityHardeningMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "x-admin-key"],
    expose_headers=[
        "Content-Security-Policy",
        "Strict-Transport-Security",
        "X-Frame-Options",
        "X-Content-Type-Options",
        "Permissions-Policy",
        "Cache-Control",
        "Retry-After",
    ],
)

app.include_router(health_router)
app.include_router(marketplace_router)
app.include_router(procurement_router)
app.include_router(simulator_router)
app.include_router(telemetry_router)
