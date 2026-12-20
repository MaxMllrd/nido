import { supabase } from './supabase'

export async function ai<T = any>(action: string, payload: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke('parley-ai', { body: { action, payload } })
  if (error) {
    let msg = error.message
    try {
      const body = await (error as any).context?.json?.()
      if (body?.error) msg = body.error
    } catch { /* ignore */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data as T
}
