import { ProviderError } from '../../providers/types'
import type { GenerationRequest } from '../types'
import { fetchPublicEndpoint } from './publicEndpoint'

type ErrorBody = { error?: { code?: string; type?: string; message?: string } }

export async function postProviderJson(url: string, headers: Record<string, string>, body: unknown,
  request: GenerationRequest, provider: string,
  publicTransport = fetchPublicEndpoint): Promise<Record<string, unknown>> {
  const timeout = AbortSignal.timeout(120_000)
  let response: Response
  try {
    request.onRequest?.()
    const requestHeaders = { 'Content-Type': 'application/json', ...headers }
    const signal = AbortSignal.any([request.signal, timeout])
    response = provider === 'openai_compatible'
      ? await publicTransport(url, requestHeaders, JSON.stringify(body), signal)
      : await fetch(url, { method: 'POST', headers: requestHeaders,
        body: JSON.stringify(body), signal, redirect: 'error' })
  } catch {
    if (request.signal.aborted || timeout.aborted) throw new ProviderError('request_timeout', `${provider} request timed out or was cancelled.`)
    throw new ProviderError('network_error', `${provider} could not be reached.`)
  }
  if (!response.ok) {
    const failure = await response.json().catch(() => undefined) as ErrorBody | undefined
    const code = failure?.error?.code ?? failure?.error?.type ?? ''
    if (response.status === 401 || response.status === 403) throw new ProviderError('invalid_api_key', `${provider} rejected its server-side credential.`)
    if (response.status === 429) throw new ProviderError('rate_limited', `${provider} quota or rate limit reached.`)
    if (response.status === 413 || /context|token_limit|prompt_too_long/i.test(code))
      throw new ProviderError('context_limit', `${provider} cannot fit this request in the configured model context.`)
    if (response.status === 404 || /model_not_found/i.test(code)) throw new ProviderError('model_unavailable', `${provider} model is unavailable.`)
    if ([408, 504].includes(response.status)) throw new ProviderError('request_timeout', `${provider} request timed out.`)
    if (response.status >= 500) throw new ProviderError('provider_unavailable', `${provider} is temporarily unavailable.`)
    throw new ProviderError('provider_request_invalid', `${provider} rejected the request (HTTP ${response.status}).`)
  }
  const payload = await response.json().catch(() => undefined) as unknown
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new ProviderError('malformed_response', `${provider} returned an invalid JSON response.`)
  return payload as Record<string, unknown>
}

export function parseStructuredText(value: unknown, provider: string): unknown {
  if (typeof value !== 'string' || !value.trim())
    throw new ProviderError('malformed_response', `${provider} returned no structured output.`)
  const text = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(text) as unknown }
  catch { throw new ProviderError('malformed_response', `${provider} returned malformed structured JSON.`) }
}

export function schemaInstructions(schema: Record<string, unknown>): string {
  return `Return only a JSON object matching this schema. No markdown or commentary. Schema: ${JSON.stringify(schema)}`
}
