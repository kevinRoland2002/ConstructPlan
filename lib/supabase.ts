import { createClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * Cliente de Supabase configurado solo por variables de entorno públicas.
 * Sin NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY la app corre
 * en modo demo (mock local, sin persistencia) y lo anuncia en la UI.
 * La anon key es pública por diseño; la seguridad real la dan las políticas
 * RLS (ver supabase/migrations y el README).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null
  if (!client) {
    client = createClient(url as string, anonKey as string)
  }
  return client
}

export const STORAGE_BUCKET = "constructplan-files"
