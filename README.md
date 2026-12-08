# Analizador de facturas

Sube PDFs o fotos de facturas; un worker en segundo plano extrae los datos y el panel se actualiza en vivo.

## Arquitectura

```
React (Vite) ──► FastAPI ──► SeaweedFS (archivos, compatible S3)
                    │
                    ├──► PostgreSQL (metadatos y estados)
                    └──► Redis ──► Celery worker (extracción)
```

Estados de un documento: `pending → processing → completed | error`.

## Arrancar en local

Requisitos: Docker Desktop y Node 20+.

```powershell
docker compose up --build
```

En otra terminal:

```powershell
cd frontend; npm install; npm run dev
```

- App: http://localhost:5173
- API y documentación: http://localhost:8000/docs
- Explorador de archivos (SeaweedFS): http://localhost:8888

## Hoja de ruta

- [x] Fase 1: subida, validación del tipo real, almacenamiento S3 (SeaweedFS), cola con Celery y lectura de texto de PDFs
- [ ] Fase 2: login JWT, actualización en vivo con SSE, Alembic
- [ ] Fase 3: OCR y modelo de visión local, extracción de campos y pantalla de revisión
- [ ] Fase 4: categorías, dashboard y exportación a CSV/Excel
