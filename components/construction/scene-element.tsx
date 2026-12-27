"use client"

import { useState } from "react"
import type { ThreeEvent } from "@react-three/fiber"
import { STATUS_COLORS, type FloorPlanElement } from "@/lib/floor-plan-data"

interface SceneElementProps {
  element: FloorPlanElement
  selected: boolean
  onSelect: (id: string) => void
}

export function SceneElement({ element, selected, onSelect }: SceneElementProps) {
  const [hovered, setHovered] = useState(false)
  const color = STATUS_COLORS[element.status]

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    onSelect(element.id)
  }

  const handleOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    setHovered(true)
    document.body.style.cursor = "pointer"
  }

  const handleOut = () => {
    setHovered(false)
    document.body.style.cursor = "auto"
  }

  const emissiveIntensity = selected ? 0.9 : hovered ? 0.45 : 0.12

  const commonMaterial = (
    <meshStandardMaterial
      color={color}
      emissive={color}
      emissiveIntensity={emissiveIntensity}
      roughness={0.55}
      metalness={0.1}
      transparent
      opacity={element.type === "wall" ? 0.92 : 1}
    />
  )

  if (element.type === "pipe") {
    const radius = element.radius ?? 0.15
    const length = element.length ?? 2
    // vertical by default; horizontal pipes are rotated 90° around Z
    const rotation: [number, number, number] = element.horizontal
      ? [0, 0, Math.PI / 2]
      : [0, 0, 0]
    return (
      <group position={element.position} rotation={[0, element.rotationY ?? 0, 0]}>
        <mesh
          rotation={rotation}
          onClick={handleClick}
          onPointerOver={handleOver}
          onPointerOut={handleOut}
          castShadow
        >
          <cylinderGeometry args={[radius, radius, length, 20]} />
          {commonMaterial}
        </mesh>
        {selected && (
          <mesh rotation={rotation}>
            <cylinderGeometry args={[radius * 1.35, radius * 1.35, length + 0.05, 20]} />
            <meshBasicMaterial color={color} wireframe transparent opacity={0.7} />
          </mesh>
        )}
      </group>
    )
  }

  if (element.type === "window") {
    const [w, h, d] = element.size ?? [1.4, 1.1, 0.3]
    const frame = 0.1
    return (
      <group position={element.position} rotation={[0, element.rotationY ?? 0, 0]}>
        {/* top and bottom frame */}
        {[-h / 2 + frame / 2, h / 2 - frame / 2].map((y) => (
          <mesh
            key={y}
            position={[0, y, 0]}
            onClick={handleClick}
            onPointerOver={handleOver}
            onPointerOut={handleOut}
          >
            <boxGeometry args={[w, frame, d]} />
            {commonMaterial}
          </mesh>
        ))}
        {/* side frames and center mullion */}
        {[-w / 2 + frame / 2, 0, w / 2 - frame / 2].map((x) => (
          <mesh
            key={x}
            position={[x, 0, 0]}
            onClick={handleClick}
            onPointerOver={handleOver}
            onPointerOut={handleOut}
          >
            <boxGeometry args={[frame, h, d]} />
            {commonMaterial}
          </mesh>
        ))}
      </group>
    )
  }

  if (element.type === "door") {
    const [w, h, d] = element.size ?? [1.4, 2.1, 0.25]
    const jamb = 0.12
    return (
      <group position={element.position} rotation={[0, element.rotationY ?? 0, 0]}>
        {/* left jamb */}
        <mesh
          position={[-w / 2 + jamb / 2, 0, 0]}
          onClick={handleClick}
          onPointerOver={handleOver}
          onPointerOut={handleOut}
        >
          <boxGeometry args={[jamb, h, d]} />
          {commonMaterial}
        </mesh>
        {/* right jamb */}
        <mesh
          position={[w / 2 - jamb / 2, 0, 0]}
          onClick={handleClick}
          onPointerOver={handleOver}
          onPointerOut={handleOut}
        >
          <boxGeometry args={[jamb, h, d]} />
          {commonMaterial}
        </mesh>
        {/* header / lintel */}
        <mesh
          position={[0, h / 2 - jamb / 2, 0]}
          onClick={handleClick}
          onPointerOver={handleOver}
          onPointerOut={handleOut}
        >
          <boxGeometry args={[w, jamb, d]} />
          {commonMaterial}
        </mesh>
      </group>
    )
  }

  // wall (box)
  const size = element.size ?? [1, 2.4, 0.25]
  return (
    <group position={element.position} rotation={[0, element.rotationY ?? 0, 0]}>
      <mesh
        onClick={handleClick}
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        castShadow
        receiveShadow
      >
        <boxGeometry args={size} />
        {commonMaterial}
      </mesh>
      {selected && (
        <mesh scale={[1.02, 1.02, 1.02]}>
          <boxGeometry args={size} />
          <meshBasicMaterial color={color} wireframe transparent opacity={0.6} />
        </mesh>
      )}
    </group>
  )
}
