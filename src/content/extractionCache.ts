// Reuse only the immediately previous extraction. Any observed DOM or form change
// invalidates it, so dynamic pages still receive a fresh read.
export function createExtractionCache<T>(extract: () => T) {
  let revision = 0
  let cached: { revision: number; url: string; title: string; value: T } | undefined
  return {
    invalidate() { revision++ },
    read(url: string, title: string): T {
      if (cached?.revision === revision && cached.url === url && cached.title === title) return cached.value
      const value = extract()
      cached = { revision, url, title, value }
      return value
    },
  }
}
