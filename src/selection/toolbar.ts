import { captureSelection } from './capture'
import type { SelectionCommand } from './types'
import { isAristotleNode } from '../content/uiIsolation'
import type { createExtensionContextGuard } from '../content/extensionContext'
import type { Viewport } from '../workspace/layout'

export function selectionPosition(rect: Pick<DOMRect,'left'|'right'|'top'|'bottom'>, width: number, height: number, viewport: Viewport) {
  const left = viewport.left ?? 0, top = viewport.top ?? 0, margin = 8
  const x = Math.max(left + margin, Math.min((rect.left + rect.right - width) / 2, left + viewport.width - width - margin))
  const above = rect.top - height - margin
  const y = Math.max(top + margin, Math.min(above >= top + margin ? above : rect.bottom + margin, top + viewport.height - height - margin))
  return { x, y }
}
export function mountSelectionToolbar(shadow: ShadowRoot, guard: ReturnType<typeof createExtensionContextGuard>,
  onAction: (command: SelectionCommand) => void, onSourceChange: () => void) {
  const toolbar = document.createElement('div'); toolbar.className = 'selection-toolbar'; toolbar.hidden = true
  toolbar.setAttribute('role','toolbar'); toolbar.setAttribute('aria-label','Aristotle selected text actions')
  const row = document.createElement('div'); row.className = 'selection-row'
  const menu = document.createElement('div'); menu.className = 'selection-menu'; menu.hidden = true
  menu.setAttribute('role','group'); menu.setAttribute('aria-label','More selected text actions')
  toolbar.append(row, menu); shadow.append(toolbar)
  let captured: ReturnType<typeof captureSelection>, timer: ReturnType<typeof setTimeout> | undefined
  let sourceUrl = location.href, pointerSelecting = false, destroyed = false, dismissedText: string | undefined, keyboardAttached = false
  const dispose: (() => void)[] = []
  const listen = (target: EventTarget, name: string, fn: EventListener, options?: boolean) => {
    target.addEventListener(name, fn, options); dispose.push(() => target.removeEventListener(name,fn,options))
  }
  const dismiss = () => { clearTimeout(timer); timer = undefined; captured = undefined; toolbar.hidden = true; menu.hidden = true; more.setAttribute('aria-expanded','false')
    if (keyboardAttached) { document.removeEventListener('keydown',onKeydown,true); keyboardAttached = false }
  }
  const checkSource = () => {
    if (!guard.isValid() || destroyed) return false
    if (sourceUrl !== location.href) { sourceUrl = location.href; dismissedText = undefined; dismiss(); onSourceChange(); return false }
    return true
  }
  const action = (label: string, value: SelectionCommand['action'], secondary = false) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label
    button.setAttribute('aria-label', `${label.replace('✦ ','')} selected text with Aristotle`)
    if (secondary) button.className = 'selection-secondary'
    listen(button,'click', (() => {
      if (!checkSource() || !captured) return
      const context = captured.context
      dismiss(); onAction({ action: value, context })
    }) as EventListener)
    return button
  }
  row.append(action('✦ Ask','ask'),action('Explain','explain'),action('Save','save',true),action('Apply','apply',true))
  const more = document.createElement('button'); more.type = 'button'; more.textContent = '•••'
  more.setAttribute('aria-label','More selected text actions'); more.setAttribute('aria-expanded','false')
  listen(more,'click', (() => {
    if (!checkSource()) return
    menu.hidden = !menu.hidden; more.setAttribute('aria-expanded',String(!menu.hidden)); position()
  }) as EventListener)
  row.append(more)
  menu.append(action('Simplify','simplify'), action('Visualize','visualize'),
    action('Add to Context','add_to_context'))
  const smallSave = action('Save','save'), smallApply = action('Apply','apply')
  smallSave.className = smallApply.className = 'selection-small-only'; menu.append(smallSave,smallApply)
  const viewport = (): Viewport => ({ width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight, left: window.visualViewport?.offsetLeft ?? 0,
    top: window.visualViewport?.offsetTop ?? 0 })
  const position = () => {
    if (!captured) return
    const view = viewport(), narrow = view.width < 360
    toolbar.dataset.narrow = String(narrow)
    toolbar.style.maxWidth = `${Math.max(0,view.width - 16)}px`
    const bounds = toolbar.getBoundingClientRect()
    const point = selectionPosition(captured.rect, bounds.width, bounds.height, view)
    toolbar.style.transform = `translate(${point.x}px,${point.y}px)`
  }
  const inspect = () => {
    timer = undefined
    if (!checkSource() || pointerSelecting) return
    // Focusing a toolbar button must not discard a captured range when Chrome collapses it.
    if (shadow.activeElement && toolbar.contains(shadow.activeElement)) return
    const result = captureSelection(window.getSelection())
    if (!result || result.context.text === dismissedText) { dismiss(); return }
    captured = result; toolbar.hidden = false; position()
    if (!keyboardAttached) { document.addEventListener('keydown',onKeydown,true); keyboardAttached = true }
  }
  const schedule = () => { if (!checkSource()) return; clearTimeout(timer); timer = setTimeout(inspect,100) }
  listen(document,'selectionchange', (() => {
    if (window.getSelection()?.isCollapsed) dismissedText = undefined
    schedule()
  }) as EventListener)
  listen(document,'pointerdown', ((event: PointerEvent) => {
    if (!checkSource()) return
    if (isAristotleNode(event.composedPath()[0] as Node)) return
    pointerSelecting = true; dismissedText = undefined; dismiss()
  }) as EventListener,true)
  listen(document,'pointerup', (() => { pointerSelecting = false; schedule() }) as EventListener,true)
  listen(document,'pointercancel', (() => { pointerSelecting = false; dismiss() }) as EventListener,true)
  const onKeydown = ((event: KeyboardEvent) => {
    if (!checkSource()) return
    if (event.key === 'Escape' && !toolbar.hidden) {
      dismissedText = captured?.context.text; dismiss()
      // Consume only Escape on our own focused controls, never Copy or page keys.
      if (isAristotleNode(event.composedPath()[0] as Node)) { event.preventDefault(); event.stopPropagation() }
    }
  }) as EventListener
  const scrollDismiss = () => { dismissedText = captured?.context.text; dismiss() }
  listen(window,'scroll',scrollDismiss,true); listen(window,'resize',scrollDismiss)
  listen(window,'blur', (() => { pointerSelecting = false; dismiss() }) as EventListener)
  if (window.visualViewport) { listen(window.visualViewport,'scroll',scrollDismiss); listen(window.visualViewport,'resize',scrollDismiss) }
  listen(window,'yt-navigate-start', (() => { dismiss(); onSourceChange() }) as EventListener)
  listen(document,'yt-navigate-start', (() => { dismiss(); onSourceChange() }) as EventListener)
  listen(document,'yt-navigate-finish',checkSource)
  for (const event of ['popstate','hashchange','yt-navigate-finish','pageshow']) listen(window,event,checkSource)
  return { checkSource, dismiss, destroy() { if (destroyed) return; destroyed = true; dismiss(); for (const fn of dispose) fn(); toolbar.remove() } }
}
