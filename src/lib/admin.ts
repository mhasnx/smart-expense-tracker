// Super admin: only this email can open /admin (checked in UI and in
// database RLS policies in supabase/admin.sql). Password is set by the
// admin himself at signup/login; never stored in code.
export const ADMIN_EMAIL = 'mahmudulhm2003@gmail.com'
export const isAdminEmail = (email?: string | null) =>
  (email ?? '').trim().toLowerCase() === ADMIN_EMAIL
