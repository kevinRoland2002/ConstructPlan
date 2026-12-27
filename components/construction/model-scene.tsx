"use client"

import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react"
import * as THREE from "three"
import { Canvas, useLoader, type ThreeEvent } from "@react-three/fiber"
import { Grid, OrbitControls } from "@react-three/drei"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js"
import { STATUS_COLORS, type ModelPart } from "@/lib/floor-plan-data"

export type ModelFormat = "glb" | "gltf" | "obj"

export function modelFormatFromName(name: string): ModelFormat | null {
  const ext = name.split(".").pop()?.toLowerCase()
  if (ext === "glb" || ext === "gltf" || ext === "obj") return ext
  return null
}

interface ModelSceneProps {
  url: string
  format: ModelFormat
  parts: ModelPart[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Se llama una vez por modelo con las mallas encontradas. */
  onPartsDiscovered: (parts: { id: string; label: string }[]) => void
  onError: (message: string) => void
}

class ModelErrorBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    this.props.onError(
      `No se pudo cargar el modelo 3D: ${error.message}. ` +
        "Si es .gltf con archivos externos, súbelo como .glb (un solo archivo).",
    )
  }
  render() {
    if (this.state.failed) return null
    return this.props.children
  }
}

interface PreparedModel {
  object: THREE.Group
  discovered: { id: string; label: string }[]
  meshesByPart: Map<string, THREE.Mesh[]>
  scale: number
  offset: THREE.Vector3
}

/**
 * Clona el modelo, indexa sus mallas como partes seleccionables y calcula
 * el encuadre automático: centrado en XZ, base en y=0 y huella máxima de
 * 12 unidades, sea cual sea la escala original del archivo.
 */
function prepareModel(source: THREE.Object3D): PreparedModel {
  const object = source.clone(true) as THREE.Group
  const meshesByPart = new Map<string, THREE.Mesh[]>()
  const discovered: { id: string; label: string }[] = []
  const usedKeys = new Set<string>()
  let counter = 0

  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    counter++
    let key = node.name?.trim() || `part-${counter}`
    if (usedKeys.has(key)) {
      let suffix = 2
      while (usedKeys.has(`${key}-${suffix}`)) suffix++
      key = `${key}-${suffix}`
    }
    usedKeys.add(key)
    node.userData.partKey = key
    // Material propio por malla para poder teñir por estado sin afectar
    // a las demás que compartan material en el archivo original.
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    node.material = materials.map((m) => {
      const clone = m.clone() as THREE.MeshStandardMaterial
      if (clone.color) clone.userData.baseColor = clone.color.clone()
      return clone
    })
    if (node.material.length === 1) node.material = node.material[0]
    node.castShadow = true
    node.receiveShadow = true
    meshesByPart.set(key, [node])
    discovered.push({ id: key, label: node.name?.trim() || `Parte ${counter}` })
  })

  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const maxFootprint = Math.max(size.x, size.z, 0.0001)
  const scale = Math.min(12 / maxFootprint, size.y > 0 ? 8 / size.y : Infinity)
  const offset = new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale)

  return { object, discovered, meshesByPart, scale, offset }
}

function GltfModel(props: Omit<ModelSceneProps, "onError">) {
  const gltf = useLoader(GLTFLoader, props.url)
  return <PreparedView {...props} source={gltf.scene} />
}

function ObjModel(props: Omit<ModelSceneProps, "onError">) {
  const obj = useLoader(OBJLoader, props.url)
  return <PreparedView {...props} source={obj} />
}

function LoadedModel(props: Omit<ModelSceneProps, "onError">) {
  return props.format === "obj" ? <ObjModel {...props} /> : <GltfModel {...props} />
}

function PreparedView({
  url,
  parts,
  selectedId,
  onSelect,
  onPartsDiscovered,
  source,
}: Omit<ModelSceneProps, "onError"> & { source: THREE.Object3D }) {

  const prepared = useMemo(() => prepareModel(source), [source])
  const discoveredFor = useRef<string | null>(null)

  useEffect(() => {
    if (discoveredFor.current !== url) {
      discoveredFor.current = url
      onPartsDiscovered(prepared.discovered)
    }
  }, [url, prepared, onPartsDiscovered])

  // Teñir cada parte según su estado; la seleccionada brilla más.
  useEffect(() => {
    const statusById = new Map(parts.map((p) => [p.id, p.status]))
    for (const [key, meshes] of prepared.meshesByPart) {
      const status = statusById.get(key) ?? "Pending"
      const statusColor = new THREE.Color(STATUS_COLORS[status])
      for (const mesh of meshes) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const material of materials) {
          const std = material as THREE.MeshStandardMaterial
          if (std.color && std.userData.baseColor) {
            std.color.copy(std.userData.baseColor as THREE.Color).lerp(statusColor, 0.45)
          }
          if (std.emissive) {
            std.emissive.copy(statusColor)
            std.emissiveIntensity = key === selectedId ? 0.55 : 0.12
          }
        }
      }
    }
  }, [parts, selectedId, prepared])

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const key = e.object.userData.partKey as string | undefined
    if (key) onSelect(key)
  }

  return (
    <group position={prepared.offset} scale={prepared.scale}>
      <primitive object={prepared.object} onClick={handleClick} />
    </group>
  )
}

export function ModelScene(props: ModelSceneProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [11, 11, 13], fov: 40 }}
      onPointerMissed={() => props.onSelect(null)}
      dpr={[1, 2]}
    >
      <color attach="background" args={["#eef1f6"]} />
      <fog attach="fog" args={["#eef1f6", 28, 55]} />
      <ambientLight intensity={0.7} />
      <hemisphereLight args={["#ffffff", "#c7cedb", 0.6]} />
      <directionalLight
        position={[10, 16, 8]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[-8, 10, -6]} intensity={0.4} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#dfe4ec" roughness={1} />
      </mesh>
      <Grid
        position={[0, 0.01, 0]}
        args={[40, 40]}
        cellSize={1}
        cellThickness={0.6}
        cellColor="#b9c2d0"
        sectionSize={5}
        sectionThickness={1.1}
        sectionColor="#7d8aa0"
        fadeDistance={45}
        fadeStrength={1}
        infiniteGrid
      />

      <ModelErrorBoundary onError={props.onError}>
        <Suspense fallback={null}>
          <LoadedModel {...props} />
        </Suspense>
      </ModelErrorBoundary>

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={4}
        maxDistance={40}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 1, 0]}
      />
    </Canvas>
  )
}
