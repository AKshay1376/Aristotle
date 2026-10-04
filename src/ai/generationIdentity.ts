const generatedBy = new WeakMap<object, string>()

export function rememberGenerationIdentity<T extends object>(value: T, generation: unknown): T {
  if (generation && typeof generation === 'object' && !Array.isArray(generation)) {
    const identity = generation as { provider?: unknown; model?: unknown }
    if (typeof identity.provider === 'string' && typeof identity.model === 'string' &&
      identity.provider.length <= 50 && identity.model.length <= 150)
      generatedBy.set(value, `${identity.provider}:${identity.model}`)
  }
  return value
}

export function generationIdentityFor(value: object, fallback: string): string {
  return generatedBy.get(value) ?? fallback
}
