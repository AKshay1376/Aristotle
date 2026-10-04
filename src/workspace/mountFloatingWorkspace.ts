import tokens from './tokens.css?inline'
import shellCss from './shell.css?inline'
import { anchorFromWindow, clampLayout, defaultLayout, isNarrowViewport, restoreLayout, snapWorkspaceEdge,
  switchLayoutMode, targetSize, windowPosition, windowSize,
  type WorkspaceLayout, type Viewport } from './layout'
import { FLOATING_ROOT_ID, validTicket, type HostBootstrap } from './protocol'
import type { createExtensionContextGuard } from '../content/extensionContext'
import { mountSelectionToolbar } from '../selection/toolbar'
import type { SelectionCommand } from '../selection/types'
import { mountAppearanceStyles } from '../appearance/styles'
import { restoreAppearance, type AppearancePreference } from '../appearance/themes'

type Guard = ReturnType<typeof createExtensionContextGuard>
export interface FloatingWorkspace {
  toggle(): void; hide(): void; minimize(): void; expand(): void; openPalette(): void; destroy(): void
  state(): WorkspaceLayout
  acceptsTicket(ticket: unknown): boolean
  frameReady(ticket: unknown): boolean
  sourceChanged(): void
  updateAppearance(preference: AppearancePreference): void
}
// This host holds ONLY public presentation state. The shared private App lives in a
// cross-origin extension iframe, never in the webpage's inspectable Shadow DOM.
export function mountFloatingWorkspace(guard: Guard): FloatingWorkspace | undefined {
  if (!guard.isValid() || window.top !== window || document.getElementById(FLOATING_ROOT_ID)) return
  const viewport = (): Viewport => ({
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
    left: window.visualViewport?.offsetLeft ?? 0, top: window.visualViewport?.offsetTop ?? 0,
  })
  let layout = defaultLayout(viewport())
  let destroyed = false, visibilityTouched = false, anchorTouched = false, sizeTouched = false
  let ticket: string | undefined, frame: HTMLIFrameElement | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined, loadTimer: ReturnType<typeof setTimeout> | undefined
  let renderFrame = 0, ready = false
  let pendingSelection: SelectionCommand | undefined, selectionSent = false
  let pendingPalette = false
  let selectionSequence = 0
  let previousFocus: HTMLElement | null = null
  const disposers: (() => void)[] = []
  const host = document.createElement('div'); host.id = FLOATING_ROOT_ID
  host.dataset.owner = 'aristotle-floating-workspace'
  // Inline !important protects the host geometry against common page resets.
  for (const [key, value] of Object.entries({ all: 'initial', position: 'fixed', inset: '0',
    width: 'auto', height: 'auto', overflow: 'clip', 'z-index': 'var(--aristotle-floating-layer)', 'pointer-events': 'none', contain: 'layout style size',
    'font-family': 'Inter, ui-sans-serif, system-ui, "Segoe UI", sans-serif', 'font-size': '12px', 'line-height': '1.4',
    color: 'var(--at-text)' }))
    host.style.setProperty(key, value, 'important')
  const shadow = host.attachShadow({ mode: 'open' })
  const sheet = new CSSStyleSheet(); sheet.replaceSync(tokens + shellCss); shadow.adoptedStyleSheets = [sheet]
  const appearance = mountAppearanceStyles(shadow)
  let appearanceReceived = false
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
    const element = document.createElement(tag); element.className = className; element.textContent = text; return element
  }
  const launcher = make('button', 'launcher', '✦'); launcher.type = 'button'
  launcher.setAttribute('aria-label', 'Open Aristotle. Drag or use arrow keys to move.')
  const shell = make('section', 'window'); shell.setAttribute('aria-label', 'Aristotle workspace')
  const header = make('header', 'header')
  const drag = make('div', 'drag'); drag.tabIndex = 0; drag.setAttribute('role', 'button')
  drag.setAttribute('aria-label', 'Move Aristotle. Use arrow keys.')
  drag.append(make('span', '', '✦ Aristotle'))
  const status = make('div', 'status', 'Opening Aristotle…'); status.setAttribute('role', 'status')
  const resize = make('button', 'resize', '◢'); resize.type = 'button'
  resize.setAttribute('aria-label', 'Resize Aristotle. Use arrow keys.')
  const listen = (target: EventTarget, type: string, handler: EventListener, options?: boolean) => {
    target.addEventListener(type, handler, options)
    disposers.push(() => target.removeEventListener(type, handler, options))
  }
  const safe = <T,>(message: unknown): Promise<T | undefined> => guard.request<T>(message).catch((error: unknown) => {
    console.error('[Aristotle workspace] Runtime request failed.')
    if (import.meta.env?.DEV) console.debug(error)
    return undefined
  })
  const persist = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      if (!destroyed && ticket && guard.isValid())
        void safe({ type: 'ARISTOTLE_WORKSPACE_SAVE', ticket, layout: { ...layout } })
    }, 150)
  }
  const returnFocus = () => {
    if (document.activeElement === host && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    else if (document.activeElement === host) (shadow.activeElement as HTMLElement | null)?.blur()
  }
  const unavailable = (message: string) => {
    status.textContent = message
    const fallback = make('button', '', 'Open native fallback (debug)'); fallback.type = 'button'
    listen(fallback, 'click', (() => {
      void safe({ type: 'ARISTOTLE_WORKSPACE_PANEL' })
    }) as EventListener)
    status.append(fallback); status.hidden = false
  }
  const ensureFrame = () => {
    if (frame || !ticket || layout.displayMode === 'minimized' || layout.displayMode === 'hidden' || destroyed) return
    const url = guard.run(() => chrome.runtime.getURL(`floating.html?ticket=${ticket}`))
    if (!url || destroyed) return
    frame = make('iframe', 'frame'); frame.title = 'Aristotle'
    frame.referrerPolicy = 'no-referrer'
    frame.src = url
    shell.insertBefore(frame, status)
    loadTimer = setTimeout(() => {
      if (!destroyed && guard.isValid() && !ready) unavailable('Aristotle could not load on this page.')
    }, 12_000)
  }
  const render = () => {
    if (destroyed) return
    launcher.hidden = layout.displayMode !== 'minimized'
    shell.hidden = layout.displayMode === 'hidden' || layout.displayMode === 'minimized'
    resize.hidden = layout.displayMode !== 'expanded' || isNarrowViewport(viewport())
    expand.setAttribute('aria-label', layout.displayMode === 'expanded' ? 'Compact Aristotle' : 'Expand Aristotle')
    expand.textContent = layout.displayMode === 'expanded' ? '▣' : '□'
    drag.setAttribute('aria-disabled', String(isNarrowViewport(viewport())))
    const size = windowSize(layout, viewport())
    shell.style.width = `${size.width}px`; shell.style.height = `${size.height}px`
    const position = windowPosition(layout, viewport())
    shell.style.transform = `translate(${position.x}px, ${position.y}px)`
    launcher.style.transform = `translate(${layout.x}px, ${layout.y}px)`
    host.dataset.mode = layout.displayMode
    ensureFrame()
  }
  const scheduleRender = () => {
    if (!renderFrame) renderFrame = requestAnimationFrame(() => { renderFrame = 0; if (guard.isValid()) render() })
  }
  const minimize = () => {
    if (!guard.isValid() || destroyed) return
    visibilityTouched = true
    layout = { ...layout, resumeMode: layout.displayMode === 'hidden' || layout.displayMode === 'minimized'
      ? layout.resumeMode : layout.displayMode, displayMode: 'minimized' }
    returnFocus(); render(); persist()
  }
  const hide = () => {
    if (!guard.isValid() || destroyed) return
    visibilityTouched = true
    layout = { ...layout, resumeMode: layout.displayMode === 'hidden' || layout.displayMode === 'minimized'
      ? layout.resumeMode : layout.displayMode, displayMode: 'hidden' }
    returnFocus(); render(); persist()
  }
  const toggle = () => {
    if (!guard.isValid() || destroyed) return
    if (layout.displayMode !== 'hidden' && layout.displayMode !== 'minimized') { minimize(); return }
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    visibilityTouched = true
    if (layout.displayMode === 'hidden') {
      sizeTouched = true
      layout = clampLayout({ ...layout, ...targetSize('compact', viewport()),
        displayMode: 'compact', restoreMode: 'compact', resumeMode: 'compact' }, viewport())
    } else layout = clampLayout({ ...layout, displayMode: layout.resumeMode }, viewport())
    render(); persist() // Never focuses the page/frame merely for opening.
  }
  const deliverPalette = () => {
    if (!ready || !ticket || !pendingPalette || destroyed) return
    pendingPalette = false
    void safe({ type: 'ARISTOTLE_WORKSPACE_PALETTE_REQUEST', ticket })
  }
  const openPalette = () => {
    if (!guard.isValid() || destroyed) return
    // The shortcut may arrive before saved visibility has loaded. Keep the
    // explicit open intent when bootstrap later restores a hidden preference.
    visibilityTouched = true
    if (layout.displayMode === 'hidden' || layout.displayMode === 'minimized') toggle()
    pendingPalette = true
    deliverPalette()
  }
  const deliverSelection = () => {
    if (!ready || !ticket || !pendingSelection || destroyed) return
    const command = pendingSelection; pendingSelection = undefined; selectionSent = true
    void safe<{ ok: boolean }>({ type: 'ARISTOTLE_WORKSPACE_SELECTION', ticket, command, sequence: ++selectionSequence }).then(result => {
      if (result && !result.ok) unavailable('Selected text could not reach Aristotle. Select it again to retry.')
    })
  }
  const clearSelection = () => {
    pendingSelection = undefined
    if (selectionSent && ticket) void safe({ type: 'ARISTOTLE_WORKSPACE_SELECTION_CLEAR', ticket, sequence: ++selectionSequence })
    selectionSent = false
  }
  const selectionToolbar = mountSelectionToolbar(shadow, guard, command => {
    pendingSelection = command
    if (layout.displayMode === 'minimized' || layout.displayMode === 'hidden') {
      toggle()
    }
    deliverSelection()
  }, clearSelection)
  const control = (label: string, text: string, callback: () => void) => {
    const button = make('button', 'control', text); button.type = 'button'
    button.setAttribute('aria-label', label); button.title = label
    listen(button, 'click', callback as EventListener); return button
  }
  const expandWorkspace = () => {
    if (!guard.isValid()) return
    sizeTouched = true; visibilityTouched = true
    layout = switchLayoutMode(layout, viewport()); render(); persist()
  }
  const expand = control('Expand Aristotle', '□', expandWorkspace)
  header.append(drag, control('Minimize Aristotle', '—', minimize), expand,
    control('Close Aristotle', '×', hide))
  shell.append(header, status, resize); shadow.append(launcher, shell)
  document.documentElement.append(host)
  let gesture: { element: HTMLElement; pointerId: number; kind: 'move' | 'launcher' | 'resize';
    x: number; y: number; initial: WorkspaceLayout; moved: boolean } | undefined
  let suppressLauncherClick = false
  const endGesture = (cancelled = false) => {
    if (!gesture) return
    const current = gesture; gesture = undefined
    if (current.element.hasPointerCapture(current.pointerId)) current.element.releasePointerCapture(current.pointerId)
    shell.classList.remove('dragging')
    if (cancelled) layout = current.initial
    else if (current.kind === 'launcher' && current.moved) suppressLauncherClick = true
    else if (current.kind === 'move' && current.moved) layout = snapWorkspaceEdge(layout, viewport())
    render(); persist()
  }
  const pointerSurface = (element: HTMLElement, kind: 'move' | 'launcher' | 'resize') => {
    listen(element, 'pointerdown', ((event: PointerEvent) => {
      if (!guard.isValid() || gesture || !event.isPrimary || event.button !== 0 ||
        isNarrowViewport(viewport()) ||
        (kind === 'resize' && layout.displayMode !== 'expanded')) return
      event.preventDefault()
      element.setPointerCapture(event.pointerId)
      gesture = { element, pointerId: event.pointerId, kind, x: event.clientX, y: event.clientY,
        initial: { ...layout }, moved: false }
      shell.classList.add('dragging')
    }) as EventListener)
    listen(element, 'pointermove', ((event: PointerEvent) => {
      if (!guard.isValid() || !gesture || gesture.pointerId !== event.pointerId) return
      event.preventDefault()
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y
      if (!gesture.moved && Math.hypot(dx, dy) < 4) return
      gesture.moved = true
      const original = gesture.initial
      const view = viewport()
      if (kind === 'launcher') {
        anchorTouched = true
        layout = clampLayout({ ...layout, x: original.x + dx, y: original.y + dy }, view)
      } else {
        const position = windowPosition(original, view)
        const width = kind === 'resize' ? original.width + dx : original.width
        const height = kind === 'resize' ? original.height + dy : original.height
        anchorTouched = true
        if (kind === 'resize') sizeTouched = true
        layout = clampLayout({ ...layout, width, height,
          ...anchorFromWindow(position.x + (kind === 'move' ? dx : 0),
            position.y + (kind === 'move' ? dy : 0), width, height, view) }, view)
      }
      scheduleRender()
    }) as EventListener)
    listen(element, 'pointerup', (() => endGesture()) as EventListener)
    listen(element, 'pointercancel', (() => endGesture(true)) as EventListener)
    listen(element, 'lostpointercapture', (() => endGesture()) as EventListener)
    listen(element, 'keydown', ((event: KeyboardEvent) => {
      if (!guard.isValid() || isNarrowViewport(viewport()) ||
        !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const step = event.shiftKey ? 30 : 10
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
      const view = viewport()
      if (kind === 'launcher') {
        anchorTouched = true
        layout = clampLayout({ ...layout, x: layout.x + dx, y: layout.y + dy }, view)
      } else {
        const position = windowPosition(layout, view)
        const width = kind === 'resize' ? layout.width + dx : layout.width
        const height = kind === 'resize' ? layout.height + dy : layout.height
        anchorTouched = true
        if (kind === 'resize') sizeTouched = true
        layout = clampLayout({ ...layout, width, height,
          ...anchorFromWindow(position.x + (kind === 'move' ? dx : 0),
            position.y + (kind === 'move' ? dy : 0), width, height, view) }, view)
      }
      render(); persist()
    }) as EventListener)
  }
  pointerSurface(drag, 'move'); pointerSurface(launcher, 'launcher'); pointerSurface(resize, 'resize')
  listen(launcher, 'click', (() => {
    if (suppressLauncherClick) { suppressLauncherClick = false; return }
    toggle()
  }) as EventListener)
  listen(shadow, 'keydown', ((event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); minimize() }
    if ((event.key === 'Enter' || event.key === ' ') && event.target === drag) event.preventDefault()
  }) as EventListener)
  const clampViewport = () => {
    if (!guard.isValid() || destroyed) return
    layout = clampLayout(layout, viewport()); scheduleRender(); persist()
  }
  listen(window, 'resize', clampViewport); listen(window, 'orientationchange', clampViewport)
  if (window.visualViewport) {
    listen(window.visualViewport, 'resize', clampViewport); listen(window.visualViewport, 'scroll', clampViewport)
  }
  render()
  const destroy = () => {
    if (destroyed) return
    destroyed = true
    appearance.dispose()
    pendingSelection = undefined; pendingPalette = false; selectionToolbar.destroy()
    clearTimeout(saveTimer); clearTimeout(loadTimer); cancelAnimationFrame(renderFrame)
    const current = gesture; gesture = undefined
    if (current?.element.hasPointerCapture(current.pointerId)) current.element.releasePointerCapture(current.pointerId)
    for (const dispose of disposers) dispose()
    frame?.remove(); host.remove()
  }
  // Preferences and authorization load after the local shell has already appeared.
  void safe<HostBootstrap>({ type: 'ARISTOTLE_WORKSPACE_HELLO' }).then((result) => {
    if (destroyed) return
    if (!guard.isValid()) { destroy(); return }
    if (!result?.ok || !validTicket(result.ticket)) { unavailable('Aristotle could not initialize.'); return }
    ticket = result.ticket
    if (!appearanceReceived) appearance.update(restoreAppearance(result.appearance))
    const oldMaximized = Boolean(result.layout && typeof result.layout === 'object' &&
      ('displayMode' in result.layout && result.layout.displayMode === 'maximized' ||
        'resumeMode' in result.layout && result.layout.resumeMode === 'maximized'))
    const restored = restoreLayout(result.layout, viewport())
    layout = clampLayout({ ...restored,
      ...(anchorTouched ? { x: layout.x, y: layout.y } : {}),
      ...(sizeTouched ? { width: layout.width, height: layout.height } : {}),
      ...(visibilityTouched ? { displayMode: layout.displayMode, resumeMode: layout.resumeMode } : {}),
      ...(sizeTouched ? { restoreMode: layout.restoreMode } : {}) }, viewport())
    render()
    if (visibilityTouched || anchorTouched || sizeTouched || oldMaximized) persist()
  })
  return { toggle, hide, minimize, expand: expandWorkspace, openPalette, state: () => ({ ...layout }),
    updateAppearance: preference => { if (!destroyed && guard.isValid()) { appearanceReceived = true; appearance.update(preference) } },
    sourceChanged: () => { selectionToolbar.checkSource() },
    acceptsTicket: (value) => Boolean(ticket && value === ticket && !destroyed),
    frameReady(value) {
      if (!ticket || value !== ticket || destroyed) return false
      ready = true; clearTimeout(loadTimer); status.hidden = true; deliverSelection(); deliverPalette(); return true
    },
    destroy,
  }
}
