import type { GenerationProviderId } from '../../src/ai/providerPreferences'

// Credentials never cross into the extension preference model. Cloud BYOK requires an
// authenticated backend and encrypted vault before a connection can be activated.
export type ProviderConnection =
  | { mode: 'local_environment'; provider: GenerationProviderId; model: string }
  | { mode: 'local_endpoint'; provider: 'ollama' | 'openai_compatible'; model: string; baseUrl: string }
  | { mode: 'managed'; provider: GenerationProviderId; model: string; backendConnectionId: string }
  | { mode: 'byok_vault'; provider: GenerationProviderId; model: string; vaultReference: string }
  | { mode: 'official_oauth'; provider: GenerationProviderId; model: string; backendConnectionId: string }

export interface EncryptedCredentialVault {
  // Production-only server contract; no extension implementation or plaintext storage.
  resolve(vaultReference: string, authenticatedUserId: string): Promise<string>
}
