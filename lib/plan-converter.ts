import type { ElementType, FloorPlanElement, Status } from "@/lib/floor-plan-data"

/**
 * Contrato del backend (Edge Function de Supabase `procesar-plano`, o el
 * mock de demostración): elementos con coordenadas de plano normalizadas
 * de 0 a 100 (x: izquierda→derecha, y: arriba→abajo, origen arriba-izquierda).
 * Cada elemento es un segmento de centro a centro.
 */
export type TipoElementoBackend = "pared" | "puerta" | "ventana" | "tuberia"

export interface ElementoBackend {
  id: string
  tipo: TipoElementoBackend
  coordenada_inicio_x: number
  coordenada_inicio_y: number
  coordenada_fin_x: number
  coordenada_fin_y: number
}

export interface RespuestaBackend {
  elementos: ElementoBackend[]
  aspectRatio?: number | null
  projectId?: string
  demo?: boolean
}

const TIPOS_BACKEND: readonly TipoElementoBackend[] = ["pared", "puerta", "ventana", "tuberia"]

const TIPO_A_ESCENA: Record<TipoElementoBackend, ElementType> = {
  pared: "wall",
  puerta: "door",
  ventana: "window",
  tuberia: "pipe",
}

const ETIQUETA: Record<TipoElementoBackend, string> = {
  pared: "Pared",
  puerta: "Puerta",
  ventana: "Ventana",
  tuberia: "Tubería",
}

const ANCHO_MAX = 12
const FONDO_MAX = 9
const ALTO_PARED = 2.4
const ASPECTO_DEFECTO = ANCHO_MAX / FONDO_MAX
export const MAX_ELEMENTOS = 200
const LONGITUD_MINIMA_PLANO = 0.5
const DISTANCIA_PEGADO = 3

function esNumero(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor)
}

function clamp100(valor: number): number {
  return Math.min(100, Math.max(0, valor))
}

function longitudPlano(el: ElementoBackend): number {
  return Math.hypot(
    el.coordenada_fin_x - el.coordenada_inicio_x,
    el.coordenada_fin_y - el.coordenada_inicio_y,
  )
}

function sanearElemento(valor: unknown): ElementoBackend | null {
  if (typeof valor !== "object" || valor === null) return null
  const el = valor as Record<string, unknown>
  if (
    typeof el.tipo !== "string" ||
    !TIPOS_BACKEND.includes(el.tipo as TipoElementoBackend) ||
    !esNumero(el.coordenada_inicio_x) ||
    !esNumero(el.coordenada_inicio_y) ||
    !esNumero(el.coordenada_fin_x) ||
    !esNumero(el.coordenada_fin_y)
  ) {
    return null
  }
  const idCrudo = typeof el.id === "string" ? el.id.trim() : ""
  return {
    id: idCrudo || `${el.tipo as string}_sin_id`,
    tipo: el.tipo as TipoElementoBackend,
    coordenada_inicio_x: clamp100(el.coordenada_inicio_x),
    coordenada_inicio_y: clamp100(el.coordenada_inicio_y),
    coordenada_fin_x: clamp100(el.coordenada_fin_x),
    coordenada_fin_y: clamp100(el.coordenada_fin_y),
  }
}

function claveDuplicado(el: ElementoBackend): string {
  const a = `${Math.round(el.coordenada_inicio_x)},${Math.round(el.coordenada_inicio_y)}`
  const b = `${Math.round(el.coordenada_fin_x)},${Math.round(el.coordenada_fin_y)}`
  return a < b ? `${el.tipo}:${a}-${b}` : `${el.tipo}:${b}-${a}`
}

/**
 * Valida y sanea la respuesta del backend sin confiar en su forma:
 * clamp a 0-100, fuera degenerados (salvo tubería puntual = bajante),
 * fuera duplicados, ids únicos y tope de elementos.
 */
