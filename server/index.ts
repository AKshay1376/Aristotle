import { parseRuntimeConfig, originAllowed } from './runtime'
import { AccountLimiter, CloudAccessError, createAuthVerifier, createReadinessProbe, healthSummary, newRequestId, productionLog, publicErrorMessage, requestContext } from './production'
import { version } from '../package.json'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { analyzeVideo } from './analysis'
import { analyzeArticle } from './articleAnalysis'
import { analyzeX } from './xAnalysis'
import { analyzeProduct } from './productAnalysis'
import { answerQuestion } from './ask'
import { applyToProject } from './apply'
import { debugLog } from './debug'
import { ConfigurationError, loadServerEnvironment, parseServerConfig } from './config'
import { AIGateway, parseRequestPreferences } from './ai/gateway'
import { GENERATION_TASKS } from '../src/ai/providerPreferences'
import type { GenerationTask } from '../src/ai/providerPreferences'
import { ProviderError } from './providers/types'
import { validateAnalyzeVideoRequest } from '../src/ai/validation'
import { validateArticleDocument } from '../src/article/validation'
import { validateXDocument } from '../src/x/validation'
import { validateProductDocument } from '../src/shopping/validation'
import type { CompareProductResponse } from '../src/shopping/comparison/types'
import { compareProduct } from './shopping/compare'
import { recommendProducts } from './shopping/recommend'
import { parseRecommendationRequest, RecommendationRequestError } from '../src/shopping/recommendations/request'
import { SerpApiShoppingProvider } from './shopping/providers/serpapi'
import { guestRepository, serviceRepository, trackingCloudConfig, TrackingAuthError } from './shopping/tracking/auth'
import { TrackingRequestError } from './shopping/tracking/api'
import { startTrackingScheduler } from './shopping/tracking/scheduler'
import { handleTrackingRequest } from './shopping/tracking/routes'
import type { AnalysisErrorCode, AnalyzeVideoResponse } from '../src/ai/types'
import { validateAskRequest } from '../src/ask/validation'
import type { AskResponse } from '../src/ask/types'
import { validateApplyRequest } from '../src/apply/validation'
import { getMemoryConfig } from './memory/config'
import { MemoryAuthError } from './memory/auth'
import { GeminiEmbeddingProvider } from './memory/embedding'
import { handleMemoryRequest, memoryPaths } from './memory/routes'
import { clearVideoProgress, readVideoProgress, recordVideoProgress } from './videoProgress'

let runtime: ReturnType<typeof parseRuntimeConfig>
let config: ReturnType<typeof parseServerConfig>
try {
  loadServerEnvironment()
  config = parseServerConfig(process.env)
  runtime = parseRuntimeConfig(process.env)
} catch (error) {
  if (error instanceof ConfigurationError) {
    for (const message of error.messages) console.error(message)
    console.error('Copy .env.example to .env, fill in the values, then restart the Aristotle AI server.')
  } else {
    console.error('Could not load the server .env file. Check its syntax and file permissions.')
  }
  process.exit(1)
}
const port = runtime.port
const allowedOrigin = `chrome-extension://${config.extensionId}`
let gateway: AIGateway
try {
  gateway = new AIGateway(config, process.env)
} catch (error) {
  console.error(error instanceof Error ? `Invalid AI provider configuration: ${error.message}` :
    'Invalid AI provider configuration.')
  process.exit(1)
}
const shoppingProvider = process.env.SERPAPI_API_KEY?.trim()
  ? new SerpApiShoppingProvider(process.env.SERPAPI_API_KEY.trim()) : undefined
const trackingCloud = trackingCloudConfig(process.env)
const trackingService = trackingCloud ? serviceRepository(trackingCloud) : undefined
const memoryConfig = getMemoryConfig(process.env)
const embedder = memoryConfig ? new GeminiEmbeddingProvider(memoryConfig.geminiKey, memoryConfig.embeddingModel) : undefined
const verifyUser = runtime.production && trackingCloud ? createAuthVerifier(trackingCloud.url, trackingCloud.anonKey) : undefined
const probeDatabase = trackingCloud ? createReadinessProbe(trackingCloud.url, trackingCloud.anonKey) : undefined
const limiter = new AccountLimiter()
const errorCategories = new WeakMap<ServerResponse, string>()
let askRequestCount = 0
let applyRequestCount = 0
const emailConfirmedHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Email confirmed</title></head><body><main><h1>Email confirmed</h1><p>Your email has been confirmed. You can close this tab and return to Aristotle.</p></main></body></html>'

