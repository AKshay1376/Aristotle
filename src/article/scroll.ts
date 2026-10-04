export async function scrollToArticleSection(tabId: number, pageUrl: string, anchorId: string): Promise<boolean> {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId },
      func: (expected: string, id: string) => {
        const current = new URL(location.href); current.hash = ''
        const target = new URL(expected); target.hash = ''
        if (current.href !== target.href) return false
        const element = document.getElementById(id)
        if (!element) return false
        element.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return true
      }, args: [pageUrl, anchorId] })
    return result?.result === true
  } catch { return false }
}
