import { AsyncLocalStorage } from 'node:async_hooks'
import { fetchWithoutRedirects } from '../src/security/fetch'

const operationSignal = new AsyncLocalStorage<AbortSignal>()

/** Bound transient DB/Auth failures without ever following credential-bearing redirects. */
export const databaseFetch: typeof fetch = (input, init) => {
  const signals = [AbortSignal.timeout(10_000), operationSignal.getStore(), init?.signal,
    input instanceof Request ? input.signal : undefined].filter((signal): signal is AbortSignal => Boolean(signal))
  return fetchWithoutRedirects(input, { ...init, signal: AbortSignal.any(signals) })
}

export const withDatabaseSignal = <T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> =>
  operationSignal.run(signal, operation)
