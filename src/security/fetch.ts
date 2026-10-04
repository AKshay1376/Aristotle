/** Supabase credentials must never be forwarded to an HTTP redirect target. */
export const fetchWithoutRedirects: typeof fetch = (input, init) =>
  fetch(input, { ...init, redirect: 'error' })
