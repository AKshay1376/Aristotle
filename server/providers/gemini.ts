import { videoAnalysisSchema } from '../schema'
import { debugLog, safeDiagnostic } from '../debug'
import { ProviderError, type AnalysisProvider } from './types'

type GeminiPayload = {
  status?: string
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[]
}

type GeminiFailure = { error?: { code?: string; message?: string; details?: { retryDelay?: string }[] } }

const MAX_429_RETRIES = 3
const MAX_RETRY_DELAY_MS = 60_000
const MAX_TOTAL_RETRY_WAIT_MS = 90_000

export function getRetryDelayMs(
  retryIndex: number,
  response: Response,
  failure?: GeminiFailure,
  now = Date.now(),
  random = Math.random(),
): { delayMs: number; source: 'retry-after' | 'retry-info' | 'backoff' } {
  const header = response.headers.get('Retry-After')?.trim()
  if (header) {
    const seconds = Number(header)
    if (Number.isFinite(seconds) && seconds >= 0) return { delayMs: seconds * 1_000, source: 'retry-after' }
    const date = Date.parse(header)
    if (Number.isFinite(date)) return { delayMs: Math.max(0, date - now), source: 'retry-after' }
  }
  for (const detail of failure?.error?.details ?? []) {
    const match = detail.retryDelay?.match(/^(\d+(?:\.\d+)?)s$/)
    if (match) return { delayMs: Number(match[1]) * 1_000, source: 'retry-info' }
  }
  return { delayMs: 5_000 * 2 ** retryIndex + Math.floor(random * 1_000), source: 'backoff' }
}

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new ProviderError('request_timeout', 'Gemini request was cancelled.'))
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(new ProviderError('request_timeout', 'Gemini request was cancelled.'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted) onAbort()
  })
}

export class GeminiProvider implements AnalysisProvider {
  readonly providerName = 'gemini'
  readonly analysisPolicy = {
    singlePassMaxChars: 450_000,
    chunkChars: 225_000,
    concurrency: 1,
  }
  get modelName(): string { return this.model }

  constructor(private readonly apiKey: string, private readonly model: string) {}

  async generate(system: string, input: string, signal: AbortSignal, onRequest?: () => void,
    output?: { name: string; schema: Record<string, unknown> }): Promise<unknown> {
    const deadline = AbortSignal.timeout(240_000)
    const combinedSignal = AbortSignal.any([signal, deadline])
    const body = JSON.stringify({
      model: this.model,
      system_instruction: system,
      input,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: output?.schema ?? videoAnalysisSchema,
      },
      generation_config: { thinking_level: 'low', max_output_tokens: 8_192 },
      store: false,
    })
    let totalWaitMs = 0

