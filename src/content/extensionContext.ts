type RuntimeMessenger = {
  readonly id?: string
  sendMessage(message: unknown): Promise<unknown>
}

export function isExtensionContextInvalidated(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'message' in error &&
    typeof error.message === 'string' && error.message.includes('Extension context invalidated'))
}

export function createExtensionContextGuard(runtime: RuntimeMessenger, cleanup: () => void) {
  let invalid = false
  const invalidate = () => {
    if (invalid) return
    invalid = true
    cleanup()
  }
  const handleError = (error: unknown): boolean => {
    if (!isExtensionContextInvalidated(error)) return false
    invalidate()
    return true
  }
  const isValid = () => {
    if (invalid) return false
    try {
      if (runtime.id) return true
      invalidate()
      return false
    } catch (error) {
      if (handleError(error)) return false
      throw error
    }
  }
  const request = async <T,>(message: unknown): Promise<T | undefined> => {
    if (!isValid()) return
    try {
      return await runtime.sendMessage(message) as T
    } catch (error) {
      if (handleError(error)) return
      throw error
    }
  }
  const run = <T,>(operation: () => T): T | undefined => {
    if (!isValid()) return
    try { return operation() } catch (error) {
      if (handleError(error)) return
      throw error
    }
  }
  const sendMessage = async (message: unknown): Promise<boolean> => {
    if (!isValid()) return false
    await request(message)
    return isValid()
  }
  return { isValid, request, sendMessage, run, handleError }
}
