import Link from 'next/link'
import type { ReactNode } from 'react'

/** Draws text that may hold [anchor](address) links. Plain stretches still go through the site's own auto linker. */
export function rich(text: string, plain: (t: string) => ReactNode): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]*\))/g)
  if (parts.length === 1) return plain(text)
  return parts.map((p, i) => {
    const m = /^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]*)\)$/.exec(p)
    if (!m) return <span key={i}>{plain(p)}</span>
    const href = m[2].replace(/^https?:\/\/(www\.)?hellohattie\.co\.uk/, '') || '/'
    return href.startsWith('/') ? <Link key={i} href={href}>{m[1]}</Link> : <a key={i} href={href} target="_blank" rel="noopener">{m[1]}</a>
  })
}