function sendJson(res: ServerResponse, status: number, value: unknown, origin?: string) {
  if (runtime.production && value && typeof value === 'object' && 'error' in value) {
    const error = (value as { error: { code: string } }).error
    errorCategories.set(res, error.code)
    value = { ok: false, error: { code: error.code, message: publicErrorMessage(error.code) } }
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Expose-Headers': 'X-Request-ID', Vary: 'Origin' } : {}),
  })
  res.end(JSON.stringify(value))
}

function sendError(res: ServerResponse, status: number, code: AnalysisErrorCode, message: string, origin?: string) {
  const response: AnalyzeVideoResponse = { ok: false, error: { code, message } }
  sendJson(res, status, response, origin)
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('invalid_content_type')
  let bytes = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.length
    if (bytes > 8_000_000) throw new Error('body_too_large')
    chunks.push(buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host
  if (!runtime.production && host !== `127.0.0.1:${port}`) {
    sendError(res, 403, 'backend_unavailable', 'Request origin is not allowed.')
    return
  }
  let requestUrl: URL
  try {
    // This server accepts origin-form paths, never proxy-style absolute targets.
    const target = req.url ?? '/'
    if (!target.startsWith('/') || target.startsWith('//')) throw new Error('invalid_request_target')
    requestUrl = new URL(target, `http://127.0.0.1:${port}`)
  } catch {
    sendError(res, 400, 'provider_request_invalid', 'Request URL is invalid.')
    return
  }
  const path = requestUrl.pathname
  const context = requestContext.getStore()
  if (context) context.route = ['/health', '/readiness', '/auth/confirmed', '/api/analyze-video', '/api/analyze-video/progress',
    '/api/analyze-article', '/api/analyze-x', '/api/analyze-product', '/api/compare-product', '/api/recommend-products',
    '/api/ask', '/api/apply', ...memoryPaths, ...['list', 'create', 'check', 'toggle', 'delete', 'events', 'ack', 'due']
      .map((action) => `/api/tracking/${action}`)].includes(path) ? path : 'unknown'
  if (req.method === 'GET' && path === '/auth/confirmed') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
    })
    res.end(emailConfirmedHtml)
    return
  }
  const origin = req.headers.origin
  if ((origin && !originAllowed(origin, config.extensionId)) ||
    (!(req.method === 'GET' && (path === '/health' || path === '/readiness')) && origin !== allowedOrigin)) {
    sendError(res, 403, 'backend_unavailable', 'Request origin is not allowed.')
    return
  }
  let preferences: ReturnType<typeof parseRequestPreferences>
  try {
    const rawPreference = req.headers['x-atreus-ai-preference']
    preferences = parseRequestPreferences(typeof rawPreference === 'string' ? rawPreference : undefined)
  } catch {
    sendError(res, 400, 'provider_request_invalid', 'AI preference header is invalid.', req.headers.origin)
    return
  }
  const trackingPath = path.startsWith('/api/tracking/')
  const askRequestId = req.method === 'POST' && path === '/api/ask' ? ++askRequestCount : undefined
  const applyRequestId = req.method === 'POST' && path === '/api/apply' ? ++applyRequestCount : undefined
  if (askRequestId !== undefined) debugLog('Ask', `request_received id=${askRequestId}`)
  if (applyRequestId !== undefined) debugLog('Apply', `request_received id=${applyRequestId}`)
  if (req.method === 'GET' && path === '/readiness') {
    const available = probeDatabase ? await probeDatabase() : !runtime.production
    sendJson(res, available ? 200 : 503, { ok: available, version,
      database: available ? 'available' : 'unavailable', generation: 'configured',
      memory: memoryConfig ? 'configured' : 'unavailable' }, origin)
    return
  }
  if (req.method === 'GET' && path === '/health') {
    const requestedTask = requestUrl.searchParams.get('task')
    const task: GenerationTask = requestedTask && GENERATION_TASKS.includes(requestedTask as GenerationTask)
      ? requestedTask as GenerationTask : 'quick_summary'
    let selected = `${config.provider}:${config.model}`
    try { selected = gateway.identity(task, preferences) } catch { /* Show configured default. */ }
    const divider = selected.indexOf(':')
    sendJson(res, 200, { ...healthSummary(version, Boolean(memoryConfig), Boolean(trackingCloud), runtime.schedulerEnabled),
      provider: selected.slice(0, divider), model: selected.slice(divider + 1),
      generationProviders: await gateway.healthStatuses(), models: gateway.models,
      defaultRouting: preferences.default.provider,
      memory: memoryConfig ? 'configured' : 'unavailable' }, req.headers.origin)
    return
  }
  // A public extension Origin is not authentication. Before Supabase Auth is configured,
  // expose health only and never let an unauthenticated request reach a paid provider.
  if (runtime.production && !verifyUser && req.method !== 'OPTIONS' && path.startsWith('/api/')) {
    sendError(res, 503, 'backend_unavailable', 'Cloud authentication is not configured.', origin)
    return
  }
  let cloudUser: string | undefined
  if (verifyUser && req.method !== 'OPTIONS' && path.startsWith('/api/')) {
    try { cloudUser = await verifyUser(req.headers.authorization) }
    catch (error) {
      const failure = error instanceof CloudAccessError ? error : new CloudAccessError(503, 'backend_unavailable', '')
      sendError(res, failure.status, failure.code, failure.message, origin)
      return
    }
  }
  if (req.method === 'GET' && path === '/api/analyze-video/progress') {
    const id = requestUrl.searchParams.get('id') ?? ''
    const progress = /^[0-9a-f-]{36}$/i.test(id) ? readVideoProgress(`${cloudUser ?? 'local'}:${id}`) : undefined
    sendJson(res, progress ? 200 : 404, progress ? { ok: true, progress } :
      { ok: false, error: { code: 'backend_unavailable', message: 'Analysis progress is unavailable.' } }, origin)
    return
  }
  const memoryPath = memoryPaths.some((memoryRoute) => path === memoryRoute)
  if (req.method === 'OPTIONS' && (path === '/api/analyze-video' || path === '/api/analyze-article' || path === '/api/analyze-x' || path === '/api/analyze-product' || path === '/api/compare-product' || path === '/api/recommend-products' || path === '/api/ask' || path === '/api/apply' || memoryPath || trackingPath)) {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, authorization, x-atreus-ai-preference',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    })
    res.end()
    return
  }
  if (req.method !== 'POST' || (path !== '/api/analyze-video' && path !== '/api/analyze-article' && path !== '/api/analyze-x' && path !== '/api/analyze-product' && path !== '/api/compare-product' && path !== '/api/recommend-products' && path !== '/api/ask' && path !== '/api/apply' && !memoryPath && !trackingPath)) {
    sendError(res, 404, 'backend_unavailable', 'Endpoint not found.', origin)
    return
  }
  const controller = new AbortController()
  const expensive = !trackingPath || ['/api/tracking/check', '/api/tracking/due', '/api/tracking/create'].includes(path)
  const release = cloudUser && expensive ? limiter.acquire(cloudUser) : () => {}
  if (!release) {
    res.setHeader('Retry-After', '60')
    sendError(res, 429, 'rate_limited', 'Request limit reached.', origin)
    return
  }
  res.once('close', release)
  res.once('finish', release)
  const deadline = setTimeout(() => controller.abort(), 880_000)
  deadline.unref()
  res.once('close', () => clearTimeout(deadline))
  res.once('finish', () => clearTimeout(deadline))
  let activeProgressId: string | undefined
  res.on('close', () => { if (!res.writableEnded) controller.abort() })
  try {
    const raw = await readJson(req)
    if (trackingPath) {
      const result = await handleTrackingRequest(path, raw, req.headers.authorization, trackingCloud,
        shoppingProvider, controller.signal)
      sendJson(res, result.status, result.payload, origin)
    } else if (memoryPath) {
      const result = path === '/api/memory/ask'
        ? await gateway.run('memory_ask', preferences, (selected) => handleMemoryRequest(path, raw,
          req.headers.authorization, memoryConfig, embedder, selected, controller.signal))
        : await handleMemoryRequest(path, raw, req.headers.authorization, memoryConfig, embedder,
          undefined, controller.signal)
      const routed = 'value' in result ? result.value : result
      sendJson(res, routed.status, routed.payload, origin)
    } else if (path === '/api/apply') {
      const input = validateApplyRequest(raw)
      if (!input) {
        debugLog('Apply', `final_error id=${applyRequestId} category=invalid_request`)
        sendError(res, 400, 'malformed_response', 'Apply request is invalid.', origin)
        return
      }
      const result = await gateway.run('apply_to_context', preferences,
        (selected) => applyToProject(input, selected, controller.signal, applyRequestId))
      const response = { ok: true, result: result.value, generation: { provider: result.provider, model: result.model } }
      debugLog('Apply', `completed id=${applyRequestId} status=200`)
      sendJson(res, 200, response, origin)
    } else if (path === '/api/ask') {
      const input = validateAskRequest(raw)
      if (!input) {
        debugLog('Ask', `final_error id=${askRequestId} category=invalid_request`)
        sendError(res, 400, 'malformed_response', 'Ask request is invalid.', origin)
        return
      }
      const answer = await gateway.run('current_source_ask', preferences,
        (selected) => answerQuestion(input, selected, controller.signal, askRequestId))
      const response: AskResponse = { ok: true, answer: answer.value }
      debugLog('Ask', `completed id=${askRequestId} status=200`)
      sendJson(res, 200, response, origin)
    } else if (path === '/api/analyze-article') {
      const document = validateArticleDocument(raw)
      if (!document) {
        sendError(res, 400, 'malformed_response', 'Article analysis request is invalid.', origin)
        return
      }
      const analysis = await gateway.run('article_analysis', preferences,
        (selected) => analyzeArticle(document, selected, controller.signal))
      const response = { ok: true, analysis: analysis.value,
        generation: { provider: analysis.provider, model: analysis.model } }
      sendJson(res, 200, response, origin)
    } else if (path === '/api/analyze-x') {
      const document = validateXDocument(raw)
      if (!document) { sendError(res, 400, 'malformed_response', 'X analysis request is invalid.', origin); return }
      const analysis = await gateway.run('x_analysis', preferences,
        (selected) => analyzeX(document, selected, controller.signal))
      const response = { ok: true, analysis: analysis.value,
        generation: { provider: analysis.provider, model: analysis.model } }
      sendJson(res, 200, response, origin)
    } else if (path === '/api/recommend-products') {
      const input = parseRecommendationRequest(raw)
      if (!input) { sendError(res, 400, 'provider_request_invalid', 'Recommendation request is invalid.', origin); return }
      if (!shoppingProvider) {
        sendError(res, 503, 'provider_unavailable', 'Product search is not configured. Add SERPAPI_API_KEY to the server .env and restart it.', origin)
        return
      }
      const result = await recommendProducts(input, shoppingProvider, controller.signal)
      sendJson(res, 200, { ok: true, result }, origin)
    } else if (path === '/api/compare-product') {
      const document = validateProductDocument(raw)
      if (!document) { sendError(res, 400, 'malformed_response', 'Product comparison request is invalid.', origin); return }
      if (!shoppingProvider) {
        sendError(res, 503, 'provider_unavailable', 'Product search is not configured. Add SERPAPI_API_KEY to the server .env and restart it.', origin)
        return
      }
      const comparison = await compareProduct(document, shoppingProvider, controller.signal)
      const response: CompareProductResponse = { ok: true, comparison }
      sendJson(res, 200, response, origin)
    } else if (path === '/api/analyze-product') {
      const document = validateProductDocument(raw)
      if (!document) { sendError(res, 400, 'malformed_response', 'Product analysis request is invalid.', origin); return }
      const analysis = await gateway.run('product_analysis', preferences,
        (selected) => analyzeProduct(document, selected, controller.signal))
      const response = { ok: true, analysis: analysis.value,
        generation: { provider: analysis.provider, model: analysis.model } }
      sendJson(res, 200, response, origin)
    } else {
      const input = validateAnalyzeVideoRequest(raw)
      if (!input) {
        sendError(res, 400, 'malformed_response', 'Video analysis request is invalid.', origin)
        return
      }
      activeProgressId = input.requestId ? `${cloudUser ?? 'local'}:${input.requestId}` : undefined
      const analysis = await gateway.run('video_analysis', preferences,
        (selected) => analyzeVideo(input, selected, controller.signal,
          input.requestId ? (progress) => recordVideoProgress(`${cloudUser ?? 'local'}:${input.requestId}`, progress) : undefined))
      if (input.requestId) clearVideoProgress(`${cloudUser ?? 'local'}:${input.requestId}`)
      const response: AnalyzeVideoResponse = { ok: true, analysis: analysis.value,
        generation: { provider: analysis.provider, model: analysis.model } }
      sendJson(res, 200, response, origin)
    }
  } catch (error) {
    if (activeProgressId) clearVideoProgress(activeProgressId)
    if (askRequestId !== undefined) debugLog('Ask', `final_error id=${askRequestId} category=${error instanceof ProviderError ? error.code : 'local_server_failure'}`)
    if (applyRequestId !== undefined) debugLog('Apply', `final_error id=${applyRequestId} category=${error instanceof ProviderError ? error.code : 'local_server_failure'}`)
    if (res.writableEnded || res.destroyed) return
    if (error instanceof TrackingAuthError && trackingPath) {
      sendJson(res, 401, { ok: false, error: { code: 'invalid_api_key', message: error.message } }, origin)
    } else if (error instanceof TrackingRequestError && trackingPath) {
      sendJson(res, error.status, { ok: false, error: { code: 'provider_request_invalid', message: error.message } }, origin)
    } else if (error instanceof MemoryAuthError && memoryPath) {
      sendJson(res, 401, { ok: false, error: { code: 'invalid_api_key', message: error.message } }, origin)
    } else if (error instanceof RecommendationRequestError && path === '/api/recommend-products') {
      sendError(res, 400, 'provider_request_invalid', error.message, origin)
    } else if (path === '/api/recommend-products' && error instanceof Error && error.message.includes('malformed recommendations')) {
      sendError(res, 502, 'malformed_response', 'Product search returned malformed recommendations.', origin)
    } else if (error instanceof ProviderError) {
      const status = error.code === 'request_timeout' ? 504
        : error.code === 'rate_limited' ? 429
          : error.code === 'context_limit' ? 413
          : error.code === 'provider_unavailable' || error.code === 'network_error' || error.code === 'invalid_api_key' || error.code === 'model_unavailable' ? 503 : 502
      if (memoryPath) sendJson(res, status, { ok: false, error: { code: error.code, message: error.message } }, origin)
      else sendError(res, status, error.code, error.message, origin)
    } else if (error instanceof Error && error.message === 'body_too_large') {
      sendError(res, 413, 'malformed_response', 'Request is too large.', origin)
    } else if (error instanceof Error && (error.message === 'invalid_content_type' || error instanceof SyntaxError)) {
      sendError(res, 400, 'malformed_response', 'Request must contain valid JSON.', origin)
    } else if (path === '/api/recommend-products') {
      sendError(res, 502, 'server_error', 'Alternative search could not be completed.', origin)
    } else {
      sendError(res, path === '/api/ask' || path === '/api/apply' || memoryPath || trackingPath ? 500 : 502,
        path === '/api/ask' || path === '/api/apply' || memoryPath || trackingPath ? 'server_error' : 'analysis_failed',
        path === '/api/ask' ? 'Aristotle server could not process this question.' :
          path === '/api/apply' ? 'Aristotle server could not apply this source to the project.' :
            memoryPath ? 'Memory request could not be completed.' :
              trackingPath ? 'Price tracking request could not be completed.' : 'Video analysis failed.', origin)
    }
  }
}

