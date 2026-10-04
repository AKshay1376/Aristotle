import type { CommandSubmenu } from './registry'

export function moveActiveIndex(index: number, count: number, direction: -1 | 1): number {
  return count > 0 ? (index + direction + count) % count : 0
}

export function escapeDestination(submenu?: CommandSubmenu): 'back' | 'close' {
  return submenu ? 'back' : 'close'
}

export function shouldOfferAsk(query: string, matches: number, submenu?: CommandSubmenu): boolean {
  return !submenu && Boolean(query.trim()) && matches === 0
}
