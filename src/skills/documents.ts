import type { SkillPageType } from './detect'

export interface AppDocument {
  url: string
  title: string
  pageType: SkillPageType
  text: string
  items: { label: string; text: string }[]
}

export type ExtractAppRequest = { type: 'ARISTOTLE_EXTRACT_APP_VIEW'; pageType: SkillPageType }
export type ExtractAppResponse = { ok: true; document: AppDocument } | { ok: false; error: string }

const clean = (value: string, limit: number) => value.replace(/\s+/g, ' ').trim().slice(0, limit)
const visible = (element: Element) => element.getClientRects().length > 0 && !element.closest('[hidden],[aria-hidden="true"],script,style,nav,footer')
const unique = (items: AppDocument['items'], limit: number) => {
  const seen = new Set<string>()
  return items.filter(item => {
    const key = item.text.toLocaleLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit)
}

/** Runs only in response to an explicit skill action. Never stores raw DOM or scans hidden messages. */
export function extractAppView(pageType: SkillPageType): AppDocument | undefined {
  const host = location.hostname.toLowerCase()
  if (pageType.startsWith('gmail.') && host !== 'mail.google.com') return
  if (pageType.startsWith('github.') && host !== 'github.com') return
  if (!pageType.startsWith('gmail.') && !pageType.startsWith('github.')) return
  const root = document.querySelector('[role="main"]') || document.querySelector('main')
  if (!root || !visible(root)) return
  let nodes: Element[]
  if (pageType === 'gmail.inbox' || pageType === 'gmail.search') {
    nodes = [...root.querySelectorAll('[role="row"]')].filter(visible).slice(0, 30)
  } else if (pageType === 'gmail.thread') {
    nodes = [...root.querySelectorAll('[data-message-id], [role="article"], article')].filter(visible).slice(0, 12)
    if (!nodes.length) nodes = [root]
  } else if (pageType === 'github.file') {
    nodes = [...root.querySelectorAll('[data-line-number], td.blob-code, pre, article')].filter(visible).slice(0, 150)
    if (!nodes.length) nodes = [root]
  } else if (pageType === 'github.pull_request') {
    nodes = [...root.querySelectorAll('article, [data-testid="issue-body"], [data-testid="diff-file"], [role="main"] pre')]
      .filter(visible).slice(0, 35)
    if (!nodes.length) nodes = [root]
  } else {
    nodes = [...root.querySelectorAll('article, [data-testid="issue-body"], [data-testid="readme"], pre')]
      .filter(visible).slice(0, 35)
    if (!nodes.length) nodes = [root]
  }
  const items = unique(nodes.map((node, index) => ({ label: clean(node.getAttribute('aria-label') || `Visible item ${index + 1}`, 100),
    text: clean(node.textContent || '', node === root ? pageType.startsWith('gmail.') ? 20_000 : 30_000 :
      pageType.startsWith('gmail.') ? 1_500 : 3_000) })),
  pageType.startsWith('gmail.') ? 30 : 150)
  let budget = pageType.startsWith('gmail.') ? 20_000 : 30_000
  const bounded = items.flatMap(item => {
    if (budget <= 0) return []
    const text = item.text.slice(0, budget)
    budget -= text.length
    return [{ ...item, text }]
  })
  if (!bounded.length || !bounded.some(item => item.text.length >= 15)) return
  const gmailSubject = pageType === 'gmail.thread' ? root.querySelector('h2.hP, [data-thread-perm-id] h2, [role="heading"][aria-level="2"]') : null
  const title = gmailSubject && visible(gmailSubject) ? clean(gmailSubject.textContent || '', 200) : clean(document.title, 300)
  return { url: location.href, title, pageType,
    text: bounded.map(item => `${item.label}: ${item.text}`).join('\n').slice(0, pageType.startsWith('gmail.') ? 20_000 : 30_000), items: bounded }
}
