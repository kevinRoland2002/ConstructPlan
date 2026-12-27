export type ElementType = "wall" | "door" | "window" | "pipe"
export type Status = "Pending" | "In Progress" | "Completed"

export interface FloorPlanElement {
  id: string
  /** Id de la fila en Supabase, si el elemento está persistido. */
  dbId?: string
  /** Coordenadas de plano 0-100 [x1, y1, x2, y2] de origen, si vino de un plano. */
  planCoords?: [number, number, number, number]
  label: string
  type: ElementType
  status: Status
  /** center position [x, y, z] in world units */
  position: [number, number, number]
  /** box dimensions [width, height, depth] — used by walls & door frames */
  size?: [number, number, number]
  /** cylinder radius — used by pipes */
  radius?: number
  /** cylinder length — used by pipes */
  length?: number
  /** rotation in radians around the Y axis (walls) or Z axis (pipes) */
  rotationY?: number
  /** whether a pipe runs horizontally instead of vertically */
  horizontal?: boolean
}

/** Hex colors for the 3D materials, keyed by status. */
export const STATUS_COLORS: Record<Status, string> = {
  Pending: "#ef4444", // red
  "In Progress": "#f59e0b", // amber
  Completed: "#22c55e", // green
}

/** Tailwind utility classes for status chips in the DOM UI. */
export const STATUS_STYLES: Record<Status, { dot: string; badge: string }> = {
  Pending: {
    dot: "bg-red-500",
    badge: "bg-red-500/10 text-red-600 border-red-500/30",
  },
  "In Progress": {
    dot: "bg-amber-500",
    badge: "bg-amber-500/10 text-amber-600 border-amber-500/30",
  },
  Completed: {
    dot: "bg-green-500",
    badge: "bg-green-500/10 text-green-600 border-green-500/30",
  },
}

export const STATUS_ORDER: Status[] = ["Pending", "In Progress", "Completed"]

/**
 * A simplified single-floor house.
 * Footprint is roughly 12 x 9 units, walls 2.4 units tall, centered on the origin.
 */
export const INITIAL_ELEMENTS: FloorPlanElement[] = [
  // ---- Exterior walls ----
  {
    id: "W-01",
    label: "North Exterior Wall",
    type: "wall",
    status: "Completed",
    position: [0, 1.2, -4.5],
    size: [12, 2.4, 0.25],
  },
  {
    id: "W-02",
    label: "West Exterior Wall",
    type: "wall",
    status: "Completed",
    position: [-6, 1.2, 0],
    size: [0.25, 2.4, 9],
  },
  {
    id: "W-03",
    label: "East Exterior Wall",
    type: "wall",
    status: "In Progress",
    position: [6, 1.2, 0],
    size: [0.25, 2.4, 9],
  },
  {
    id: "W-04",
    label: "South Wall (Left)",
    type: "wall",
    status: "In Progress",
    position: [-4, 1.2, 4.5],
    size: [4, 2.4, 0.25],
  },
  {
    id: "W-05",
    label: "South Wall (Right)",
    type: "wall",
    status: "Pending",
    position: [4, 1.2, 4.5],
    size: [4, 2.4, 0.25],
  },
  // ---- Interior partition walls ----
  {
    id: "W-06",
    label: "Interior Partition",
    type: "wall",
    status: "Pending",
    position: [0, 1.2, -1.5],
    size: [0.2, 2.4, 6],
  },
  {
    id: "W-07",
    label: "Bathroom Partition",
    type: "wall",
    status: "Pending",
    position: [3, 1.2, -2.5],
    size: [6, 2.4, 0.2],
  },
  // ---- Doors (frames) ----
  {
    id: "D-01",
    label: "Front Entry Door",
    type: "door",
    status: "Pending",
    position: [0, 1.05, 4.5],
    size: [1.6, 2.1, 0.3],
  },
  {
    id: "D-02",
    label: "Interior Door",
    type: "door",
    status: "Pending",
    position: [0, 1.05, 1.4],
    size: [1.2, 2.1, 0.25],
    rotationY: Math.PI / 2,
  },
  // ---- Pipes ----
  {
    id: "P-01",
    label: "Kitchen Riser",
    type: "pipe",
    status: "In Progress",
    position: [-5, 1.2, -3.5],
    radius: 0.16,
    length: 2.4,
  },
  {
    id: "P-02",
    label: "Bathroom Supply",
    type: "pipe",
    status: "Pending",
    position: [5, 1.2, -3.5],
    radius: 0.16,
    length: 2.4,
  },
  {
    id: "P-03",
    label: "Ceiling Main Line",
    type: "pipe",
    status: "Pending",
    position: [0, 2.3, -3.5],
    radius: 0.14,
    length: 11,
    horizontal: true,
  },
]

/** Una malla/parte de un modelo 3D cargado directamente (.glb/.gltf/.obj). */
export interface ModelPart {
  /** Clave estable dentro del modelo (nombre de la malla o part-N). */
  id: string
  dbId?: string
  label: string
  status: Status
}
