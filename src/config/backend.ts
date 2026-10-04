import { resolveBackendConfig } from './backendConfig'
export { LOCAL_BACKEND_URL, backendForTask, resolveBackendConfig } from './backendConfig'
export const backendConfig = resolveBackendConfig(import.meta.env ?? {})
