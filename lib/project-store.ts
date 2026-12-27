import { getSupabase, STORAGE_BUCKET } from "@/lib/supabase"
import {
  convertirElementos,
  parseRespuestaBackend,
  type ElementoBackend,
  type TipoElementoBackend,
} from "@/lib/plan-converter"
import type { FloorPlanElement, ModelPart, Status } from "@/lib/floor-plan-data"

/**
 * Capa de datos sobre Supabase: proyectos, elementos y archivos.
 * Solo se usa cuando Supabase está configurado; en modo demo la app
 * trabaja en memoria y nunca llama a estas funciones.
 */

export type ProjectKind = "plan" | "model"

export interface LoadedProject {
  id: string
  name: string
  kind: ProjectKind
  sourcePath: string | null
  aspectRatio: number | null
  /** Elementos 3D reconstruidos (proyectos de plano). */
  elements: FloorPlanElement[]
  /** Partes con estado guardado (proyectos de modelo 3D). */
  parts: ModelPart[]
  /** URL pública del modelo en Storage (proyectos de modelo 3D). */
  modelUrl: string | null
}

interface ProjectRow {
  id: string
  name: string
  kind: ProjectKind
  source_path: string | null
  aspect_ratio: number | null
}

interface ElementRow {
  id: string
  element_key: string
  type: string
  label: string
  status: Status
  coord_inicio_x: number | null
  coord_inicio_y: number | null
  coord_fin_x: number | null
  coord_fin_y: number | null
  sort_order: number
}

const TIPO_DESDE_DB: Record<string, TipoElementoBackend> = {
  wall: "pared",
  door: "puerta",
  window: "ventana",
  pipe: "tuberia",
}

function requireSupabase() {
  const supabase = getSupabase()
  if (!supabase) throw new Error("Supabase no está configurado (modo demo).")
  return supabase
}

/** Carga el proyecto más reciente con sus elementos, o null si no hay. */
export async function loadLatestProject(): Promise<LoadedProject | null> {
  const supabase = requireSupabase()
  const { data: projects, error } = await supabase
    .from("projects")
    .select("id, name, kind, source_path, aspect_ratio")
    .order("created_at", { ascending: false })
    .limit(1)
  if (error) throw new Error(`No se pudo cargar el proyecto: ${error.message}`)
  const project = (projects?.[0] ?? null) as ProjectRow | null
  if (!project) return null

  const { data: rows, error: elError } = await supabase
    .from("elements")
    .select(
      "id, element_key, type, label, status, coord_inicio_x, coord_inicio_y, coord_fin_x, coord_fin_y, sort_order",
    )
    .eq("project_id", project.id)
    .order("sort_order", { ascending: true })
  if (elError) throw new Error(`No se pudieron cargar los elementos: ${elError.message}`)
  const elementRows = (rows ?? []) as ElementRow[]

  if (project.kind === "model") {
    const modelUrl = project.source_path
      ? supabase.storage.from(STORAGE_BUCKET).getPublicUrl(project.source_path).data.publicUrl
      : null
    return {
      id: project.id,
      name: project.name,
      kind: "model",
      sourcePath: project.source_path,
      aspectRatio: project.aspect_ratio,
      elements: [],
      parts: elementRows.map((r) => ({
        id: r.element_key,
        dbId: r.id,
        label: r.label,
        status: r.status,
      })),
      modelUrl,
    }
  }

  const backend: ElementoBackend[] = []
  const statusByKey = new Map<string, Status>()
  const dbIdByKey = new Map<string, string>()
  const labelByKey = new Map<string, string>()
  for (const r of elementRows) {
    const tipo = TIPO_DESDE_DB[r.type]
    if (
      !tipo ||
      r.coord_inicio_x === null ||
      r.coord_inicio_y === null ||
      r.coord_fin_x === null ||
      r.coord_fin_y === null
    ) {
      continue
    }
    backend.push({
      id: r.element_key,
      tipo,
      coordenada_inicio_x: r.coord_inicio_x,
      coordenada_inicio_y: r.coord_inicio_y,
      coordenada_fin_x: r.coord_fin_x,
      coordenada_fin_y: r.coord_fin_y,
    })
    statusByKey.set(r.element_key, r.status)
    dbIdByKey.set(r.element_key, r.id)
    labelByKey.set(r.element_key, r.label)
  }

  return {
    id: project.id,
    name: project.name,
    kind: "plan",
    sourcePath: project.source_path,
    aspectRatio: project.aspect_ratio,
    elements: convertirElementos(backend, {
      aspectRatio: project.aspect_ratio,
      statusByKey,
      dbIdByKey,
      labelByKey,
    }),
    parts: [],
    modelUrl: null,
  }
}

