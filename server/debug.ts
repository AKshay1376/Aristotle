export const debugEnabled = () => process.env.NODE_ENV !== 'production' && process.env.ATREUS_DEBUG === 'true'

export function debugLog(area: 'Ask' | 'Apply' | 'Gemini' | 'Gateway' | 'Article' | 'X' | 'Shopping', message: string): void {
  if (debugEnabled()) console.debug(`[Aristotle/${area}] ${safeDiagnostic(message, '')}`)
}

export function safeDiagnostic(value: unknown, secret: string): string {
  const raw = typeof value === 'string' ? value : value instanceof Error ? value.message : String(value ?? '')
  const secrets = [secret, ...Object.entries(process.env)
    .filter(([name]) => /(?:API_KEY|SERVICE_ROLE_KEY|PASSWORD|SECRET|ACCESS_TOKEN|REFRESH_TOKEN)$/.test(name))
    .map(([, value]) => value)].filter((value): value is string => Boolean(value))
  let redacted = raw
  for (const value of secrets) redacted = redacted.replaceAll(value, '[redacted]')
  return redacted
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[redacted]')
    .replace(/\b(?:AIza[\w-]{30,}|gsk_[\w-]{30,}|xai-[\w-]{30,}|sk-(?:proj-)?[\w-]{30,})/g, '[redacted]')
    .replace(/(api[_-]?key|authorization|password|secret|token)\s*[:=]\s*[^\s&,;]+/gi, '$1=[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 400)
}
