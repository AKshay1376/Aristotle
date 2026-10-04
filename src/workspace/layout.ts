export type WorkspaceMode = 'compact' | 'expanded' | 'maximized'
export type NonMaximizedMode = 'compact' | 'expanded'
export type WorkspaceDisplayMode = 'hidden' | 'minimized' | WorkspaceMode
// x/y remain the one persisted launcher/window anchor. Maximized values are
// accepted only to migrate preferences saved by earlier extension builds.
export interface WorkspaceLayout {
  x: number; y: number; width: number; height: number
  displayMode: WorkspaceDisplayMode
  restoreMode: NonMaximizedMode
  resumeMode: WorkspaceMode
}
export interface PriorWorkspaceLayout {
  x: number; y: number; width: number; height: number
  displayMode: 'hidden' | 'minimized' | NonMaximizedMode
}
export interface LegacyWorkspaceLayout {
  x: number; y: number; width: number; height: number
  launcherX: number; launcherY: number
  mode: NonMaximizedMode; minimized: boolean; hidden: boolean
}
export interface Viewport { width: number; height: number; left?: number; top?: number }
export const LAUNCHER_SIZE = 44
export const UI_PREFERENCE_KEY = 'aristotle_ui_workspace_v1'
const fields = ['x', 'y', 'width', 'height', 'displayMode', 'restoreMode', 'resumeMode']
const priorFields = ['x', 'y', 'width', 'height', 'displayMode']
const legacyFields = ['x', 'y', 'width', 'height', 'launcherX', 'launcherY', 'mode', 'minimized', 'hidden']
const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const exact = (item: Record<string, unknown>, keys: string[]) =>
  Object.keys(item).length === keys.length && keys.every(key => key in item)
const finite = (item: Record<string, unknown>, keys: string[]) =>
  keys.every(key => typeof item[key] === 'number' && Number.isFinite(item[key]) &&
    Math.abs(item[key] as number) <= 100_000)
const validGeometry = (item: Record<string, unknown>) =>
  finite(item, ['x', 'y', 'width', 'height']) && (item.width as number) > 0 && (item.height as number) > 0
const isNonMaximized = (value: unknown): value is NonMaximizedMode => value === 'compact' || value === 'expanded'
const isWindowMode = (value: unknown): value is WorkspaceMode => isNonMaximized(value) || value === 'maximized'
const isDisplayMode = (value: unknown): value is WorkspaceDisplayMode =>
  value === 'hidden' || value === 'minimized' || isWindowMode(value)
export function isWorkspaceLayout(value: unknown): value is WorkspaceLayout {
  const item = record(value)
  return Boolean(item && exact(item, fields) && validGeometry(item) &&
    isDisplayMode(item.displayMode) && isNonMaximized(item.restoreMode) && isWindowMode(item.resumeMode))
}
export function isActiveWorkspaceLayout(value: unknown): value is WorkspaceLayout {
  return isWorkspaceLayout(value) && value.displayMode !== 'maximized' && value.resumeMode !== 'maximized'
}
export function isPriorWorkspaceLayout(value: unknown): value is PriorWorkspaceLayout {
  const item = record(value)
  return Boolean(item && exact(item, priorFields) && validGeometry(item) &&
    (item.displayMode === 'hidden' || item.displayMode === 'minimized' || isNonMaximized(item.displayMode)))
}
export function isLegacyWorkspaceLayout(value: unknown): value is LegacyWorkspaceLayout {
  const item = record(value)
  return Boolean(item && exact(item, legacyFields) && validGeometry(item) &&
    finite(item, ['launcherX', 'launcherY']) && isNonMaximized(item.mode) &&
    typeof item.hidden === 'boolean' && typeof item.minimized === 'boolean')
}
const bound = (n: number, min: number, max: number) => Math.max(min, Math.min(n, Math.max(min, max)))
export const isNarrowViewport = (viewport: Viewport) => viewport.width < 600
const safeMargin = (viewport: Viewport, requested = 16) =>
  Math.min(requested, Math.max(0, Math.floor(Math.min(viewport.width, viewport.height) / 4)))