export function parseRespuestaBackend(data: unknown): RespuestaBackend {
  if (typeof data !== "object" || data === null) {
    throw new Error("El backend devolvió una respuesta no válida.")
  }
  const obj = data as Record<string, unknown>
  if (!Array.isArray(obj.elementos)) {
    throw new Error("El backend devolvió elementos con un formato no válido.")
  }

  const vistos = new Set<string>()
  const idsUsados = new Set<string>()
  const elementos: ElementoBackend[] = []
  for (const crudo of obj.elementos) {
    const el = sanearElemento(crudo)
    if (!el) continue
    if (el.tipo !== "tuberia" && longitudPlano(el) < LONGITUD_MINIMA_PLANO) continue
    const clave = claveDuplicado(el)
    if (vistos.has(clave)) continue
    vistos.add(clave)
    let id = el.id
    if (idsUsados.has(id)) {
      let sufijo = 2
      while (idsUsados.has(`${id}-${sufijo}`)) sufijo++
      id = `${id}-${sufijo}`
    }
    idsUsados.add(id)
    elementos.push({ ...el, id })
    if (elementos.length >= MAX_ELEMENTOS) break
  }

  const aspectRatio =
    esNumero(obj.aspectRatio) && obj.aspectRatio >= 0.2 && obj.aspectRatio <= 5
      ? obj.aspectRatio
      : null

  return {
    elementos,
    aspectRatio,
    projectId: typeof obj.projectId === "string" ? obj.projectId : undefined,
    demo: obj.demo === true,
  }
}

/**
 * Huella del mundo 3D que respeta el aspecto de la imagen del plano:
 * cabe en 12×9 sin estirar el plano (antes todo se forzaba a 12×9 y un
 * plano cuadrado salía deformado).
 */
export function huellaMundo(aspectRatio?: number | null): { ancho: number; fondo: number } {
  const aspecto =
    aspectRatio && aspectRatio >= 0.2 && aspectRatio <= 5 ? aspectRatio : ASPECTO_DEFECTO
  if (aspecto >= ANCHO_MAX / FONDO_MAX) {
    return { ancho: ANCHO_MAX, fondo: ANCHO_MAX / aspecto }
  }
  return { ancho: FONDO_MAX * aspecto, fondo: FONDO_MAX }
}

function etiquetaLegible(el: ElementoBackend): string {
  const nombre = el.id.replace(/[_-]+/g, " ").trim()
  return nombre ? `${ETIQUETA[el.tipo]} · ${nombre}` : ETIQUETA[el.tipo]
}

/**
 * Proyecta el centro de una puerta/ventana sobre la pared más cercana si
 * está cerca: la detección por IA suele dejarlas fuera de la pared.
 */
function pegarAPared(
  el: ElementoBackend,
  paredes: ElementoBackend[],
): { cx: number; cy: number; anguloPlano: number } | null {
  const cx = (el.coordenada_inicio_x + el.coordenada_fin_x) / 2
  const cy = (el.coordenada_inicio_y + el.coordenada_fin_y) / 2
  let mejor: { cx: number; cy: number; anguloPlano: number; dist: number } | null = null

  for (const pared of paredes) {
    const dx = pared.coordenada_fin_x - pared.coordenada_inicio_x
    const dy = pared.coordenada_fin_y - pared.coordenada_inicio_y
    const largo2 = dx * dx + dy * dy
    if (largo2 === 0) continue
    const t = Math.min(
      1,
      Math.max(
        0,
        ((cx - pared.coordenada_inicio_x) * dx + (cy - pared.coordenada_inicio_y) * dy) / largo2,
      ),
    )
    const px = pared.coordenada_inicio_x + t * dx
    const py = pared.coordenada_inicio_y + t * dy
    const dist = Math.hypot(cx - px, cy - py)
    if (dist <= DISTANCIA_PEGADO && (!mejor || dist < mejor.dist)) {
      mejor = { cx: px, cy: py, anguloPlano: Math.atan2(dy, dx), dist }
    }
  }
  return mejor
}

