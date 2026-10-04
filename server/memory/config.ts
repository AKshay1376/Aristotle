export interface MemoryConfig {
  supabaseUrl: string
  supabaseAnonKey: string
  embeddingProvider: 'gemini'
  embeddingModel: string
  geminiKey: string
}

/** Memory is optional so existing local AI endpoints remain usable without Supabase. */
export function getMemoryConfig(env: NodeJS.ProcessEnv): MemoryConfig | undefined {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? ''
  const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''
  const embeddingProvider = env.ATREUS_EMBEDDING_PROVIDER?.trim() || 'gemini'
  const embeddingModel = env.ATREUS_EMBEDDING_MODEL?.trim() || 'gemini-embedding-2'
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? ''
  if (!supabaseUrl || !supabaseAnonKey || !geminiKey) return undefined
  try { if (new URL(supabaseUrl).protocol !== 'https:') return undefined } catch { return undefined }
  if (embeddingProvider !== 'gemini' || embeddingModel !== 'gemini-embedding-2') return undefined
  return { supabaseUrl, supabaseAnonKey, embeddingProvider, embeddingModel, geminiKey }
}
