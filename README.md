# Analizador de facturas

[![CI](https://github.com/Andy-mw-develop/invoice-analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/Andy-mw-develop/invoice-analyzer/actions/workflows/ci.yml)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

Sube PDFs o fotos de facturas; un worker en segundo plano extrae los datos y el panel se actualiza en vivo.

![Panel de documentos del administrador](docs/screenshots/2-documentos.png)

**Revisión:** el original a la izquierda y los campos leídos a la derecha, con la comprobación de que base + impuestos = total. `Ctrl + Enter` confirma y pasa a la siguiente.

![Pantalla de revisión](docs/screenshots/3-revision.png)

<table>
  <tr>
    <td width="62%"><img src="docs/screenshots/4-usuarios.png" alt="Gestión de usuarios"></td>
    <td><img src="docs/screenshots/5-movil-empleado.png" alt="Vista del empleado en el móvil"></td>
  </tr>
  <tr>
    <td align="center">Gestión de usuarios (solo administración)</td>
    <td align="center">Vista del empleado en el móvil</td>
  </tr>
</table>

<details>
<summary>Pantalla de inicio de sesión</summary>

![Inicio de sesión](docs/screenshots/1-login.png)
</details>

> Las facturas de las capturas son ficticias, generadas por `backend/eval/generate.py`.

## Arquitectura

```
                 cookie httpOnly (JWT)
React (Vite) ───────────────────────► FastAPI ──► SeaweedFS (archivos, compatible S3)
     ▲                                  │  ▲
     │   SSE: snapshot + cambios        │  │ suscripción
     └──────────────────────────────────┘  │
                                        │  Redis pub/sub ◄── publica cambios ──┐
                                        │                                      │
                                        ├──► PostgreSQL (usuarios, documentos) │
                                        └──► Redis (cola) ──► Celery worker ───┘
```

Flujo de un documento:

1. El navegador sube el archivo; la API valida su tipo real por los bytes, lo guarda en S3, crea el registro y responde **202** al instante.
2. La API encola el ID en Redis; un worker de Celery lo procesa: `pending → processing → completed | error`, con reintentos y backoff exponencial ante fallos temporales.
3. Cada cambio de estado se publica en un canal de Redis **por usuario**; la API lo reenvía al navegador por **Server-Sent Events**, sin polling.

## Extracción de datos

Cada factura pasa por dos motores y una persona confirma el resultado:

```
PDF con texto ──► texto nativo (PyMuPDF) ─┐
                                          ├─► reglas (regex) ──────────┐
foto / escaneo ─► OCR (Tesseract) ────────┘                            ├─► campos propuestos ─► revisión humana
                                                                       │
cualquiera ─────► modelo de visión local (Ollama, opcional) ───────────┘
```

- **OCR + reglas**: sin GPU ni red, en milisegundos. Entiende formatos de España, Latinoamérica y Reino Unido (`1.234,56` · `1,234.56` · `$ 1.250.000`, "3 de enero de 2026", NIF/CIF/NIT/VAT…).
- **Modelo de visión** (opcional, `VISION_MODEL`): "ve" la factura como una persona. Ollama restringe su respuesta a un esquema JSON, así que siempre devuelve campos válidos. Lo que no encuentra se completa con las reglas.
- **Revisión humana**: pantalla dividida con el original a un lado y los campos al otro. Avisa si base + impuestos ≠ total, muestra la lectura del otro motor cuando no coinciden y se confirma con `Ctrl+Enter`, que pasa a la siguiente pendiente.
- Lo que propuso la máquina (`extracted`) se guarda **aparte** de lo confirmado (`data`): comparándolos se puede medir la precisión real con facturas de verdad.

### Precisión

Conjunto: 32 facturas ficticias (4 formatos × 4, cada una en PDF y escaneada).
Modelo de visión: `qwen3-vl:4b-instruct` vía Ollama.

**Aciertos por campo**

| | OCR + reglas | IA local | IA + reglas (producción) |
|---|---:|---:|---:|
| Proveedor | 94 % | 100 % | 100 % |
| NIF / NIT / VAT | 94 % | 100 % | 100 % |
| Nº de factura | 94 % | 100 % | 100 % |
| Fecha | 100 % | 100 % | 100 % |
| Base imponible | 97 % | 100 % | 100 % |
| Impuestos | 97 % | 100 % | 100 % |
| Total | 100 % | 100 % | 100 % |
| Moneda | 100 % | 100 % | 100 % |

**Resumen**

| | OCR + reglas | IA local | IA + reglas (producción) |
|---|---:|---:|---:|
| Aciertos (todos los campos) | **97 %** | **100 %** | **100 %** |
| — en PDF originales | 100 % | 100 % | 100 % |
| — en escaneos / fotos | 94 % | 100 % | 100 % |
| Facturas sin ningún error | 27 de 32 | 32 de 32 | 32 de 32 |
| Tiempo medio por factura | 199 ms | 2.1 s | 2.3 s |

> **Cómo leer estos números.** Son 32 facturas sintéticas generadas con [`eval/generate.py`](backend/eval/generate.py): limpias, de solo 4 plantillas y con "escaneos" simulados. Sirven para comparar motores y detectar regresiones, no como promesa de precisión con facturas reales (que traen sellos, tablas complejas o fotos de baja calidad). Las reglas se ajustaron mirando este mismo conjunto, lo que infla su resultado. Al modelo de visión solo se le cambió el prompt para que copie importes y fechas **tal como aparecen** y sea nuestro código quien los interprete: antes convertía `$ 1.184.883` en 1184,883 y leía `11-09-26` como 2023. Para medir con facturas de verdad, la app guarda por separado lo que propuso la máquina y lo que confirmó la persona.
>
> Tiempos en un portátil con RTX 4070 (8 GB). El modelo `qwen3-vl:4b-instruct` cabe entero en la GPU; las variantes *thinking* razonan antes de contestar y tardaban 1-2 minutos por factura.

## Roles

Es una herramienta interna: **no hay registro público**.

| | Administrador | Empleado |
|---|---|---|
| Subir y consultar sus documentos | ✓ | ✓ |
| Ver los documentos de todo el equipo | ✓ | |
| Eliminar documentos | ✓ | |
| Crear usuarios, cambiar roles, desactivar, restablecer contraseñas | ✓ | |
| Cambiar su propia contraseña | ✓ | ✓ |

Desactivar a alguien le corta el acceso al instante (también su conexión en vivo), pero conserva sus documentos. La API impide que un administrador se quite el rol a sí mismo o que no quede ningún administrador activo.

## Decisiones técnicas

- **JWT en cookie httpOnly + SameSite=Lax**, no en `localStorage`: un script inyectado no puede leer el token, y `EventSource` (que no permite cabeceras) se autentica solo. La API acepta también `Authorization: Bearer` para clientes externos.
- **Argon2** para las contraseñas, y el login responde igual y tarda lo mismo exista o no el email, para no revelar qué cuentas existen.
- **SSE en lugar de WebSockets**: la comunicación es solo servidor → cliente, y SSE reconecta solo. Al conectar, el servidor se suscribe *antes* de leer la lista, así no se pierden cambios entre ambos pasos.
- **Redis pub/sub** entre worker y API: funciona aunque haya varias instancias de cada uno.
- **El stream SSE no mantiene una conexión a Postgres abierta**: se autentica con una sesión corta y luego solo escucha Redis.
- **Aislamiento entre usuarios**: si un empleado pide un documento ajeno recibe 404, no 403, para no revelar que existe.
- **Eventos por rol**: cada cambio se publica en el canal del dueño y en uno de administradores; cada navegador escucha solo el suyo.
- **Migraciones con Alembic**, aplicadas automáticamente al arrancar el contenedor de la API.

## Arrancar en local

Requisitos: Docker Desktop y Node 20+.

```powershell
docker compose up --build
```

Opcional, para activar el modelo de visión (necesita [Ollama](https://ollama.com); con GPU va mucho más rápido):

```powershell
ollama pull qwen3-vl:4b-instruct
copy .env.example .env   # y pon VISION_MODEL=qwen3-vl:4b-instruct
```

Crea el primer administrador (pide la contraseña sin mostrarla); a partir de ahí, el resto de usuarios se crean desde la app:

```powershell
docker compose exec api python -m app.cli create-admin --email tu@empresa.com --name "Tu Nombre"
```

En otra terminal:

```powershell
cd frontend; npm install; npm run dev
```

- App: http://localhost:5173
- API y documentación: http://localhost:8000/docs
- Explorador de archivos (SeaweedFS): http://localhost:8888
- PostgreSQL desde el host: `localhost:5433`

## Tests

- **Unitarios** del extractor por reglas (importes, fechas, facturas españolas y colombianas): no necesitan Docker.
- **De integración** contra el stack levantado: login, permisos por rol, gestión de usuarios, aislamiento entre empleados, validación de archivos, extracción, revisión, reprocesado y el stream SSE. Al terminar borran los usuarios que crearon.

GitHub Actions ejecuta en cada push el lint y la build del frontend, levanta el stack con Docker Compose y pasa todos los tests. En CI no hay GPU, así que la extracción usa OCR + reglas; con `REQUIRE_API=1` los tests de integración fallan en vez de saltarse si la API no arranca.

```powershell
cd backend; uv run pytest
```

Evaluación de precisión (genera las facturas ficticias y mide cada motor):

```powershell
cd backend; uv run python -m eval.generate
cd ..; docker compose run --rm -v ./backend/eval:/app/eval worker python -m eval.run
```

## Hoja de ruta

- [x] Fase 1: subida, validación del tipo real, almacenamiento S3 (SeaweedFS), cola con Celery y lectura de texto de PDFs
- [x] Fase 2: login con JWT, roles administrador/empleado y gestión de usuarios, actualización en vivo con SSE, vista previa del original, migraciones con Alembic, tests de integración
- [x] Fase 3: OCR y modelo de visión local, extracción de campos, pantalla de revisión y evaluación de precisión
- [ ] Fase 4: categorías, dashboard y exportación a CSV/Excel

## Licencia

[MIT](LICENSE)
