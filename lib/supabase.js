import { createClient } from '@supabase/supabase-js';

// Returns null when the env variables are missing, so pages can show a setup message
// instead of crashing the build.
export function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export function rupees(value) {
  return '₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
