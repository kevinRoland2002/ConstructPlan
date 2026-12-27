// Edge Function `procesar-plano`: analiza la imagen de un plano con Gemini,
// persiste proyecto + elementos en Supabase y devuelve el contrato del front.
//
// Contrato:
//   POST multipart/form-data: file (PNG/JPEG/WebP, máx 10 MB),
//     aspectRatio (opcional, 0.2-5), name (opcional).
//   200 JSON: { projectId, aspectRatio, demo: false, elementos: [...] }
//     con coordenadas 0-100 y tipos pared|puerta|ventana|tuberia.
//   Errores: { error: string } con status apropiado.
//
// Secretos (nunca hardcodeados):
//   GEMINI_API_KEY            -> configurar con `supabase secrets set`.
//   GEMINI_MODEL              -> opcional, default 'gemini-2.5-flash'.
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY -> automáticas en Edge Functions.
// Sin GEMINI_API_KEY responde 503: jamás devuelve datos mock como reales.

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ELEMENTOS = 200;
const BUCKET = "constructplan-files";
const GEMINI_TIMEOUT_MS = 60_000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "86400",
};

type TipoBackend = "pared" | "puerta" | "ventana" | "tuberia";

interface ElementoBackend {
  id: string;
  tipo: TipoBackend;
  coordenada_inicio_x: number;
  coordenada_inicio_y: number;
  coordenada_fin_x: number;
  coordenada_fin_y: number;
}

const TIPOS: readonly TipoBackend[] = ["pared", "puerta", "ventana", "tuberia"];

// Mapeo al esquema de la tabla public.elements.
const TIPO_DB: Record<TipoBackend, string> = {
  pared: "wall",
  puerta: "door",
  ventana: "window",
  tuberia: "pipe",
};
const ETIQUETA: Record<TipoBackend, string> = {
  pared: "Pared",
  puerta: "Puerta",
  ventana: "Ventana",
  tuberia: "Tubería",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function errorJson(mensaje: string, status: number): Response {
  return json({ error: mensaje }, status);
}

// ---------------------------------------------------------------------------
// Validación de imagen: content-type declarado Y magic bytes reales.
// ---------------------------------------------------------------------------

type MimeImagen = "image/png" | "image/jpeg" | "image/webp";
const MIMES_OK: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
const EXTENSION: Record<MimeImagen, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Detecta el formato por magic bytes; null si no es PNG/JPEG/WebP. */
function detectarMime(bytes: Uint8Array): MimeImagen | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
    bytes[3] === 0x46 && // "RIFF"
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 &&
    bytes[11] === 0x50 // "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function aBase64(bytes: Uint8Array): string {
  let binario = "";
  const trozo = 0x8000;
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo));
  }
  return btoa(binario);
}

