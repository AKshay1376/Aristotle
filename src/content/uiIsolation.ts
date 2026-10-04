// Retain exclusion of obsolete page UI until existing source tabs are refreshed.
export const ARISTOTLE_EXCLUDED = '#aristotle-root, #aristotle-floating-root'
export function isAristotleNode(node: Node | null): boolean {
  if (!node) return false
  const element = node.nodeType === 1 ? node as Element : node.parentElement
  if (element?.closest?.(ARISTOTLE_EXCLUDED)) return true
  const root = node.getRootNode?.()
  return Boolean(root && 'host' in root && isAristotleNode((root as ShadowRoot).host))
}
export function isAristotleMutation(record: MutationRecord): boolean {
  if (isAristotleNode(record.target)) return true
  if (record.type === 'childList') {
    const changed = [...record.addedNodes, ...record.removedNodes]
    return changed.length > 0 && changed.every(isAristotleNode)
  }
  return false
}
