"use client"

import { Canvas } from "@react-three/fiber"
import { Grid, OrbitControls } from "@react-three/drei"
import type { FloorPlanElement } from "@/lib/floor-plan-data"
import { SceneElement } from "./scene-element"

interface FloorPlanSceneProps {
  elements: FloorPlanElement[]
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export function FloorPlanScene({ elements, selectedId, onSelect }: FloorPlanSceneProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [11, 11, 13], fov: 40 }}
      onPointerMissed={() => onSelect(null)}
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

      {/* Ground slab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#dfe4ec" roughness={1} />
      </mesh>

      {/* Blueprint grid */}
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

      {elements.map((el) => (
        <SceneElement
          key={el.id}
          element={el}
          selected={el.id === selectedId}
          onSelect={onSelect}
        />
      ))}

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={6}
        maxDistance={32}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 1, 0]}
      />
    </Canvas>
  )
}
