# ConstructPlan

Prototipo de planeación de obras: subes la imagen de un plano 2D, el backend
devuelve los elementos detectados (paredes, puertas, ventanas, tuberías) con
coordenadas normalizadas de 0 a 100, y el frontend los convierte a un modelo
3D interactivo donde cada elemento tiene estado (Pending / In Progress /
Completed) que se puede cambiar haciendo clic.

- **Frontend:** Next.js 16 + React 19 + TypeScript, Tailwind CSS 4,
  Three.js (react-three-fiber/drei). Conversor plano→3D en
  `lib/plan-converter.ts`.
- **Backend:** FastAPI (`main.py`), endpoint `POST /procesar-plano`.

## Estado actual: el backend es un mock

El backend **todavía no procesa la imagen ni llama a Gemini**: devuelve
siempre la misma casa de ejemplo. El contrato de respuesta ya es el
definitivo, así que conectar el modelo real no debería tocar el frontend.
Tampoco hay persistencia: los estados se pierden al refrescar.

## Cómo correrlo

Backend (puerto 8000):

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Frontend (puerto 3000), con pnpm:

```bash
pnpm install
pnpm dev
```

El frontend busca el backend en `NEXT_PUBLIC_API_URL`; si no está definida
usa `http://localhost:8000`. Para otro origen:

```bash
NEXT_PUBLIC_API_URL=https://tu-backend.example.com pnpm dev
```

## Verificación

```bash
pnpm typecheck
pnpm build
```

## Pendientes

- Conectar Gemini de verdad en el backend (clave solo por variable de
  entorno, nunca en el repo).
- Persistencia de proyectos, elementos y estados.
- Despliegue (frontend y backend) y CORS restringido al dominio real.