export interface OpcionesConversion {
  aspectRatio?: number | null
  statusByKey?: ReadonlyMap<string, Status>
  dbIdByKey?: ReadonlyMap<string, string>
  labelByKey?: ReadonlyMap<string, string>
}

/**
 * Convierte los elementos 2D (segmentos 0-100) en elementos 3D: posición
 * respetando el aspecto del plano, tamaño según longitud, rotación Y según
 * dirección, alturas por tipo, puertas/ventanas pegadas a su pared.
 */
export function convertirElementos(
  elementos: ElementoBackend[],
  opciones: OpcionesConversion = {},
): FloorPlanElement[] {
  const { ancho, fondo } = huellaMundo(opciones.aspectRatio)
  const aMundoX = (x: number) => (x / 100 - 0.5) * ancho
  const aMundoZ = (y: number) => (y / 100 - 0.5) * fondo
  const paredes = elementos.filter((el) => el.tipo === "pared")

  return elementos.map((el) => {
    const x1 = aMundoX(el.coordenada_inicio_x)
    const z1 = aMundoZ(el.coordenada_inicio_y)
    const x2 = aMundoX(el.coordenada_fin_x)
    const z2 = aMundoZ(el.coordenada_fin_y)
    const dx = x2 - x1
    const dz = z2 - z1
    const longitud = Math.hypot(dx, dz)
    let rotationY = longitud > 0 ? -Math.atan2(dz, dx) : 0
    let centroX = (x1 + x2) / 2
    let centroZ = (z1 + z2) / 2

    if (el.tipo === "puerta" || el.tipo === "ventana") {
      const pegado = pegarAPared(el, paredes)
      if (pegado) {
        centroX = aMundoX(pegado.cx)
        centroZ = aMundoZ(pegado.cy)
        const dirX = Math.cos(pegado.anguloPlano) * ancho
        const dirZ = Math.sin(pegado.anguloPlano) * fondo
        rotationY = -Math.atan2(dirZ, dirX)
      }
    }

    const base = {
      id: el.id,
      dbId: opciones.dbIdByKey?.get(el.id),
      label: opciones.labelByKey?.get(el.id) ?? etiquetaLegible(el),
      type: TIPO_A_ESCENA[el.tipo],
      status: opciones.statusByKey?.get(el.id) ?? ("Pending" as Status),
      rotationY,
      planCoords: [
        el.coordenada_inicio_x,
        el.coordenada_inicio_y,
        el.coordenada_fin_x,
        el.coordenada_fin_y,
      ] as [number, number, number, number],
    }

    switch (el.tipo) {
      case "pared":
        return {
          ...base,
          position: [centroX, ALTO_PARED / 2, centroZ] as [number, number, number],
          size: [Math.max(longitud, 0.2), ALTO_PARED, 0.25] as [number, number, number],
        }
      case "puerta": {
        const anchoPuerta = Math.min(Math.max(longitud, 0.8), 2)
        return {
          ...base,
          position: [centroX, 1.05, centroZ] as [number, number, number],
          size: [anchoPuerta, 2.1, 0.34] as [number, number, number],
        }
      }
      case "ventana": {
        const anchoVentana = Math.min(Math.max(longitud, 0.6), 3)
        return {
          ...base,
          position: [centroX, 1.55, centroZ] as [number, number, number],
          size: [anchoVentana, 1.1, 0.34] as [number, number, number],
        }
      }
      case "tuberia":
        if (longitud < 0.05) {
          return {
            ...base,
            position: [centroX, ALTO_PARED / 2, centroZ] as [number, number, number],
            radius: 0.14,
            length: ALTO_PARED,
          }
        }
        return {
          ...base,
          position: [centroX, 0.18, centroZ] as [number, number, number],
          radius: 0.1,
          length: longitud,
          horizontal: true,
        }
    }
  })
}

export function respuestaAElementos3D(data: unknown): FloorPlanElement[] {
  const respuesta = parseRespuestaBackend(data)
  return convertirElementos(respuesta.elementos, { aspectRatio: respuesta.aspectRatio })
}
