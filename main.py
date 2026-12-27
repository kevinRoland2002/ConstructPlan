# -*- coding: utf-8 -*-
"""
Servidor Backend FastAPI para el Procesamiento de Planos 2D con Google GenAI.

Comandos para instalar dependencias y ejecutar en tu laptop:
  pip install fastapi uvicorn google-genai pydantic pillow python-multipart

Para ejecutar el servidor:
  export GEMINI_API_KEY="tu_api_key"
  uvicorn fastapi_server:app --reload --port 8000
"""

import os
import io
from typing import List, Literal
from fastapi import FastAPI, UploadFile, File, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from PIL import Image
from google import genai
from google.genai import types

# --- MODELOS DE DATOS PARA SALIDA ESTRUCTURADA (Structured Outputs) ---

class ElementoPlano(BaseModel):
    id: str = Field(
        ..., 
        description="Identificador único del elemento (ej: pared_1, puerta_2, ventana_1, tuberia_3)"
    )
    tipo: Literal['pared', 'puerta', 'ventana', 'tuberia'] = Field(
        ..., 
        description="El tipo de elemento identificado en el plano arquitectónico"
    )
    coordenada_inicio_x: float = Field(
        ..., 
        ge=0.0, 
        le=100.0, 
        description="Coordenada X de inicio en un plano de 0 a 100 (0 = izquierda, 100 = derecha)"
    )
    coordenada_inicio_y: float = Field(
        ..., 
        ge=0.0, 
        le=100.0, 
        description="Coordenada Y de inicio en un plano de 0 a 100 (0 = arriba, 100 = abajo)"
    )
    coordenada_fin_x: float = Field(
        ..., 
        ge=0.0, 
        le=100.0, 
        description="Coordenada X de fin en un plano de 0 a 100 (0 = izquierda, 100 = derecha)"
    )
    coordenada_fin_y: float = Field(
        ..., 
        ge=0.0, 
        le=100.0, 
        description="Coordenada Y de fin en un plano de 0 a 100 (0 = arriba, 100 = abajo)"
    )

class RespuestaPlano(BaseModel):
    elementos: List[ElementoPlano] = Field(
        ..., 
        description="Lista de elementos estructurales e instalaciones identificados en el plano 2D"
    )

# --- INICIALIZACIÓN DE LA APLICACIÓN FASTAPI ---

app = FastAPI(
    title="API de Procesamiento de Planos 2D",
    version="1.0.0"
)

# Configuración de CORS para permitir conexiones desde cualquier origen (React, Vue, etc.)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- ENDPOINT DE PROCESAMIENTO ---

@app.post(
    "/procesar-plano", 
    response_model=RespuestaPlano,
    status_code=status.HTTP_200_OK
)
async def procesar_plano(file: UploadFile = File(...)):
    # Validamos el archivo solo por formalidad
    if file.content_type not in ["image/png", "image/jpeg", "image/jpg"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato inválido. Solo PNG o JPG."
        )

    try:
        print(f"--- SIMULANDO PROCESAMIENTO DEL PLANO: {file.filename} ---")
        
        # Simulamos exactamente lo que Gemini nos devolvería:
        # Coordenadas de 0 a 100 para dibujar una casa básica de ejemplo
        mock_elementos = [
            # Paredes Exteriores (Perímetro)
            {"id": "pared_ext_norte", "tipo": "pared", "coordenada_inicio_x": 10.0, "coordenada_inicio_y": 10.0, "coordenada_fin_x": 90.0, "coordenada_fin_y": 10.0},
            {"id": "pared_ext_sur", "tipo": "pared", "coordenada_inicio_x": 10.0, "coordenada_inicio_y": 90.0, "coordenada_fin_x": 90.0, "coordenada_fin_y": 90.0},
            {"id": "pared_ext_oeste", "tipo": "pared", "coordenada_inicio_x": 10.0, "coordenada_inicio_y": 10.0, "coordenada_fin_x": 10.0, "coordenada_fin_y": 90.0},
            {"id": "pared_ext_este", "tipo": "pared", "coordenada_inicio_x": 90.0, "coordenada_inicio_y": 10.0, "coordenada_fin_x": 90.0, "coordenada_fin_y": 90.0},
            
            # Paredes Internas (Divisiones de cuartos)
            {"id": "pared_int_cuarto", "tipo": "pared", "coordenada_inicio_x": 50.0, "coordenada_inicio_y": 10.0, "coordenada_fin_x": 50.0, "coordenada_fin_y": 60.0},
            {"id": "pared_int_bano", "tipo": "pared", "coordenada_inicio_x": 10.0, "coordenada_inicio_y": 45.0, "coordenada_fin_x": 50.0, "coordenada_fin_y": 45.0},
            
            # Puertas y Ventanas
            {"id": "puerta_principal", "tipo": "puerta", "coordenada_inicio_x": 40.0, "coordenada_inicio_y": 90.0, "coordenada_fin_x": 48.0, "coordenada_fin_y": 90.0},
            {"id": "ventana_sala", "tipo": "ventana", "coordenada_inicio_x": 25.0, "coordenada_inicio_y": 10.0, "coordenada_fin_x": 40.0, "coordenada_fin_y": 10.0},
            
            # Tuberías (Instalaciones)
            {"id": "tuberia_principal_agua", "tipo": "tuberia", "coordenada_inicio_x": 15.0, "coordenada_inicio_y": 45.0, "coordenada_fin_x": 15.0, "coordenada_fin_y": 85.0},
            {"id": "tuberia_desague_bano", "tipo": "tuberia", "coordenada_inicio_x": 20.0, "coordenada_inicio_y": 45.0, "coordenada_fin_x": 35.0, "coordenada_fin_y": 45.0}
        ]

        # Retornamos la estructura exacta que FastAPI y Pydantic esperan
        return {"elementos": mock_elementos}

    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error en simulación: {str(e)}"
        )

# --- INICIO DEL SERVIDOR LOCAL ---

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("fastapi_server:app", host="0.0.0.0", port=8000, reload=True)