export function targetSize(mode: NonMaximizedMode, viewport: Viewport) {
  if (mode === 'compact') return {
    width: Math.max(1, Math.min(420, viewport.width - (isNarrowViewport(viewport) ? 16 : 32))),
    height: Math.max(1, Math.min(640, viewport.height - (isNarrowViewport(viewport) ? 16 : 48))),
  }
  return {
    width: Math.max(1, Math.min(520, viewport.width - (isNarrowViewport(viewport) ? 16 : 32))),
    height: Math.max(1, Math.min(760, viewport.height - (isNarrowViewport(viewport) ? 16 : 32))),
  }
}
const limits = (mode: NonMaximizedMode, viewport: Viewport) => {
  const margin = safeMargin(viewport, isNarrowViewport(viewport) ? 8 : 16)
  const maxWidth = Math.max(1, Math.min(mode === 'compact' ? 440 : 560,
    viewport.width - (isNarrowViewport(viewport) ? 16 : 32)))
  const maxHeight = Math.max(1, Math.min(mode === 'compact' ? 680 : 760,
    viewport.height - (isNarrowViewport(viewport) ? 16 : mode === 'compact' ? 48 : 32)))
  return { minWidth: Math.min(mode === 'compact' ? 400 : 480, maxWidth),
    minHeight: Math.min(600, maxHeight),
    maxWidth: Math.min(maxWidth, Math.max(1, viewport.width - margin * 2)),
    maxHeight: Math.min(maxHeight, Math.max(1, viewport.height - margin * 2)) }
}
export function clampLayout(layout: WorkspaceLayout, viewport: Viewport): WorkspaceLayout {
  const size = limits(layout.restoreMode, viewport)
  const left = viewport.left ?? 0, top = viewport.top ?? 0
  return { ...layout,
    width: bound(layout.width, size.minWidth, size.maxWidth),
    height: bound(layout.height, size.minHeight, size.maxHeight),
    x: bound(layout.x, left + 8, left + viewport.width - LAUNCHER_SIZE - 8),
    y: bound(layout.y, top + 8, top + viewport.height - LAUNCHER_SIZE - 8) }
}
export function defaultLayout(viewport: Viewport): WorkspaceLayout {
  const size = targetSize('compact', viewport)
  return clampLayout({ x: (viewport.left ?? 0) + viewport.width - LAUNCHER_SIZE - 24,
    y: (viewport.top ?? 0) + 96, ...size, displayMode: 'minimized',
    restoreMode: 'compact', resumeMode: 'compact' }, viewport)
}
export function clampWorkspacePosition(x: number, y: number, width: number, height: number, viewport: Viewport, margin = 16) {
  const inset = safeMargin(viewport, margin)
  const left = viewport.left ?? 0, top = viewport.top ?? 0
  return { x: bound(x, left + inset, left + viewport.width - width - inset),
    y: bound(y, top + inset, top + viewport.height - height - inset) }
}
export function windowSize(layout: WorkspaceLayout, _viewport: Viewport) {
  return { width: layout.width, height: layout.height }
}
// Compact and expanded follow the same anchor.
export function windowPosition(layout: WorkspaceLayout, viewport: Viewport) {
  const { width, height } = windowSize(layout, viewport)
  const left = viewport.left ?? 0, top = viewport.top ?? 0
  if (isNarrowViewport(viewport)) return {
    x: left + (viewport.width - width) / 2, y: top + (viewport.height - height) / 2 }
  const rightSide = layout.x + LAUNCHER_SIZE / 2 >= left + viewport.width / 2
  const bottomSide = layout.y + LAUNCHER_SIZE / 2 >= top + viewport.height / 2
  return clampWorkspacePosition(
    rightSide ? layout.x + LAUNCHER_SIZE - width : layout.x,
    bottomSide ? layout.y + LAUNCHER_SIZE - height : layout.y,
    width, height, viewport)
}
export function anchorFromWindow(x: number, y: number, width: number, height: number, viewport: Viewport) {
  const left = viewport.left ?? 0, top = viewport.top ?? 0
  return {
    x: x + width / 2 >= left + viewport.width / 2 ? x + width - LAUNCHER_SIZE : x,
    y: y + height / 2 >= top + viewport.height / 2 ? y + height - LAUNCHER_SIZE : y,
  }
}
export function snapWorkspaceEdge(layout: WorkspaceLayout, viewport: Viewport): WorkspaceLayout {
  if (isNarrowViewport(viewport)) return layout
  const position = windowPosition(layout, viewport)
  const left = (viewport.left ?? 0) + 16
  const right = (viewport.left ?? 0) + viewport.width - layout.width - 16
  const x = Math.abs(position.x - left) <= 24 ? left :
    Math.abs(position.x - right) <= 24 ? right : position.x
  return x === position.x ? layout : clampLayout({ ...layout,
    ...anchorFromWindow(x, position.y, layout.width, layout.height, viewport) }, viewport)
}
export function restoreLayout(value: unknown, viewport: Viewport): WorkspaceLayout {
  if (isWorkspaceLayout(value)) {
    if (value.displayMode === 'maximized' || value.resumeMode === 'maximized') {
      const mode: NonMaximizedMode = 'expanded'
      return clampLayout({ ...value, ...targetSize(mode, viewport),
        displayMode: value.displayMode === 'maximized' ? mode : value.displayMode,
        restoreMode: mode, resumeMode: mode }, viewport)
    }
    return clampLayout(value, viewport)
  }
  if (isPriorWorkspaceLayout(value)) {
    const mode = isNonMaximized(value.displayMode) ? value.displayMode : 'compact'
    const size = targetSize(mode, viewport)
    return clampLayout({ x: value.x, y: value.y, ...size, displayMode: value.displayMode,
      restoreMode: mode, resumeMode: mode }, viewport)
  }
  if (isLegacyWorkspaceLayout(value)) {
    const displayMode: WorkspaceDisplayMode = value.hidden ? 'hidden' : value.minimized ? 'minimized' : value.mode
    const anchor = value.hidden || value.minimized
      ? { x: value.launcherX, y: value.launcherY }
      : anchorFromWindow(value.x, value.y, value.width, value.height, viewport)
    const size = targetSize(value.mode, viewport)
    return clampLayout({ ...anchor, ...size, displayMode, restoreMode: value.mode, resumeMode: value.mode }, viewport)
  }
  return defaultLayout(viewport)
}
export function switchLayoutMode(layout: WorkspaceLayout, viewport: Viewport): WorkspaceLayout {
  const mode: NonMaximizedMode = layout.displayMode === 'expanded' ? 'compact' : 'expanded'
  return clampLayout({ ...layout, ...targetSize(mode, viewport),
    displayMode: mode, restoreMode: mode, resumeMode: mode }, viewport)
}
