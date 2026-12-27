"use client"

import { useCallback, useRef, useState } from "react"
import { X, UploadCloud, ImageIcon, Box, CheckCircle2, Loader2, TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { FloorPlanElement } from "@/lib/floor-plan-data"
import { convertirElementos } from "@/lib/plan-converter"
import { DEMO_ELEMENTOS } from "@/lib/demo-plan"
import { isSupabaseConfigured } from "@/lib/supabase"
import { processPlanWithSupabase } from "@/lib/project-store"
import { modelFormatFromName, type ModelFormat } from "./model-scene"

export interface PlanProcesadoMeta {
  projectId?: string
  demo: boolean
  name: string
}

export interface ModeloCargado {
  file: File
  url: string
  format: ModelFormat
  name: string
}

interface UploadPlanDialogProps {
  open: boolean
  onClose: () => void
  onPlanProcesado: (elementos: FloorPlanElement[], meta: PlanProcesadoMeta) => void
  onModeloCargado: (modelo: ModeloCargado) => void
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
const MAX_PLAN_BYTES = 10 * 1024 * 1024
const MAX_MODEL_BYTES = 50 * 1024 * 1024

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function imageAspectRatio(file: File): Promise<number | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const aspect = bitmap.width / bitmap.height
    bitmap.close()
    return aspect >= 0.2 && aspect <= 5 ? aspect : null
  } catch {
    return null
  }
}

export function UploadPlanDialog({
  open,
  onClose,
  onPlanProcesado,
  onModeloCargado,
}: UploadPlanDialogProps) {
  const [tab, setTab] = useState<"plan" | "model">("plan")
  const [dragging, setDragging] = useState(false)
  const [rawFile, setRawFile] = useState<File | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const addFiles = useCallback(
    (list: FileList | null) => {
      if (!list || list.length === 0) return
      const file = list[0]
      setError(null)
      if (tab === "plan") {
        if (!IMAGE_TYPES.includes(file.type)) {
          setError("Sube una imagen PNG, JPG o WebP del plano.")
          return
        }
        if (file.size > MAX_PLAN_BYTES) {
          setError("La imagen supera los 10 MB permitidos.")
          return
        }
      } else {
        if (!modelFormatFromName(file.name)) {
          setError("Sube un modelo .glb, .gltf u .obj.")
          return
        }
        if (file.size > MAX_MODEL_BYTES) {
          setError("El modelo supera los 50 MB permitidos.")
          return
        }
      }
      setRawFile(file)
    },
    [tab],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragging(false)
      addFiles(e.dataTransfer.files)
    },
    [addFiles],
  )

  const handleImportPlan = async (file: File) => {
    const aspectRatio = await imageAspectRatio(file)
    if (isSupabaseConfigured) {
      const { projectId, elements } = await processPlanWithSupabase(file, aspectRatio)
      onPlanProcesado(elements, {
        projectId,
        demo: false,
        name: file.name.replace(/\.[^.]+$/, ""),
      })
    } else {
      // Modo demo: sin Supabase no hay análisis real; se muestra la casa
      // de ejemplo marcada como demo, nunca como resultado de la imagen.
      await new Promise((resolve) => setTimeout(resolve, 600))
      onPlanProcesado(convertirElementos(DEMO_ELEMENTOS, { aspectRatio }), {
        demo: true,
        name: "Demo · casa de ejemplo",
      })
    }
  }

  const handleImport = async () => {
    if (!rawFile) return
    setIsProcessing(true)
    setError(null)
    try {
      if (tab === "plan") {
        await handleImportPlan(rawFile)
      } else {
        const format = modelFormatFromName(rawFile.name)
        if (!format) throw new Error("Formato de modelo no soportado.")
        onModeloCargado({
          file: rawFile,
          url: URL.createObjectURL(rawFile),
          format,
          name: rawFile.name.replace(/\.[^.]+$/, ""),
        })
      }
      setRawFile(null)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo procesar el archivo.")
    } finally {
      setIsProcessing(false)
    }
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-title"
    >
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        disabled={isProcessing}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-card shadow-2xl">
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 id="upload-title" className="text-base font-semibold text-foreground">
              {tab === "plan" ? "Subir plano 2D" : "Cargar modelo 3D"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {tab === "plan"
                ? isSupabaseConfigured
                  ? "La imagen se analiza con IA (Gemini vía Supabase) y se guarda el proyecto."
                  : "Modo demo sin Supabase: se mostrará una casa de ejemplo, no un análisis real."
                : "El modelo se abre en el visor y cada malla se puede marcar por estado."}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={isProcessing}
            aria-label="Close"
            className="size-8"
          >
            <X className="size-4" />
          </Button>
        </header>

        <div className="flex gap-2 px-5 pt-4" role="tablist" aria-label="Tipo de carga">
          {(
            [
              { id: "plan", label: "Plano 2D (imagen)" },
              { id: "model", label: "Modelo 3D directo" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              disabled={isProcessing}
              onClick={() => {
                setTab(t.id)
                setRawFile(null)
                setError(null)
              }}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-sm transition-colors",
                tab === t.id
                  ? "border-primary bg-primary/5 font-medium text-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => !isProcessing && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
              dragging
                ? "border-primary bg-primary/5"
                : "border-border bg-background hover:border-primary/50",
              isProcessing && "cursor-not-allowed opacity-50",
            )}
          >
            <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UploadCloud className="size-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                {tab === "plan" ? "Arrastra tu plano aquí" : "Arrastra tu modelo 3D aquí"}
              </p>
              <p className="text-sm text-muted-foreground">
                o <span className="text-primary underline">busca en tu computadora</span>
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {tab === "plan"
                ? "PNG, JPG o WebP de hasta 10 MB"
                : ".glb recomendado (un solo archivo), .gltf u .obj, hasta 50 MB"}
            </p>
            <input
              ref={inputRef}
              type="file"
              accept={tab === "plan" ? ".png,.jpg,.jpeg,.webp" : ".glb,.gltf,.obj"}
              className="sr-only"
              disabled={isProcessing}
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {rawFile && (
            <ul className="mt-4 space-y-2">
              <li className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
                <div className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  {tab === "plan" ? (
                    <ImageIcon className="size-4" aria-hidden="true" />
                  ) : (
                    <Box className="size-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{rawFile.name}</p>
                  <p className="text-xs text-muted-foreground">{formatSize(rawFile.size)}</p>
                </div>
                {!isProcessing && (
                  <CheckCircle2 className="size-4 text-green-500" aria-hidden="true" />
                )}
              </li>
            </ul>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-700"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
          <Button variant="ghost" onClick={onClose} disabled={isProcessing}>
            Cancelar
          </Button>
          <Button onClick={handleImport} disabled={!rawFile || isProcessing}>
            {isProcessing ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tab === "plan" ? "Procesando…" : "Cargando…"}
              </>
            ) : tab === "plan" ? (
              "Importar plano"
            ) : (
              "Abrir modelo"
            )}
          </Button>
        </footer>
      </div>
    </div>
  )
}
