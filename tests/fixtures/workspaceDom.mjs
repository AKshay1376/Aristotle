export class Node {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.nodeType = 1; this.children = []; this.listeners = new Map()
    this.attributes = {}; this.dataset = {}; this.hidden = false; this.textContent = ''; this.isConnected = true
    this.style = { setProperty(key, value) { this[key] = value } }
    this.classList = { add() {}, remove() {} }; this.captured = new Set()
  }
  append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node) } }
  insertBefore(node, reference) { node.parentElement = this; this.children.splice(this.children.indexOf(reference), 0, node) }
  remove() { this.isConnected = false; if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this) }
  setAttribute(name, value) { this.attributes[name] = value }
  getAttribute(name) { return this.attributes[name] }
  addEventListener(name, fn) { const set = this.listeners.get(name) ?? new Set(); set.add(fn); this.listeners.set(name, set) }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn) }
  fire(name, values = {}) {
    const event = { target: this, isPrimary: true, button: 0, pointerId: 1, clientX: 0, clientY: 0,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, ...values }
    for (const fn of this.listeners.get(name) ?? []) fn(event)
    return event
  }
  attachShadow(options) { this.shadowRoot = new Node('#shadow'); this.shadowRoot.host = this; this.shadowRoot.mode = options.mode; return this.shadowRoot }
  closest(selector) {
    if (selector.split(',').some(s => s.trim() === '#' + this.id)) return this
    return this.parentElement?.closest(selector) ?? null
  }
  getRootNode() { return this.parentElement ? this.parentElement.getRootNode() : this }
  contains(node) { return this === node || this.children.some(child => child.contains(node)) }
  getBoundingClientRect() { return { left: 0,top: 0,right: 280,bottom: 38,width: 280,height: 38 } }
  setPointerCapture(id) { this.captured.add(id) }
  hasPointerCapture(id) { return this.captured.has(id) }
  releasePointerCapture(id) { this.captured.delete(id) }
  focus() { this.focused = true }
  blur() { this.blurred = true }
}
export const walk = root => [root, ...(root.children ?? []).flatMap(walk)]
export function domFixture() {
  const documentElement = new Node('html'), body = new Node('body'); documentElement.append(body)
  body.textContent = 'Only source text'
  const document = new Node('#document')
  Object.assign(document, { documentElement, body, title: 'Test source', activeElement: body,
    createElement: tag => new Node(tag),
    getElementById: id => walk(documentElement).find(n => n.id === id),
    querySelector: () => body, querySelectorAll: () => [] })
  const window = new Node('#window'); window.top = window
  Object.assign(window, { innerWidth: 1280, innerHeight: 900 })
  window.visualViewport = new Node('#viewport')
  Object.assign(window.visualViewport, { width: 1280, height: 900, offsetLeft: 0, offsetTop: 0 })
  let sequence = 0
  const timers = new Map(), frames = new Map()
  return { document, window, timers, frames,
    globals: { document, window, location: { href: 'https://example.com/source' }, HTMLElement: Node, CSSStyleSheet: class { replaceSync(text) { this.text = text } },
      setTimeout: (fn, delay) => { const id = ++sequence; timers.set(id, { fn, delay }); return id },
      clearTimeout: id => timers.delete(id),
      requestAnimationFrame: fn => { const id = ++sequence; frames.set(id, fn); return id },
      cancelAnimationFrame: id => frames.delete(id) },
    flushFrames() { for (const [id, fn] of [...frames]) { frames.delete(id); fn() } },
    flushSaves() { for (const [id, item] of [...timers]) if (item.delay === 150) { timers.delete(id); item.fn() } },
  }
}
