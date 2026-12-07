// IndexNow: tells Bing, Yandex, Naver, Seznam and Yep (not Google) that a page is new, changed or
// gone, so they fetch it again soon. The key is public by design and served at /<key>.txt.
import { BRAND } from '@/lib/site'

export const INDEXNOW_KEY = '9d5a9f24b4f5373dcb8b778e9dfca8ba'

/** Only runs on the live production site, and never throws: a failed ping must not fail a save. */
export async function indexNow(paths: string[]): Promise<void> {
  if (!BRAND.live || process.env.VERCEL_ENV !== 'production' || !paths.length) return
  const host = new URL(BRAND.url).host
  try {
    const r = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(4000), headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${BRAND.url}/${INDEXNOW_KEY}.txt`, urlList: [...new Set(paths)].slice(0, 10000).map((p) => `${BRAND.url}${p === '/' ? '' : p}`) }),
    })
    console.log(`indexnow ${r.status} ${paths.join(' ')}`)
  } catch (e) { console.warn('indexnow failed', e instanceof Error ? e.message : e) }
}
