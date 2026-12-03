"""Opt-in Next.js/FastAPI verification using only the worker test database."""

import os
import socket
import subprocess
import time
from pathlib import Path

import httpx
import pytest

from app.services import product_embedding_service, product_service

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        os.environ.get("RUN_RECOMMENDATION_STREAMING_TEST") != "1",
        reason="Opt in to launching a disposable Next.js/FastAPI test stack",
    ),
]


def _port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _ready(url, process, log):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        if process.poll() is not None:
            pytest.fail(log.read_text()[-4000:])
        try:
            if httpx.get(url, timeout=2).status_code < 500:
                return
        except httpx.HTTPError:
            pass
        time.sleep(0.2)
    pytest.fail(log.read_text()[-4000:])


def test_real_cards_stream_and_failures_do_not_hide_product(app, worker_database_url, tmp_path):
    root = Path(__file__).resolve().parents[2]
    next_env = root / "frontend/next-env.d.ts"
    next_env_before = next_env.read_bytes()
    for pid, name, stock in (
        ("streaming-source", "Streaming Source Candle", 3),
        ("streaming-candidate", "Suggested Candle", 0),
    ):
        product_service.create_product(
            {"id": pid, "name_en": name, "name_bg": name, "price_cents": 2500, "stock": stock}
        )

    class FakeProvider:
        def embed(self, texts):
            return [[1, 0] for _ in texts]

    product_embedding_service.refresh_embeddings(
        FakeProvider(), model="streaming-fake", revision="v1"
    )
    mode, state = tmp_path / "mode", tmp_path / "state"
    mode.write_text("normal")
    runner = tmp_path / "recommendation_smoke_api.py"
    runner.write_text("""
import asyncio
import os
from pathlib import Path
from fastapi.responses import JSONResponse
from app.main import create_app
app = create_app()
@app.middleware("http")
async def test_recommendation_behavior(request, call_next):
    if request.url.path.endswith("/recommendations"):
        mode = Path(os.environ["RECOMMENDATION_TEST_MODE"]).read_text()
        if mode == "delay":
            state = Path(os.environ["RECOMMENDATION_TEST_STATE"])
            state.write_text("pending")
            await asyncio.sleep(5)
            state.write_text("resolved")
        elif mode == "error":
            error = {"code": "SERVICE_UNAVAILABLE", "message": "Unavailable", "details": None}
            return JSONResponse({"error": error}, status_code=503)
        elif mode == "empty":
            return JSONResponse({"products": [], "total": 0, "page": 1, "limit": 4})
    return await call_next(request)
""")
    backend_port, frontend_port = _port(), _port()
    backend_url = f"http://127.0.0.1:{backend_port}"
    frontend_url = f"http://127.0.0.1:{frontend_port}"
    env = {
        **os.environ,
        "DATABASE_URL": worker_database_url,
        "ANALYTICS_ENABLED": "false",
        "COURIER_POLLING_ENABLED": "false",
        "EMAIL_PROVIDER": "console",
        "PRODUCT_SEMANTIC_ENABLED": "true",
        "PRODUCT_EMBEDDING_MODEL": "streaming-fake",
        "PRODUCT_EMBEDDING_REVISION": "v1",
        "R2_BUCKET": "",
        "R2_ENDPOINT_URL": "",
        "STATIC_FILE_PATH": str(tmp_path / "static"),
        "VIDEO_UPLOAD_TEMP_PATH": str(tmp_path / "video"),
        "PYTHONPATH": str(root),
        "RECOMMENDATION_TEST_MODE": str(mode),
        "RECOMMENDATION_TEST_STATE": str(state),
    }
    processes = []
    try:
        backend_log = tmp_path / "backend.log"
        with backend_log.open("w") as log:
            processes.append(
                subprocess.Popen(
                    [
                        str(root / ".venv/bin/uvicorn"),
                        "recommendation_smoke_api:app",
                        "--app-dir",
                        str(tmp_path),
                        "--port",
                        str(backend_port),
                    ],
                    cwd=root,
                    env=env,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                )
            )
        _ready(f"{backend_url}/v1/health", processes[-1], backend_log)
        frontend_log = tmp_path / "frontend.log"
        with frontend_log.open("w") as log:
            processes.append(
                subprocess.Popen(
                    [
                        "node",
                        "node_modules/next/dist/bin/next",
                        "dev",
                        "--port",
                        str(frontend_port),
                    ],
                    cwd=root / "frontend",
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    env={
                        **env,
                        "NEXT_DIST_DIR": ".next-dev",
                        "NEXT_PUBLIC_USE_MOCK_API": "false",
                        "API_INTERNAL_URL": backend_url,
                        "NEXT_PUBLIC_API_URL": backend_url,
                    },
                )
            )
        _ready(f"{frontend_url}/en/products/streaming-source", processes[-1], frontend_log)
        heading = 'id="product-recommendations-heading"'
        with httpx.Client(timeout=60, headers={"User-Agent": "Mozilla/5.0"}) as client:
            for locale, title in (("en", "Suggested for you"), ("bg", "Предложения за вас")):
                response = client.get(f"{frontend_url}/{locale}/products/streaming-source")
                assert response.status_code == 200
                assert heading in response.text and title in response.text
                assert f'href="/{locale}/products/streaming-candidate"' in response.text
            mode.write_text("delay")
            main_before_recommendations, body = False, ""
            with client.stream("GET", f"{frontend_url}/en/products/streaming-source") as response:
                for chunk in response.iter_text():
                    body += chunk
                    if "<h1" in body and "Streaming Source Candle" in body and heading not in body:
                        if state.exists() and state.read_text() == "pending":
                            main_before_recommendations = True
                assert main_before_recommendations, "Main product waited for recommendations"
                assert heading in body
            for behavior in ("empty", "error"):
                mode.write_text(behavior)
                response = client.get(f"{frontend_url}/en/products/streaming-source")
                assert response.status_code == 200
                assert "<h1" in response.text and "Streaming Source Candle" in response.text
                assert heading not in response.text
    finally:
        for process in reversed(processes):
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
        generated = next_env_before.replace(b"./.next/types/", b"./.next-dev/types/")
        if next_env.read_bytes() == generated:
            next_env.write_bytes(next_env_before)
