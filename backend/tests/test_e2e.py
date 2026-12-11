"""Tests de integración contra el stack levantado con `docker compose up`.

    cd backend
    uv run pytest

El primer administrador se crea con el comando del servidor (como en producción);
el resto de usuarios los crea ese administrador por la API. Todos los emails son
aleatorios, así que los tests se pueden repetir sin limpiar la BD.
"""

import json
import os
import secrets
import subprocess
import threading
import time
import uuid
from pathlib import Path

import httpx
import pymupdf
import pytest

API = os.environ.get("API_URL", "http://localhost:8000")
REPO_ROOT = Path(__file__).resolve().parents[2]


def _api_available() -> bool:
    try:
        return httpx.get(f"{API}/api/health", timeout=2).status_code == 200
    except httpx.HTTPError:
        return False


# En CI (REQUIRE_API=1) una API caída debe fallar, no saltarse en silencio
if os.environ.get("REQUIRE_API") and not _api_available():
    raise RuntimeError(f"La API no responde en {API}")

pytestmark = pytest.mark.skipif(not _api_available(), reason=f"La API no responde en {API}")


# --- Utilidades ------------------------------------------------------------------


def random_email(prefix: str = "test") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


def login(email: str, password: str) -> httpx.Client:
    client = httpx.Client(base_url=API, timeout=10)
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return client


def make_pdf(text: str) -> bytes:
    doc = pymupdf.open()
    doc.new_page().insert_text((72, 72), text)
    return doc.tobytes()


def upload(client: httpx.Client, text: str = "factura") -> dict:
    res = client.post("/api/documents", files={"file": ("f.pdf", make_pdf(text), "application/pdf")})
    assert res.status_code == 202, res.text
    return res.json()


# Con el modelo de visión activado cada factura tarda varios segundos más
def wait_for_status(client: httpx.Client, doc_id: str, status: str, timeout: float = 180) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        doc = client.get(f"/api/documents/{doc_id}").json()
        if doc["status"] == status:
            return doc
        time.sleep(0.3)
    raise AssertionError(f"El documento no llegó a '{status}': {doc}")


def compose(*args: str) -> None:
    subprocess.run(["docker", "compose", *args], cwd=REPO_ROOT, check=True, capture_output=True)


@pytest.fixture(scope="session", autouse=True)
def cleanup_test_users():
    """Al terminar, borra los usuarios de prueba (y en cascada sus documentos) de la BD local."""
    yield
    compose(
        "exec", "-T", "postgres", "psql", "-U", "facturas", "-q", "-c",
        "DELETE FROM users WHERE email ~ '^(test|admin)-[0-9a-f]{10}@example\\.com$'",
    )  # fmt: skip


@pytest.fixture(scope="session")
def admin() -> httpx.Client:
    """Administrador creado con el comando de servidor `app.cli create-admin`."""
    email, password = random_email("admin"), secrets.token_urlsafe(12)
    compose(
        "exec", "-T", "-e", f"ADMIN_PASSWORD={password}", "api",
        "python", "-m", "app.cli", "create-admin", "--email", email, "--name", "Admin Test",
    )  # fmt: skip
    return login(email, password)


@pytest.fixture
def new_employee(admin: httpx.Client):
    """Fábrica: el administrador crea un empleado y devuelve (cliente con sesión, datos del usuario)."""

    def create(name: str = "Empleado Test") -> tuple[httpx.Client, dict]:
        email, password = random_email(), secrets.token_urlsafe(12)
        res = admin.post("/api/users", json={"full_name": name, "email": email, "password": password})
        assert res.status_code == 201, res.text
        return login(email, password), res.json() | {"password": password}

    return create


# --- Autenticación ---------------------------------------------------------------


def test_endpoints_require_auth():
    for path in ("/api/documents", "/api/documents/events", "/api/auth/me", "/api/users"):
        assert httpx.get(f"{API}{path}").status_code == 401, path


def test_public_registration_is_disabled():
    res = httpx.post(f"{API}/api/auth/register", json={"email": random_email(), "password": "12345678"})
    assert res.status_code in (404, 405)