const server = createServer((req, res) => {
  const requestId = newRequestId(), started = Date.now()
  res.setHeader('X-Request-ID', requestId)
  void requestContext.run({ requestId }, () => {
    if (runtime.production) {
      const context = requestContext.getStore()!
      res.once('finish', () => productionLog({ event: 'request_completed', requestId,
        route: context.route ?? 'unknown', status: res.statusCode,
        latencyMs: Date.now() - started, errorCategory: errorCategories.get(res) }))
      res.once('close', () => {
        if (!res.writableEnded) productionLog({ event: 'request_cancelled', requestId,
          route: context.route ?? 'unknown', status: 499, latencyMs: Date.now() - started, errorCategory: 'request_timeout' })
      })
    }
    return handleRequest(req, res)
  }).catch(() => {
    if (!res.headersSent) sendError(res, 500, 'server_error', 'Aristotle could not complete the request.', req.headers.origin)
    else res.destroy()
  })
})
server.requestTimeout = 900_000
server.headersTimeout = 30_000
server.timeout = 960_000
let stopScheduler: (() => void) | undefined
server.listen(port, runtime.host, () => {
  console.log(`Aristotle AI server listening (${runtime.production ? 'production' : 'development'}, port ${port}, provider ${config.provider}, model ${config.model})`)
  stopScheduler = runtime.schedulerEnabled ? startTrackingScheduler(guestRepository, trackingService, shoppingProvider,
    { production: runtime.production, intervalMs: runtime.schedulerIntervalMs }) : undefined
})

const shutdown = () => {
  stopScheduler?.()
  server.close()
  const timeout = setTimeout(() => { server.closeAllConnections(); process.exit(0) }, 20_000)
  timeout.unref()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
server.on('error', () => { console.error('Aristotle could not bind the configured port.'); process.exit(1) })
