import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.v1.endpoints.procurement import router as procurement_router
from app.api.v1.endpoints.simulator import router as simulator_router
from app.api.v1.endpoints.telemetry import router as telemetry_router


app = FastAPI(
    title="MarketFlow API",
    description="Marketplace Intelligence and Matching Platform (Module 1: Procurement, Module 2: Dispatch Simulator)",
    version="0.2.0",
)

cors_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
extra_origin = os.environ.get("FRONTEND_ORIGIN")
if extra_origin:
    cors_origins.append(extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(procurement_router)
app.include_router(simulator_router)
app.include_router(telemetry_router)
