import { test } from "node:test"
import assert from "node:assert/strict"
import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"

/** Genera un GLB mínimo válido: dos triángulos con nombre (dos partes). */
function makeGlb(): ArrayBuffer {
  // Posiciones: triángulo A en x 0..1, triángulo B en x 2..3.
  const positions = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    2, 0, 0, 3, 0, 0, 2, 1, 0,
  ])
  const bin = Buffer.from(positions.buffer)
  const gltf = {
    asset: { version: "2.0", generator: "constructplan-test" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, name: "MuroNorte" },
      { mesh: 1, name: "Columna" },
    ],
    meshes: [
      { name: "MuroNorte", primitives: [{ attributes: { POSITION: 0 } }] },
      { name: "Columna", primitives: [{ attributes: { POSITION: 1 } }] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: "VEC3", min: [2, 0, 0], max: [3, 1, 0] },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 36 },
    ],
    buffers: [{ byteLength: bin.length }],
  }
  const json = Buffer.from(JSON.stringify(gltf), "utf8")
  const jsonPadded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
  const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)])
  const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0) // "glTF"
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonPadded.length, 12)
  out.writeUInt32LE(0x4e4f534a, 16) // "JSON"
  jsonPadded.copy(out, 20)
  const binStart = 20 + jsonPadded.length
  out.writeUInt32LE(binPadded.length, binStart)
  out.writeUInt32LE(0x004e4942, binStart + 4) // "BIN\0"
  binPadded.copy(out, binStart + 8)
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer
}

test("GLTFLoader parsea un GLB y expone sus mallas como partes", async () => {
  const loader = new GLTFLoader()
  const gltf = await loader.parseAsync(makeGlb(), "")
  const names: string[] = []
  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) names.push(node.name)
  })
  assert.deepEqual(names.sort(), ["Columna", "MuroNorte"])
  const box = new THREE.Box3().setFromObject(gltf.scene)
  assert.equal(box.max.x, 3)
})
