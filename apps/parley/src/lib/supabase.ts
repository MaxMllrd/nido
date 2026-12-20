import { createClient } from '@supabase/supabase-js'

// Clés publiques (publishable) : sans danger côté navigateur, la sécurité est assurée par les RLS.
export const SUPABASE_URL = 'https://mbbbpqyajxztgimrxsfj.supabase.co'
const SUPABASE_KEY = 'sb_publishable_Hdv8vXy_QteXAqwqyJVgWg_c4hhI9-v'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'parley-auth' },
})
