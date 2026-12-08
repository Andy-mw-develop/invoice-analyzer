# Analizador de facturas

Sube PDFs o fotos de facturas; un worker en segundo plano extrae los datos y el panel se actualiza en vivo.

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

18 tests de integración contra el stack levantado: login, permisos por rol, gestión de usuarios, aislamiento entre empleados, validación de archivos y el stream SSE. Al terminar borran los usuarios que crearon.

```powershell
cd backend; uv run pytest
```

## Hoja de ruta

- [x] Fase 1: subida, validación del tipo real, almacenamiento S3 (SeaweedFS), cola con Celery y lectura de texto de PDFs
- [x] Fase 2: login con JWT, roles administrador/empleado y gestión de usuarios, actualización en vivo con SSE, vista previa del original, migraciones con Alembic, tests de integración
- [ ] Fase 3: OCR y modelo de visión local, extracción de campos y pantalla de revisión
- [ ] Fase 4: categorías, dashboard y exportación a CSV/Excel