/** Nombre de archivo seguro para la ruta de Storage (sin directorios). */
function nombreSaneado(nombre: string, mime: MimeImagen): string {
  const base = nombre
    .replace(/\.[^.]*$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "plano"}.${EXTENSION[mime]}`;
}

// ---------------------------------------------------------------------------
// Gemini: prompt + esquema estricto de salida.
// ---------------------------------------------------------------------------

const PROMPT = `Eres un analizador de planos arquitectónicos en 2D. Examina la imagen del plano adjunta y extrae SOLO los elementos constructivos visibles, devolviendo exclusivamente el JSON del esquema indicado (sin texto adicional).

Reglas estrictas:
- Tipos permitidos, sin excepción: "pared", "puerta", "ventana", "tuberia". No incluyas muebles, textos, cotas, símbolos ni ningún otro elemento.
- Cada elemento es un SEGMENTO recto de centro a centro: coordenada_inicio es un extremo del segmento y coordenada_fin el otro extremo, medidos sobre la línea central del elemento.
- Coordenadas normalizadas de 0 a 100 sobre la imagen completa: x crece de izquierda a derecha, y crece de arriba a abajo, con origen (0,0) en la esquina superior izquierda. Todas las coordenadas deben estar entre 0 y 100.
- Paredes: un segmento largo por cada tramo recto continuo de pared (exterior o interior). Si una pared cambia de dirección, divídela en un segmento por cada tramo recto. No partas una pared recta en pedazos pequeños.
- Puertas y ventanas: segmentos cortos situados SOBRE la pared que los contiene, con la longitud de su hueco y alineados con esa pared.
- Tuberías: un segmento por cada recorrido recto visible; si el recorrido gira, un segmento por tramo. Una bajante puntual se representa con inicio y fin en el mismo punto.
- No inventes elementos que no se vean en la imagen. Si algo es dudoso o ilegible, omítelo.
- ids únicos en minúsculas con el patrón tipo_numero: pared_1, pared_2, puerta_1, ventana_1, tuberia_1, etc.
- Si la imagen no es un plano o no se distingue ningún elemento, devuelve la lista de elementos vacía.`;

// Esquema de respuesta de Gemini (formato OpenAPI que acepta generateContent).
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    elementos: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          tipo: { type: "STRING", enum: [...TIPOS] },
          coordenada_inicio_x: { type: "NUMBER" },
          coordenada_inicio_y: { type: "NUMBER" },
          coordenada_fin_x: { type: "NUMBER" },
          coordenada_fin_y: { type: "NUMBER" },
        },
        required: [
          "id",
          "tipo",
          "coordenada_inicio_x",
          "coordenada_inicio_y",
          "coordenada_fin_x",
          "coordenada_fin_y",
        ],
      },
    },
  },
  required: ["elementos"],
};

interface ResultadoGemini {
  ok: true;
  elementosCrudos: unknown[];
}
interface ErrorGemini {
  ok: false;
  status: number;
  mensaje: string;
}

async function llamarGemini(
  apiKey: string,
  modelo: string,
  bytes: Uint8Array,
  mime: MimeImagen,
): Promise<ResultadoGemini | ErrorGemini> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: PROMPT },
              { inlineData: { mimeType: mime, data: aBase64(bytes) } },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0,
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
  } catch (e) {
    const esTimeout = e instanceof Error && e.name === "TimeoutError";
    console.error("Error de red llamando a Gemini:", e);
    return {
      ok: false,
      status: esTimeout ? 504 : 502,
      mensaje: esTimeout
        ? "El análisis del plano tardó demasiado. Inténtalo de nuevo."
        : "No se pudo contactar el servicio de análisis. Inténtalo de nuevo.",
    };
  }

  if (!resp.ok) {
    // No se reenvía el cuerpo de Google al cliente (puede traer detalles de
    // la clave/proyecto); solo se registra el status en el log del servidor.
    console.error(`Gemini respondió HTTP ${resp.status}`);
    if (resp.status === 429) {
      return {
        ok: false,
        status: 429,
        mensaje:
          "El servicio de análisis alcanzó su límite de uso. Espera un momento e inténtalo de nuevo.",
      };
    }
    return {
      ok: false,
      status: 502,
      mensaje:
        "El servicio de análisis rechazó la imagen o no está disponible. Inténtalo de nuevo.",
    };
  }

  const datos = (await resp.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const candidatos = datos?.candidates as Array<Record<string, unknown>> | undefined;
  const candidato = candidatos?.[0];
  const partes = (candidato?.content as Record<string, unknown> | undefined)
    ?.parts as Array<Record<string, unknown>> | undefined;
  const texto = (partes ?? [])
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();

  if (!texto) {
    console.error(
      "Gemini sin texto en la respuesta. finishReason:",
      candidato?.finishReason,
      "promptFeedback:",
      JSON.stringify(datos?.promptFeedback ?? null),
    );
    return {
      ok: false,
      status: 422,
      mensaje:
        "No se pudo analizar la imagen. Sube un plano claro en PNG, JPEG o WebP.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(texto);
  } catch {
    console.error("Gemini devolvió texto que no es JSON válido.");
    return {
      ok: false,
      status: 502,
      mensaje: "El servicio de análisis devolvió una respuesta no válida.",
    };
  }
  const elementos = (parsed as Record<string, unknown>)?.elementos;
  if (!Array.isArray(elementos)) {
    return {
      ok: false,
      status: 502,
      mensaje: "El servicio de análisis devolvió una respuesta no válida.",
    };
  }
  return { ok: true, elementosCrudos: elementos };
}

// ---------------------------------------------------------------------------
// Validación/saneamiento de la salida de Gemini (no se confía en el modelo).
// ---------------------------------------------------------------------------

function clamp100(n: number): number {
  return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
}

function esNumeroFinito(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function sanearElementos(crudos: unknown[]): ElementoBackend[] {
  const validos: ElementoBackend[] = [];
  const idsUsados = new Set<string>();
  const conteoPorTipo: Record<TipoBackend, number> = {
    pared: 0,
    puerta: 0,
    ventana: 0,
    tuberia: 0,
  };

  for (const crudo of crudos) {
    if (typeof crudo !== "object" || crudo === null) continue;
    const el = crudo as Record<string, unknown>;
    if (!TIPOS.includes(el.tipo as TipoBackend)) continue;
    const tipo = el.tipo as TipoBackend;
    if (
      !esNumeroFinito(el.coordenada_inicio_x) ||
      !esNumeroFinito(el.coordenada_inicio_y) ||
      !esNumeroFinito(el.coordenada_fin_x) ||
      !esNumeroFinito(el.coordenada_fin_y)
    ) {
      continue;
    }
    const x1 = clamp100(el.coordenada_inicio_x);
    const y1 = clamp100(el.coordenada_inicio_y);
    const x2 = clamp100(el.coordenada_fin_x);
    const y2 = clamp100(el.coordenada_fin_y);

    // Degenerados fuera, salvo tubería puntual (bajante).
    const longitud = Math.hypot(x2 - x1, y2 - y1);
    if (longitud < 0.5 && tipo !== "tuberia") continue;

    // Deduplica casi idénticos (mismo tipo y extremos a <=0.5, en cualquier
    // orden de extremos).
    const duplicado = validos.some((v) => {
      if (v.tipo !== tipo) return false;
      const directo =
        Math.abs(v.coordenada_inicio_x - x1) <= 0.5 &&
        Math.abs(v.coordenada_inicio_y - y1) <= 0.5 &&
        Math.abs(v.coordenada_fin_x - x2) <= 0.5 &&
        Math.abs(v.coordenada_fin_y - y2) <= 0.5;
      const inverso =
        Math.abs(v.coordenada_inicio_x - x2) <= 0.5 &&
        Math.abs(v.coordenada_inicio_y - y2) <= 0.5 &&
        Math.abs(v.coordenada_fin_x - x1) <= 0.5 &&
        Math.abs(v.coordenada_fin_y - y1) <= 0.5;
      return directo || inverso;
    });
    if (duplicado) continue;

    conteoPorTipo[tipo]++;
    let id = typeof el.id === "string"
      ? el.id.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64)
      : "";
    if (!id) id = `${tipo}_${conteoPorTipo[tipo]}`;
    if (idsUsados.has(id)) {
      let sufijo = 2;
      while (idsUsados.has(`${id}_${sufijo}`)) sufijo++;
      id = `${id}_${sufijo}`;
    }
    idsUsados.add(id);

    validos.push({
      id,
      tipo,
      coordenada_inicio_x: x1,
      coordenada_inicio_y: y1,
      coordenada_fin_x: x2,
      coordenada_fin_y: y2,
    });
    if (validos.length >= MAX_ELEMENTOS) break;
  }
  return validos;
}

// ---------------------------------------------------------------------------
// Persistencia vía REST (PostgREST + Storage) con service role, sin deps.
// ---------------------------------------------------------------------------

interface SupabaseCfg {
  url: string;
  serviceKey: string;
}

function headersSupabase(cfg: SupabaseCfg): Record<string, string> {
  return {
    apikey: cfg.serviceKey,
    Authorization: `Bearer ${cfg.serviceKey}`,
  };
}

/** Borrado best-effort para no dejar huérfanos si algo falla a mitad. */
async function limpiar(cfg: SupabaseCfg, projectId: string | null, path: string) {
  try {
    if (projectId) {
      // El borrado del proyecto arrastra sus elementos (on delete cascade).
      await fetch(`${cfg.url}/rest/v1/projects?id=eq.${projectId}`, {
        method: "DELETE",
        headers: headersSupabase(cfg),
      });
    }
    await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${path}`, {
      method: "DELETE",
      headers: headersSupabase(cfg),
    });
  } catch (e) {
    console.error("No se pudo limpiar tras un fallo de persistencia:", e);
  }
}

