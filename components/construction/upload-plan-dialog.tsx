"use client"

import { useCallback, useRef, useState } from "react"
import { X, UploadCloud, FileText, ImageIcon, CheckCircle2, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

interface UploadPlanDialogProps {
  open: boolean
  onClose: () => void
  // 1. Agregamos esta propiedad para pasarle los datos de la IA al componente padre (el visor 3D)
  onPlanProcesado: (elementos: any[]) => void 
}

// Cambiamos ACCEPTED para enfocarnos en imágenes, ya que procesar PDF requiere librerías extra en FastAPI
const ACCEPTED = ["image/png", "image/jpeg"]

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function UploadPlanDialog({ open, onClose, onPlanProcesado }: UploadPlanDialogProps) {
  const [dragging, setDragging] = useState(false)
  // Guardamos el archivo binario real en lugar de solo texto simulado
  const [rawFile, setRawFile] = useState<File | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const addFiles = useCallback((list: FileList | null) => {
    if (!list || list.length === 0) return
    const file = list[0] // Tomamos solo el primer plano para este flujo simplificado
    
    if (ACCEPTED.includes(file.type)) {
      setRawFile(file)
    } else {
      alert("Por favor sube solo imágenes PNG o JPG.")
    }
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragging(false)
      addFiles(e.dataTransfer.files)
    },
    [addFiles],
  )

  // 2. Esta es la función que se conecta con tu Backend de FastAPI
    const handleImport = async () => {
    if (!rawFile) return
    
    setIsProcessing(true)
    const formData = new FormData()
    formData.append("file", rawFile)

    try {
      const response = await fetch("http://localhost:8000/procesar-plano", {
        method: "POST",
        body: formData,
      })

      if (!response.ok) throw new Error("Error en el servidor backend")

      const data = await response.json()
      
      // TRUCO DE TRADUCCIÓN: Convertimos los campos en español del backend
      // a los campos en inglés que v0.dev y Three.js esperan en el frontend
      const elementosTraducidos = data.elementos.map((el: any) => ({
        id: el.id,
        type: el.tipo, // 'pared' -> 'pared' o v0 lo lee igual
        // Mapeamos las coordenadas a lo que Three.js comúnmente necesita
        startX: el.coordenada_inicio_x,
        startY: el.coordenada_inicio_y,
        endX: el.coordenada_fin_x,
        endY: el.coordenada_fin_y,
        status: "Pending" // Forzamos estado inicial
      }))

      // Enviamos la lista traducida y limpia al mapa 3D
      onPlanProcesado(elementosTraducidos) 
      
      setRawFile(null)
      onClose()
    } catch (error) {
      console.error("Error al conectar con FastAPI:", error)
      alert("No se pudo conectar con el servidor de IA. Asegúrate de tener FastAPI encendido.")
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
              Subir Plano 2D
            </h2>
            <p className="text-sm text-muted-foreground">Arrastra una imagen de tu plano para procesarla con IA.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} disabled={isProcessing} aria-label="Close" className="size-8">
            <X className="size-4" />
          </Button>
        </header>

        <div className="p-5">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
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
              isProcessing && "opacity-50 cursor-not-allowed"
            )}
          >
            <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UploadCloud className="size-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Arrastra tu plano aquí
              </p>
              <p className="text-sm text-muted-foreground">
                o <span className="text-primary underline">busca en tu computadora</span>
              </p>
            </div>
            <p className="text-xs text-muted-foreground">Soporta PNG y JPG de hasta 25 MB</p>
            <input
              ref={inputRef}
              type="file"
              accept=".png,.jpg,.jpeg"
              className="sr-only"
              disabled={isProcessing}
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {rawFile && (
            <ul className="mt-4 space-y-2">
              <li className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
                <div className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <ImageIcon className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{rawFile.name}</p>
                  <p className="text-xs text-muted-foreground">{formatSize(rawFile.size)}</p>
                </div>
                {!isProcessing && <CheckCircle2 className="size-4 text-green-500" aria-hidden="true" />}
              </li>
            </ul>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
          <Button variant="ghost" onClick={onClose} disabled={isProcessing}>
            Cancelar
          </Button>
          {/* 3. El botón ahora llama a handleImport y muestra un spinner si la IA está pensando */}
          <Button onClick={handleImport} disabled={!rawFile || isProcessing}>
            {isProcessing ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Procesando con IA...
              </>
            ) : (
              "Importar Plano"
            )}
          </Button>
        </footer>
      </div>
    </div>
  )
}