/**
 * Envía la imagen del plano a la Edge Function `procesar-plano`, que llama
 * a Gemini, guarda proyecto+elementos y devuelve el contrato 0-100.
 * Devuelve los elementos ya convertidos a 3D (con dbId si se pudo leer).
 */
export async function processPlanWithSupabase(
  file: File,
  aspectRatio: number | null,
): Promise<{ projectId?: string; elements: FloorPlanElement[] }> {
  const supabase = requireSupabase()
  const formData = new FormData()
  formData.append("file", file)
  formData.append("name", file.name.replace(/\.[^.]+$/, ""))
  if (aspectRatio) formData.append("aspectRatio", String(aspectRatio))

  const { data, error } = await supabase.functions.invoke("procesar-plano", {
    body: formData,
  })
  if (error) {
    // La Edge Function devuelve { error } en el cuerpo; intentar leerlo.
    let detail = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === "function") {
      try {
        const body = (await ctx.json()) as { error?: string }
        if (body?.error) detail = body.error
      } catch {
        // se queda el mensaje genérico
      }
    }
    throw new Error(detail)
  }

  const respuesta = parseRespuestaBackend(data)
  if (respuesta.elementos.length === 0) {
    throw new Error("No se detectaron elementos en este plano.")
  }

  // Leer los dbId recién creados para que los cambios de estado persistan
  // sin esperar a recargar la página.
  let dbIdByKey: Map<string, string> | undefined
  let labelByKey: Map<string, string> | undefined
  if (respuesta.projectId) {
    const { data: rows } = await supabase
      .from("elements")
      .select("id, element_key, label")
      .eq("project_id", respuesta.projectId)
    if (rows) {
      dbIdByKey = new Map(rows.map((r) => [r.element_key as string, r.id as string]))
      labelByKey = new Map(rows.map((r) => [r.element_key as string, r.label as string]))
    }
  }

  return {
    projectId: respuesta.projectId,
    elements: convertirElementos(respuesta.elementos, {
      aspectRatio: respuesta.aspectRatio ?? aspectRatio,
      dbIdByKey,
      labelByKey,
    }),
  }
}

/** Guarda el cambio de estado de un elemento o parte persistido. */
export async function updateElementStatus(dbId: string, status: Status): Promise<void> {
  const supabase = requireSupabase()
  const { error } = await supabase.from("elements").update({ status }).eq("id", dbId)
  if (error) throw new Error(`No se pudo guardar el estado: ${error.message}`)
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || "modelo"
}

/**
 * Sube un modelo 3D a Storage y guarda el proyecto con sus partes.
 * Devuelve el proyecto creado y las partes con su dbId.
 */
export async function saveModelProject(
  file: File,
  parts: ModelPart[],
): Promise<{ projectId: string; parts: ModelPart[]; modelUrl: string }> {
  const supabase = requireSupabase()
  const path = `models/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, { contentType: file.type || "application/octet-stream" })
  if (uploadError) {
    throw new Error(`No se pudo subir el modelo a Storage: ${uploadError.message}`)
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .insert({ name: file.name.replace(/\.[^.]+$/, ""), kind: "model", source_path: path })
    .select("id")
    .single()
  if (projectError || !project) {
    throw new Error(`No se pudo guardar el proyecto: ${projectError?.message ?? "sin respuesta"}`)
  }

  const { data: rows, error: elementsError } = await supabase
    .from("elements")
    .insert(
      parts.map((part, i) => ({
        project_id: project.id,
        element_key: part.id,
        type: "part",
        label: part.label,
        status: part.status,
        sort_order: i,
      })),
    )
    .select("id, element_key")
  if (elementsError) {
    throw new Error(`No se pudieron guardar las partes: ${elementsError.message}`)
  }

  const dbIdByKey = new Map((rows ?? []).map((r) => [r.element_key as string, r.id as string]))
  const modelUrl = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl
  return {
    projectId: project.id as string,
    parts: parts.map((p) => ({ ...p, dbId: dbIdByKey.get(p.id) })),
    modelUrl,
  }
}