async function persistir(
  cfg: SupabaseCfg,
  nombre: string,
  aspectRatio: number | null,
  bytes: Uint8Array,
  mime: MimeImagen,
  nombreArchivo: string,
  elementos: ElementoBackend[],
): Promise<string> {
  const path = `plans/${crypto.randomUUID()}-${nombreArchivo}`;

  // 1. Subir la imagen original.
  const subida = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: {
      ...headersSupabase(cfg),
      "Content-Type": mime,
      "x-upsert": "false",
    },
    body: bytes,
  });
  if (!subida.ok) {
    console.error(`Storage respondió HTTP ${subida.status} al subir ${path}`);
    throw new Error("storage");
  }

  // 2. Insertar el proyecto.
  const proyectoResp = await fetch(`${cfg.url}/rest/v1/projects`, {
    method: "POST",
    headers: {
      ...headersSupabase(cfg),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      name: nombre,
      kind: "plan",
      source_path: path,
      aspect_ratio: aspectRatio,
    }),
  });
  if (!proyectoResp.ok) {
    console.error(`PostgREST respondió HTTP ${proyectoResp.status} al crear proyecto`);
    await limpiar(cfg, null, path);
    throw new Error("project");
  }
  const proyectos = (await proyectoResp.json().catch(() => [])) as Array<
    Record<string, unknown>
  >;
  const projectId = proyectos[0]?.id;
  if (typeof projectId !== "string" || !projectId) {
    await limpiar(cfg, null, path);
    throw new Error("project-id");
  }

  // 3. Insertar los elementos.
  const conteo: Record<TipoBackend, number> = {
    pared: 0,
    puerta: 0,
    ventana: 0,
    tuberia: 0,
  };
  const filas = elementos.map((el, i) => {
    conteo[el.tipo]++;
    return {
      project_id: projectId,
      element_key: el.id,
      type: TIPO_DB[el.tipo],
      label: `${ETIQUETA[el.tipo]} ${conteo[el.tipo]}`,
      status: "Pending",
      coord_inicio_x: el.coordenada_inicio_x,
      coord_inicio_y: el.coordenada_inicio_y,
      coord_fin_x: el.coordenada_fin_x,
      coord_fin_y: el.coordenada_fin_y,
      sort_order: i,
    };
  });
  const elementosResp = await fetch(`${cfg.url}/rest/v1/elements`, {
    method: "POST",
    headers: {
      ...headersSupabase(cfg),
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(filas),
  });
  if (!elementosResp.ok) {
    console.error(
      `PostgREST respondió HTTP ${elementosResp.status} al crear elementos`,
    );
    await limpiar(cfg, projectId, path);
    throw new Error("elements");
  }

  return projectId;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return errorJson("Método no permitido: usa POST.", 405);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorJson(
      "Se esperaba multipart/form-data con el campo 'file'.",
      400,
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return errorJson("Falta el archivo del plano en el campo 'file'.", 400);
  }
  if (file.size === 0) {
    return errorJson("El archivo del plano está vacío.", 400);
  }
  if (file.size > MAX_BYTES) {
    return errorJson("La imagen supera el tamaño máximo de 10 MB.", 413);
  }
  if (!MIMES_OK.includes(file.type)) {
    return errorJson(
      "Formato no soportado: sube una imagen PNG, JPEG o WebP.",
      415,
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectarMime(bytes);
  if (!mime || mime !== file.type) {
    return errorJson(
      "El contenido del archivo no corresponde a una imagen PNG, JPEG o WebP válida.",
      415,
    );
  }

  let aspectRatio: number | null = null;
  const aspectRaw = form.get("aspectRatio");
  if (aspectRaw !== null && String(aspectRaw).trim() !== "") {
    const valor = Number(aspectRaw);
    if (!Number.isFinite(valor) || valor < 0.2 || valor > 5) {
      return errorJson(
        "aspectRatio debe ser un número entre 0.2 y 5.",
        400,
      );
    }
    aspectRatio = valor;
  }

  const nameRaw = form.get("name");
  const nombre = (typeof nameRaw === "string" ? nameRaw.trim() : "").slice(0, 120) ||
    file.name.replace(/\.[^.]*$/, "").trim().slice(0, 120) ||
    "Plano sin nombre";

  // Configuración: sin clave de Gemini no hay análisis (nunca mock).
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    return errorJson(
      "Falta configurar el secreto GEMINI_API_KEY en Supabase (Edge Functions > Secrets). Sin esa clave no se puede analizar el plano.",
      503,
    );
  }
  const modelo = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  if (!/^[A-Za-z0-9._-]+$/.test(modelo)) {
    console.error("GEMINI_MODEL con formato no válido.");
    return errorJson("La configuración del servicio de análisis no es válida.", 500);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
    return errorJson("El servidor no está configurado para guardar el plano.", 500);
  }

  const resultado = await llamarGemini(geminiKey, modelo, bytes, mime);
  if (!resultado.ok) {
    return errorJson(resultado.mensaje, resultado.status);
  }

  const elementos = sanearElementos(resultado.elementosCrudos);
  if (elementos.length === 0) {
    return errorJson(
      "No se detectó ningún elemento (pared, puerta, ventana o tubería) en la imagen. Sube un plano más claro.",
      422,
    );
  }

  let projectId: string;
  try {
    projectId = await persistir(
      { url: supabaseUrl.replace(/\/+$/, ""), serviceKey },
      nombre,
      aspectRatio,
      bytes,
      mime,
      nombreSaneado(file.name, mime),
      elementos,
    );
  } catch (e) {
    console.error("Fallo de persistencia:", e);
    return errorJson(
      "El plano se analizó pero no se pudo guardar en la base de datos. Inténtalo de nuevo.",
      500,
    );
  }

  return json({ projectId, aspectRatio, demo: false, elementos });
});
