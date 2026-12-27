import type { ElementoBackend } from "@/lib/plan-converter"

/**
 * Casa de ejemplo del MODO DEMO (sin Supabase configurado).
 * Es el mismo mock que devolvía el antiguo backend FastAPI: sirve para
 * probar el flujo plano→3D sin credenciales, pero NO es un análisis real
 * de la imagen subida. La UI lo marca como demo.
 */
export const DEMO_ELEMENTOS: ElementoBackend[] = [
  { id: "pared_ext_norte", tipo: "pared", coordenada_inicio_x: 10, coordenada_inicio_y: 10, coordenada_fin_x: 90, coordenada_fin_y: 10 },
  { id: "pared_ext_sur", tipo: "pared", coordenada_inicio_x: 10, coordenada_inicio_y: 90, coordenada_fin_x: 90, coordenada_fin_y: 90 },
  { id: "pared_ext_oeste", tipo: "pared", coordenada_inicio_x: 10, coordenada_inicio_y: 10, coordenada_fin_x: 10, coordenada_fin_y: 90 },
  { id: "pared_ext_este", tipo: "pared", coordenada_inicio_x: 90, coordenada_inicio_y: 10, coordenada_fin_x: 90, coordenada_fin_y: 90 },
  { id: "pared_int_cuarto", tipo: "pared", coordenada_inicio_x: 50, coordenada_inicio_y: 10, coordenada_fin_x: 50, coordenada_fin_y: 60 },
  { id: "pared_int_bano", tipo: "pared", coordenada_inicio_x: 10, coordenada_inicio_y: 45, coordenada_fin_x: 50, coordenada_fin_y: 45 },
  { id: "puerta_principal", tipo: "puerta", coordenada_inicio_x: 40, coordenada_inicio_y: 90, coordenada_fin_x: 48, coordenada_fin_y: 90 },
  { id: "ventana_sala", tipo: "ventana", coordenada_inicio_x: 25, coordenada_inicio_y: 10, coordenada_fin_x: 40, coordenada_fin_y: 10 },
  { id: "tuberia_principal_agua", tipo: "tuberia", coordenada_inicio_x: 15, coordenada_inicio_y: 45, coordenada_fin_x: 15, coordenada_fin_y: 85 },
  { id: "tuberia_desague_bano", tipo: "tuberia", coordenada_inicio_x: 20, coordenada_inicio_y: 45, coordenada_fin_x: 35, coordenada_fin_y: 45 },
]