def test_login_errors_do_not_reveal_accounts(new_employee):
    _, user = new_employee()
    wrong = httpx.post(f"{API}/api/auth/login", json={"email": user["email"], "password": "otra-contraseña"})
    unknown = httpx.post(f"{API}/api/auth/login", json={"email": random_email(), "password": "otra-contraseña"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_cookie_is_httponly(new_employee):
    _, user = new_employee()
    res = httpx.post(f"{API}/api/auth/login", json={"email": user["email"], "password": user["password"]})
    cookie = res.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_logout(new_employee):
    client, _ = new_employee()
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401


def test_change_own_password(new_employee):
    client, user = new_employee()
    bad = client.post("/api/auth/password", json={"current_password": "incorrecta", "new_password": "nueva-clave-123"})
    assert bad.status_code == 400

    ok = client.post("/api/auth/password", json={"current_password": user["password"], "new_password": "nueva-clave-123"})
    assert ok.status_code == 204
    assert login(user["email"], "nueva-clave-123").get("/api/auth/me").status_code == 200


# --- Gestión de usuarios (solo administrador) --------------------------------------


def test_employee_cannot_manage_users(new_employee):
    employee, user = new_employee()
    assert employee.get("/api/users").status_code == 403
    assert employee.post("/api/users", json={"full_name": "X", "email": random_email(), "password": "12345678"}).status_code == 403
    assert employee.patch(f"/api/users/{user['id']}", json={"role": "admin"}).status_code == 403


def test_admin_creates_user_with_role(admin):
    email = random_email()
    res = admin.post("/api/users", json={"full_name": "Nueva Admin", "email": email, "role": "admin", "password": "clave-segura-1"})
    assert res.status_code == 201
    assert res.json()["role"] == "admin"
    assert email in [u["email"] for u in admin.get("/api/users").json()]

    dup = admin.post("/api/users", json={"full_name": "Otra", "email": email.upper(), "password": "clave-segura-1"})
    assert dup.status_code == 409


def test_deactivated_user_loses_access_immediately(admin, new_employee):
    employee, user = new_employee()
    assert employee.get("/api/auth/me").status_code == 200

    assert admin.patch(f"/api/users/{user['id']}", json={"is_active": False}).status_code == 200
    assert employee.get("/api/auth/me").status_code == 401  # su sesión abierta deja de valer
    relogin = httpx.post(f"{API}/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert relogin.status_code == 401

    admin.patch(f"/api/users/{user['id']}", json={"is_active": True})
    assert login(user["email"], user["password"]).get("/api/auth/me").status_code == 200


def test_admin_resets_password(admin, new_employee):
    _, user = new_employee()
    assert admin.put(f"/api/users/{user['id']}/password", json={"password": "restablecida-1"}).status_code == 204
    assert login(user["email"], "restablecida-1").get("/api/auth/me").status_code == 200


def test_admin_cannot_lock_themselves_out(admin):
    me = admin.get("/api/auth/me").json()
    assert admin.patch(f"/api/users/{me['id']}", json={"role": "employee"}).status_code == 400
    assert admin.patch(f"/api/users/{me['id']}", json={"is_active": False}).status_code == 400


# --- Documentos ------------------------------------------------------------------


def test_upload_and_process_pdf(new_employee):
    client, user = new_employee("Laura")
    doc = upload(client, "TOTAL: 121,00 EUR")
    assert doc["status"] == "pending"
    assert doc["owner"] == {"id": user["id"], "full_name": "Laura"}

    done = wait_for_status(client, doc["id"], "completed")
    assert "TOTAL: 121,00 EUR" in done["raw_text"]

    original = client.get(f"/api/documents/{doc['id']}/file")
    assert original.status_code == 200
    assert original.headers["content-type"] == "application/pdf"
    assert original.content.startswith(b"%PDF")


def test_rejects_fake_pdf(new_employee):
    client, _ = new_employee()
    res = client.post("/api/documents", files={"file": ("falso.pdf", b"no soy un pdf", "application/pdf")})
    assert res.status_code == 415


def test_employees_only_see_their_own_documents(new_employee):
    alice, _ = new_employee()
    bob, _ = new_employee()
    doc_id = upload(alice)["id"]

    assert bob.get(f"/api/documents/{doc_id}").status_code == 404
    assert bob.get(f"/api/documents/{doc_id}/file").status_code == 404
    assert bob.get("/api/documents").json() == []
    assert [d["id"] for d in alice.get("/api/documents").json()] == [doc_id]


def test_admin_sees_every_document(admin, new_employee):
    employee, _ = new_employee()
    doc_id = upload(employee)["id"]
    assert doc_id in [d["id"] for d in admin.get("/api/documents").json()]
    assert admin.get(f"/api/documents/{doc_id}/file").status_code == 200


def test_only_admin_can_delete_documents(admin, new_employee):
    employee, _ = new_employee()
    doc_id = upload(employee)["id"]
    wait_for_status(employee, doc_id, "completed")

    assert employee.delete(f"/api/documents/{doc_id}").status_code == 403
    assert admin.delete(f"/api/documents/{doc_id}").status_code == 204
    assert employee.get(f"/api/documents/{doc_id}").status_code == 404


# --- Extracción y revisión --------------------------------------------------------

INVOICE_TEXT = """Papeleria Montes S.L.
CIF: B12345678
FACTURA N. F-2026/0153
Fecha de emision: 03/12/2026
Base imponible: 100,00 EUR
IVA 21%: 21,00 EUR
TOTAL: 121,00 EUR"""

FIELDS = {
    "vendor_name": "Papelería Montes S.L.",
    "vendor_tax_id": "B12345678",
    "invoice_number": "F-2026/0153",
    "invoice_date": "2026-12-03",
    "subtotal": 100.0,
    "tax_amount": 21.0,
    "total": 121.0,
    "currency": "EUR",
}


def test_extracts_invoice_fields(new_employee):
    client, _ = new_employee()
    doc = wait_for_status(client, upload(client, INVOICE_TEXT)["id"], "completed")

    assert doc["data"]["total"] == 121.0
    assert doc["data"]["invoice_date"] == "2026-12-03"
    assert doc["extracted"]["engine"] in ("rules", "vision")
    assert doc["extracted"]["engines"]["rules"]["fields"]["total"] == 121.0
    assert doc["extracted"]["checks"]["totals_match"] is True
    assert doc["reviewed_at"] is None


def test_review_saves_corrected_fields(new_employee):
    alice, alice_user = new_employee("Alice")
    bob, _ = new_employee()
    doc_id = wait_for_status(alice, upload(alice, INVOICE_TEXT)["id"], "completed")["id"]

    assert bob.put(f"/api/documents/{doc_id}/review", json=FIELDS).status_code == 404  # no es suyo

    res = alice.put(f"/api/documents/{doc_id}/review", json=FIELDS | {"total": "121,00"})
    assert res.status_code == 200, res.text
    doc = res.json()
    assert doc["data"] == FIELDS  # el importe "121,00" se normaliza a 121.0
    assert doc["reviewed_by"] == {"id": alice_user["id"], "full_name": "Alice"}
    assert doc["reviewed_at"] is not None
    # El informe de la máquina no se toca (sirve para medir la precisión real):
    # sigue diciendo lo que ponía el PDF, sin la tilde que añadió la persona
    assert doc["extracted"]["engines"]["rules"]["fields"]["vendor_name"] == "Papeleria Montes S.L."


def test_review_rejects_invalid_values(new_employee):
    client, _ = new_employee()
    doc_id = wait_for_status(client, upload(client, INVOICE_TEXT)["id"], "completed")["id"]
    assert client.put(f"/api/documents/{doc_id}/review", json=FIELDS | {"invoice_date": "no es una fecha"}).status_code == 422
    assert client.put(f"/api/documents/{doc_id}/review", json=FIELDS | {"total": "mucho"}).status_code == 422
    # Vacío sí es válido: el campo no aparece en la factura
    assert client.put(f"/api/documents/{doc_id}/review", json=FIELDS | {"total": "", "invoice_date": None}).status_code == 200


def test_reprocess_discards_review(admin, new_employee):
    employee, _ = new_employee()
    doc_id = wait_for_status(employee, upload(employee, INVOICE_TEXT)["id"], "completed")["id"]
    employee.put(f"/api/documents/{doc_id}/review", json=FIELDS)

    assert admin.post(f"/api/documents/{doc_id}/reprocess").status_code == 202
    doc = wait_for_status(employee, doc_id, "completed")
    assert doc["reviewed_at"] is None
    assert doc["data"]["total"] == 121.0


# --- Tiempo real (SSE) ------------------------------------------------------------


def listen(client: httpx.Client, events: list, connected: threading.Event, stop_when) -> threading.Thread:
    def run():
        with client.stream("GET", "/api/documents/events", timeout=30) as res:
            assert res.headers["content-type"].startswith("text/event-stream")
            name = None
            for line in res.iter_lines():
                if line.startswith("event: "):
                    name = line[7:]
                elif line.startswith("data: "):
                    events.append((name, json.loads(line[6:])))
                    if name == "snapshot":
                        connected.set()
                    elif stop_when(name, events[-1][1]):
                        return

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    assert connected.wait(10), "No llegó el snapshot inicial"
    return thread


def test_sse_streams_status_changes(new_employee):
    client, _ = new_employee()
    events: list = []
    thread = listen(client, events, threading.Event(), lambda n, d: n == "document" and d["status"] == "completed")

    upload(client)
    thread.join(180)

    assert events[0] == ("snapshot", [])
    assert [d["status"] for n, d in events if n == "document"] == ["pending", "processing", "completed"]


def test_sse_admin_receives_employee_uploads_and_deletions(admin, new_employee):
    employee, _ = new_employee()
    events: list = []
    thread = listen(admin, events, threading.Event(), lambda n, d: n == "deleted")

    doc_id = upload(employee)["id"]
    wait_for_status(employee, doc_id, "completed")
    admin.delete(f"/api/documents/{doc_id}")
    thread.join(30)

    mine = [(n, d) for n, d in events[1:] if d["id"] == doc_id]
    assert [n for n, _ in mine][-1] == "deleted"
    assert "completed" in [d.get("status") for n, d in mine if n == "document"]
