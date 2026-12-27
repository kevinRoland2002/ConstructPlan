import { test } from "node:test"
import assert from "node:assert/strict"
import {
  convertirElementos,
  huellaMundo,
  parseRespuestaBackend,
} from "../lib/plan-converter.ts"
import { DEMO_ELEMENTOS } from "../lib/demo-plan.ts"

test("parse: clamp a 0-100, fuera degenerados y duplicados, ids únicos", () => {
  const r = parseRespuestaBackend({
    elementos: [
      { id: "pared_1", tipo: "pared", coordenada_inicio_x: -20, coordenada_inicio_y: 10, coordenada_fin_x: 120, coordenada_fin_y: 10 },
      // duplicado invertido de la anterior tras clamp
      { id: "pared_1", tipo: "pared", coordenada_inicio_x: 100, coordenada_inicio_y: 10, coordenada_fin_x: 0, coordenada_fin_y: 10 },
      // degenerada: se descarta
      { id: "pared_x", tipo: "pared", coordenada_inicio_x: 50, coordenada_inicio_y: 50, coordenada_fin_x: 50.2, coordenada_fin_y: 50 },
      // tubería puntual: se conserva (bajante)
      { id: "tuberia_1", tipo: "tuberia", coordenada_inicio_x: 30, coordenada_inicio_y: 30, coordenada_fin_x: 30, coordenada_fin_y: 30 },
      // tipo inválido y números no finitos: se descartan
      { id: "techo_1", tipo: "techo", coordenada_inicio_x: 0, coordenada_inicio_y: 0, coordenada_fin_x: 10, coordenada_fin_y: 10 },
      { id: "pared_y", tipo: "pared", coordenada_inicio_x: NaN, coordenada_inicio_y: 0, coordenada_fin_x: 10, coordenada_fin_y: 10 },
    ],
    aspectRatio: 1.5,
    projectId: "abc",
  })
  assert.equal(r.elementos.length, 2)
  assert.equal(r.elementos[0].coordenada_inicio_x, 0)
  assert.equal(r.elementos[0].coordenada_fin_x, 100)
  assert.equal(r.aspectRatio, 1.5)
  assert.equal(r.projectId, "abc")
})

test("parse: forma inválida lanza error claro", () => {
  assert.throws(() => parseRespuestaBackend(null), /no válida/)
  assert.throws(() => parseRespuestaBackend({}), /formato no válido/)
})

test("huellaMundo respeta el aspecto sin salirse de 12x9", () => {
  assert.deepEqual(huellaMundo(4 / 3), { ancho: 12, fondo: 9 })
  assert.deepEqual(huellaMundo(1), { ancho: 9, fondo: 9 })
  assert.deepEqual(huellaMundo(2), { ancho: 12, fondo: 6 })
  assert.deepEqual(huellaMundo(null), { ancho: 12, fondo: 9 })
  assert.deepEqual(huellaMundo(99), { ancho: 12, fondo: 9 })
})

test("convertir: demo produce 10 elementos 3D con tipos y estados", () => {
  const els = convertirElementos(DEMO_ELEMENTOS, { aspectRatio: 4 / 3 })
  assert.equal(els.length, 10)
  assert.equal(els.filter((e) => e.type === "wall").length, 6)
  assert.equal(els.filter((e) => e.type === "door").length, 1)
  assert.equal(els.filter((e) => e.type === "window").length, 1)
  assert.equal(els.filter((e) => e.type === "pipe").length, 2)
  assert.ok(els.every((e) => e.status === "Pending"))
  assert.equal(new Set(els.map((e) => e.id)).size, 10)
})

test("convertir: puerta cercana a una pared se pega a ella", () => {
  const els = convertirElementos(
    [
      { id: "pared_sur", tipo: "pared", coordenada_inicio_x: 10, coordenada_inicio_y: 90, coordenada_fin_x: 90, coordenada_fin_y: 90 },
      // puerta 2 puntos al norte de la pared (detección imprecisa)
      { id: "puerta_1", tipo: "puerta", coordenada_inicio_x: 40, coordenada_inicio_y: 88, coordenada_fin_x: 48, coordenada_fin_y: 88 },
    ],
    { aspectRatio: 4 / 3 },
  )
  const puerta = els.find((e) => e.type === "door")
  const pared = els.find((e) => e.type === "wall")
  assert.ok(puerta && pared)
  // Mismo z que la pared tras el pegado, y rotación alineada (horizontal).
  assert.ok(Math.abs(puerta.position[2] - pared.position[2]) < 1e-9)
  assert.ok(Math.abs(puerta.rotationY ?? 0) < 1e-9)
})

test("convertir: estados y dbId guardados se restauran por clave", () => {
  const els = convertirElementos(DEMO_ELEMENTOS.slice(0, 1), {
    statusByKey: new Map([["pared_ext_norte", "Completed"]]),
    dbIdByKey: new Map([["pared_ext_norte", "uuid-1"]]),
  })
  assert.equal(els[0].status, "Completed")
  assert.equal(els[0].dbId, "uuid-1")
})

test("convertir: tubería puntual es bajante vertical y la larga horizontal", () => {
  const els = convertirElementos([
    { id: "t1", tipo: "tuberia", coordenada_inicio_x: 20, coordenada_inicio_y: 20, coordenada_fin_x: 20, coordenada_fin_y: 20 },
    { id: "t2", tipo: "tuberia", coordenada_inicio_x: 20, coordenada_inicio_y: 20, coordenada_fin_x: 80, coordenada_fin_y: 20 },
  ])
  assert.equal(els[0].horizontal, undefined)
  assert.equal(els[0].length, 2.4)
  assert.equal(els[1].horizontal, true)
  assert.ok((els[1].length ?? 0) > 5)
})
