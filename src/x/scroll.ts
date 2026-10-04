export async function scrollToXPost(tabId: number, pageUrl: string, postId: string): Promise<boolean> {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId },
      func: (expected: string, id: string) => {
        const current = new URL(location.href), wanted = new URL(expected)
        current.hash = ''; wanted.hash = ''
        if (current.href !== wanted.href) return false
        const posts = [...document.querySelectorAll('article[data-testid="tweet"], main article')]
        const match = posts.find((article) => [...article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')]
          .some((link) => !link.closest('[data-testid="quoteTweet"]') &&
            new URL(link.href).pathname.match(/\/status\/(\d+)/)?.[1] === id))
        if (!match) return false
        match.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return true
      }, args: [pageUrl, postId] })
    return result?.result === true
  } catch { return false }
}
