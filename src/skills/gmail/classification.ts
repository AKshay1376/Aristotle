import type { EmailClassification } from './index'

export function parseEmailClassifications(value: string): EmailClassification[] | undefined {
  let parsed: unknown
  try { parsed = JSON.parse(value) } catch { return }
  if (!Array.isArray(parsed) || parsed.length > 12) return
  const rows: EmailClassification[] = []
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return
    const row = item as Record<string, unknown>
    const sender = typeof row.sender === 'string' ? row.sender.trim().slice(0, 150) : ''
    const subject = typeof row.subject === 'string' ? row.subject.trim().slice(0, 200) : ''
    const intent = typeof row.intent === 'string' ? row.intent.trim().slice(0, 250) : ''
    const category = typeof row.category === 'string' ? row.category.trim().slice(0, 60) : ''
    if (!sender || !subject || !intent || !category ||
      (row.requiresReply !== undefined && typeof row.requiresReply !== 'boolean') ||
      (row.actionRequired !== undefined && typeof row.actionRequired !== 'boolean')) return
    rows.push({ sender, subject, intent, category,
      ...(typeof row.requiresReply === 'boolean' ? { requiresReply: row.requiresReply } : {}),
      ...(typeof row.actionRequired === 'boolean' ? { actionRequired: row.actionRequired } : {}) })
  }
  return rows
}