    for (let retryIndex = 0; retryIndex <= MAX_429_RETRIES; retryIndex++) {
      const requestTimeout = AbortSignal.timeout(60_000)
      let response: Response
      onRequest?.()
      debugLog('Gemini', `request_started model=${this.model} attempt=${retryIndex + 1} endpoint=/v1beta/interactions bodyChars=${body.length}`)
      try {
        response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'x-goog-api-key': this.apiKey,
            'Content-Type': 'application/json',
          },
          body,
          signal: AbortSignal.any([combinedSignal, requestTimeout]),
          redirect: 'error',
        })
      } catch (error) {
        const cause = error instanceof Error ? (error as Error & { cause?: unknown }).cause : undefined
        const causeCode = cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined
        const timedOut = combinedSignal.aborted || requestTimeout.aborted
        debugLog('Gemini', `fetch_failed category=${timedOut ? 'request_timeout' : 'network_error'} ` +
          `name=${error instanceof Error ? error.name : 'unknown'} ` +
          `message=${safeDiagnostic(error, this.apiKey)} ` +
          `causeCode=${causeCode ?? 'none'} causeMessage=${safeDiagnostic(cause, this.apiKey)}`)
        if (timedOut) throw new ProviderError('request_timeout', 'Gemini request timed out or was cancelled.')
        throw new ProviderError('network_error', causeCode
          ? `Gemini network connection failed (${causeCode}). Check the server network connection.`
          : 'Gemini network connection failed before an HTTP response. Check the server network connection.')
      }

      debugLog('Gemini', `http_status=${response.status} model=${this.model} attempt=${retryIndex + 1}`)

      if (!response.ok) {
        const failure = await response.json().catch(() => undefined) as GeminiFailure | undefined
        const code = failure?.error?.code
        debugLog('Gemini', `http_error status=${response.status} code=${safeDiagnostic(code ?? 'unknown', this.apiKey)} ` +
          `message=${safeDiagnostic(failure?.error?.message ?? 'none', this.apiKey)}`)
        if (response.status === 401 || response.status === 403 || code === 'authentication' || code === 'permission_denied') {
          throw new ProviderError('invalid_api_key', 'Invalid GEMINI_API_KEY or insufficient Gemini access. Check the server .env file.')
        }
        if (response.status === 429 || code === 'rate_limit_exceeded' || code === 'quota_exceeded' || code === 'too_many_requests' || code === 'RESOURCE_EXHAUSTED') {
          const retry = getRetryDelayMs(retryIndex, response, failure)
          const canRetry = retryIndex < MAX_429_RETRIES && code !== 'quota_exceeded' &&
            retry.delayMs <= MAX_RETRY_DELAY_MS && totalWaitMs + retry.delayMs <= MAX_TOTAL_RETRY_WAIT_MS
          debugLog('Gemini', `429 code=${code ?? 'unknown'} attempt=${retryIndex + 1}/${MAX_429_RETRIES + 1} ` +
            `retry=${canRetry} waitMs=${canRetry ? retry.delayMs : 0} source=${retry.source}`)
          if (!canRetry) throw new ProviderError('rate_limited', 'Gemini quota or rate limit reached. Try again when the limit resets.')
          totalWaitMs += retry.delayMs
          await waitForRetry(retry.delayMs, combinedSignal)
          continue
        }
        if (code === 'model_not_found') {
          throw new ProviderError('model_unavailable', 'The configured Gemini model is unavailable. Check ATREUS_AI_MODEL in the server .env file.')
        }
        if (response.status === 400 || response.status === 404 || code === 'invalid_request' ||
          code === 'parameter_unknown' || code === 'failed_precondition' || code === 'unimplemented') {
          throw new ProviderError('provider_request_invalid',
            `Gemini rejected the request (HTTP ${response.status}). Check the server debug log.`)
        }
        if (response.status === 408 || response.status === 504 || code === 'deadline_exceeded') {
          throw new ProviderError('request_timeout', 'Gemini did not respond before the request deadline.')
        }
        if (response.status >= 500) {
          throw new ProviderError('provider_unavailable', 'Gemini is temporarily unavailable. Try again later.')
        }
        throw new ProviderError('provider_request_invalid', `Gemini rejected the request (HTTP ${response.status}). Check the server debug log.`)
      }

      let payload: GeminiPayload
      try {
        payload = await response.json() as GeminiPayload
      } catch {
        debugLog('Gemini', 'response_parse_failed reason=invalid_json')
        throw new ProviderError('malformed_response', 'Gemini returned invalid JSON.')
      }
      if (payload.status && payload.status !== 'completed') {
        debugLog('Gemini', `response_incomplete status=${safeDiagnostic(payload.status, this.apiKey)}`)
        throw new ProviderError('malformed_response', 'Gemini did not return a complete response.')
      }
      const outputs = payload.steps?.filter((step) => step.type === 'model_output') ?? []
      const text = outputs.at(-1)?.content?.filter((part) => part.type === 'text')
        .map((part) => part.text ?? '').join('')
      if (!text) {
        debugLog('Gemini', `response_parse_failed reason=no_model_output steps=${payload.steps?.length ?? 0}`)
        throw new ProviderError('malformed_response', 'Gemini returned no structured output.')
      }
      try {
        const parsed = JSON.parse(text) as unknown
        debugLog('Gemini', `response_parsed outputChars=${text.length}`)
        return parsed
      } catch {
        debugLog('Gemini', `response_parse_failed reason=invalid_structured_json outputChars=${text.length}`)
        throw new ProviderError('malformed_response', 'Gemini returned malformed structured output.')
      }
    }
    throw new ProviderError('rate_limited', 'Gemini quota or rate limit reached.')
  }
}
