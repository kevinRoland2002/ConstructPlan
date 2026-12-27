import type { ElementType, FloorPlanElement } from "@/lib/floor-plan-data"

/**
 * Contrato del backend (FastAPI): elementos con coordenadas de plano
 * normalizadas de 0 a 100 (x: izquierda→derecha, y: arriba→abajo).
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
}

const TIPOS_BACKEND: readonly TipoElementoBackend[] = [
  "pared",
  "puerta",
  "ventana",
  "tuberia",
]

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

/** Huella del modelo 3D en unidades del mundo (coincide con INITIAL_ELEMENTS). */
const ANCHO_MUNDO = 12
const FONDO_MUNDO = 9
const ALTO_PARED = 2.4

function esNumero(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor)
}

function esElementoBackend(valor: unknown): valor is ElementoBackend {
  if (typeof valor !== "object" || valor === null) return false
  const el = valor as Record<string, unknown>
  return (
    typeof el.id === "string" &&
    typeof el.tipo === "string" &&
    TIPOS_BACKEND.includes(el.tipo as TipoElementoBackend) &&
    esNumero(el.coordenada_inicio_x) &&
    esNumero(el.coordenada_inicio_y) &&
    esNumero(el.coordenada_fin_x) &&
    esNumero(el.coordenada_fin_y)
  )
}

/**
 * Valida la respuesta JSON del backend sin confiar en su forma.
 * Lanza un error claro si no cumple el contrato.
 */
export function parseRespuestaBackend(data: unknown): RespuestaBackend {
  if (typeof data !== "object" || data === null) {
    throw new Error("El backend devolvió una respuesta no válida.")
  }
  const elementos = (data as Record<string, unknown>).elementos
  if (!Array.isArray(elementos) || !elementos.every(esElementoBackend)) {
    throw new Error("El backend devolvió elementos con un formato no válido.")
  }
  return { elementos }
}

/** Coordenada de plano 0-100 → coordenada del mundo 3D centrada en el origen. */
function aMundoX(x: number): number {
  return (x / 100 - 0.5) * ANCHO_MUNDO
}

function aMundoZ(y: number): number {
  // En el plano y crece hacia abajo (sur); en la escena z crece hacia el sur.
  return (y / 100 - 0.5) * FONDO_MUNDO
}

function etiquetaLegible(el: ElementoBackend): string {
  const nombre = el.id.replace(/[_-]+/g, " ").trim()
  return nombre ? `${ETIQUETA[el.tipo]} · ${nombre}` : ETIQUETA[el.tipo]
}

/**
 * Convierte los elementos 2D del backend (segmentos 0-100) en elementos 3D
 * de la escena: posición centrada, tamaño según la longitud del segmento
 * y rotación Y según su dirección.
 */
export function convertirElementos(elementos: ElementoBackend[]): FloorPlanElement[] {
  const idsUsados = new Set<string>()

  return elementos.map((el) => {
    let id = el.id || `${el.tipo}-${idsUsados.size + 1}`
    if (idsUsados.has(id)) {
      let sufijo = 2
      while (idsUsados.has(`${id}-${sufijo}`)) sufijo++
      id = `${id}-${sufijo}`
    }
    idsUsados.add(id)

    const x1 = aMundoX(el.coordenada_inicio_x)
    const z1 = aMundoZ(el.coordenada_inicio_y)
    const x2 = aMundoX(el.coordenada_fin_x)
    const z2 = aMundoZ(el.coordenada_fin_y)
    const dx = x2 - x1
    const dz = z2 - z1
    const longitud = Math.hypot(dx, dz)
    // La caja/cilindro local corre sobre X; rotar en Y la alinea al segmento.
    const rotationY = longitud > 0 ? -Math.atan2(dz, dx) : 0
    const centroX = (x1 + x2) / 2
    const centroZ = (z1 + z2) / 2
    const base = {
      id,
      label: etiquetaLegible(el),
      type: TIPO_A_ESCENA[el.tipo],
      status: "Pending" as const,
      rotationY,
    }

    switch (el.tipo) {
      case "pared":
        return {
          ...base,
          position: [centroX, ALTO_PARED / 2, centroZ] as [number, number, number],
          size: [Math.max(longitud, 0.2), ALTO_PARED, 0.25] as [number, number, number],
        }
      case "puerta": {
        const ancho = Math.min(Math.max(longitud, 0.8), 2)
        return {
          ...base,
          position: [centroX, 1.05, centroZ] as [number, number, number],
          size: [ancho, 2.1, 0.3] as [number, number, number],
        }
      }
      case "ventana": {
        const ancho = Math.min(Math.max(longitud, 0.6), 3)
        return {
          ...base,
          position: [centroX, 1.55, centroZ] as [number, number, number],
          size: [ancho, 1.1, 0.3] as [number, number, number],
        }
      }
      case "tuberia":
        if (longitud < 0.05) {
          // Punto sin recorrido: bajante vertical.
          return {
            ...base,
            position: [centroX, ALTO_PARED / 2, centroZ] as [number, number, number],
            radius: 0.14,
            length: ALTO_PARED,
          }
        }
        return {
          ...base,
          position: [centroX, 0.3, centroZ] as [number, number, number],
          radius: 0.12,
          length: longitud,
          horizontal: true,
        }
    }
  })
}

/** Atajo: valida la respuesta del backend y la convierte a elementos 3D. */
export function respuestaAElementos3D(data: unknown): FloorPlanElement[] {
  return convertirElementos(parseRespuestaBackend(data).elementos)
}
