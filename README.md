# ConstructPlan

Prototipo de planeación de obras: subes la imagen de un plano 2D, el backend
devuelve los elementos detectados (paredes, puertas, ventanas, tuberías) con
coordenadas normalizadas de 0 a 100, y el frontend los convierte a un modelo
3D interactivo donde cada elemento tiene estado (Pending / In Progress /
Completed) que se puede cambiar haciendo clic. También puedes cargar un
modelo 3D directamente (.glb/.gltf/.obj) y marcar el estado de cada parte.

- **Frontend:** Next.js 16 + React 19 + TypeScript, Tailwind CSS 4,
  Three.js (react-three-fiber/drei). Conversor plano→3D en
  `lib/plan-converter.ts`, visor de modelos en
  `components/construction/model-scene.tsx`.
- **Backend:** Supabase — Postgres (proyectos/elementos), Storage (planos y
  modelos) y una Edge Function `procesar-plano` que llama a Gemini.
  El antiguo backend FastAPI quedó en `legacy/` y ya no se usa.

## ¿Cumple la especificación?

| Requisito | Estado |
|---|---|
| Subir imagen de plano 2D | ✅ PNG/JPG/WebP hasta 10 MB, con validación |
| Backend devuelve elementos 0-100 | ⚠️ Código listo (Edge Function + Gemini); **requiere conectar un proyecto Supabase real y la clave de Gemini**. Sin eso, modo demo con casa de ejemplo marcada como demo |
| Conversión a modelo 3D interactivo | ✅ Respeta el aspecto de la imagen, pega puertas/ventanas a su pared, alturas por tipo |
| Estado por elemento con clic | ✅ Y con Supabase se guarda y sobrevive al refrescar |
| Cargar modelo 3D directo | ✅ .glb/.gltf/.obj, encuadre automático, partes clicables con estado y lista de partes |

## Modo demo vs. modo real

Sin variables de Supabase la app corre en **modo demo** (badge «Demo»):
subir un plano muestra una casa de ejemplo —no un análisis de tu imagen— y
nada se guarda. Con Supabase configurado (badge «Supabase») el análisis es
real con Gemini y proyectos/estados persisten.

## Conectar Supabase + Gemini (pasos exactos)

1. Crea un proyecto en [supabase.com](https://supabase.com) (plan gratuito).
2. Aplica la migración: en el panel, **SQL Editor**, pega y ejecuta
   `supabase/migrations/20261227120000_init_constructplan.sql`
   (crea tablas, RLS y el bucket `constructplan-files`).
   Con CLI: `supabase link --project-ref TU-REF && supabase db push`.
3. Despliega la Edge Function: con CLI,
   `supabase functions deploy procesar-plano`.
4. Guarda la clave de Gemini como secreto de la función (nunca en el repo
   ni en el chat): `supabase secrets set GEMINI_API_KEY=tu-clave`
   (clave gratuita en [Google AI Studio](https://aistudio.google.com/apikey)).
   Opcional: `GEMINI_MODEL` si quieres otro modelo (defecto `gemini-2.5-flash`).
5. En el frontend (`.env.local` en local, o variables de entorno en Vercel)
   pon las de **Project Settings → API** de tu proyecto Supabase
   (ver `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
6. Recarga la app: el badge debe decir «Supabase». Sube un plano y luego
   refresca: el proyecto y los estados deben seguir ahí.

## Seguridad (léelo antes de compartir el enlace)

Es un **prototipo sin login**: las políticas RLS permiten a cualquiera con
la anon key leer, crear y actualizar proyectos/elementos y subir archivos al
bucket público (sin borrar). Sirve para probar; **no** para datos reales ni
para dejar la Edge Function abierta gastando tu cuota de Gemini. Para
endurecer: Supabase Auth + `owner_id` en `projects` + políticas por usuario
+ bucket privado con URLs firmadas + `verify_jwt = true` en la función.

## Límites honestos del análisis imagen → 3D

- La detección la hace un modelo de visión (Gemini), no un CAD: puede omitir
  elementos, inventar alguno o desplazar coordenadas unos puntos. El código
  sanea la salida (clamp 0-100, fuera degenerados/duplicados, puertas y
  ventanas pegadas a la pared más cercana), pero no la vuelve exacta.
- Funciona mejor con planos limpios, de frente y con buen contraste que con
  fotos inclinadas o planos escaneados con ruido.
- No hay escala real: el modelo se encuadra en una huella máxima de 12×9
  unidades respetando el aspecto de la imagen; las medidas no son metros.
- Alturas fijas por tipo (pared 2.4, puerta 2.1, ventana 1.0–2.1); el plano
  2D no dice la altura real.
- Modelos .gltf con texturas/archivos externos no cargan como archivo único:
  usa .glb. Los .obj cargan sin materiales.

## Cómo correrlo

```bash
pnpm install
pnpm dev        # http://localhost:3000 (demo si no hay .env.local)
```

## Verificación

```bash
pnpm test       # conversor, validación del contrato y carga de GLB
pnpm typecheck
pnpm build
```

## Pendientes

- Aplicar migración + Edge Function + secreto en un proyecto Supabase real
  y probar el análisis con un plano de verdad.
- Auth y políticas por usuario (ver Seguridad).
- Lista de proyectos para abrir anteriores (hoy se carga el más reciente).
- Despliegue en Vercel con las variables de Supabase.
