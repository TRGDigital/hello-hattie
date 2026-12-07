// Content Desk API v1 (see trg-studio/docs/desk-api.md). Pure logic with injected dependencies so it
// runs in tests without a network or database. Supports kind "blog" only. All writes go through the
// same hh_admin RPC action ('article_save') the /admin editor uses; the route layer injects the same
// cache refresh as app/admin/actions.ts.
import { timingSafeEqual } from 'node:crypto'

export const SITE = 'https://www.hellohattie.co.uk'
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
export type Faq = { q: string; a: string }
export type Section = { heading: string; paragraphs: string[]; bullets?: string[] }
export type Row = {
  kind: string; slug: string; title: string; meta_title: string | null; meta_description: string | null; summary: string | null
  category: string | null; image_src: string | null; image_brief: string | null; sections: Section[] | null
  faqs: Faq[] | null; sources: { label: string; url: string }[] | null
  status: 'draft' | 'published'; published_at: string | null; updated_at: string; id?: string; created_at?: string
}
export type ListRow = { kind: string; slug: string; status: string }
export type Deps = { rpc: <T = unknown>(action: string, args?: Record<string, unknown>) => Promise<T>; refresh: () => void; announce?: (paths: string[]) => Promise<void>; now?: () => Date }
export type Res = { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string): Res => ({ status, body: { ok: false, error } })
const ok = (body: Record<string, unknown>): Res => ({ status: 200, body: { ok: true, ...body } })

// ---------- auth ----------
export function checkAuth(header: string | null, token: string | undefined): Res | null {
  if (!token) return fail(503, 'DESK_TOKEN is not set')
  const m = /^Bearer (.+)$/.exec(header ?? '')
  const a = Buffer.from(m?.[1] ?? ''), b = Buffer.from(token)
  if (!m || a.length !== b.length || !timingSafeEqual(a, b)) return fail(401, 'Unauthorised')
  return null
}

// ---------- HTML <-> sections ----------
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', pound: '£' }
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m }
  return ENT[e.toLowerCase()] ?? m
})
export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Links are stored inside the plain text as [anchor](address) and drawn as links by components/RichText. */
const keepLinks = (s: string) => s.replace(/<a\b[^>]*?href\s*=\s*["']((?:https?:\/\/|\/)[^"'\s)]*)["'][^>]*>([\s\S]*?)<\/a\s*>/gi, (_, href: string, label: string) => `[${label.replace(/<[^>]*>/g, '').replace(/[\[\]]/g, '')}](${href})`)
const withLinks = (s: string) => escapeHtml(s).replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]*)\)/g, '<a href="$2">$1</a>')
const text = (s: string) => decode(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()

/** Removes script/style/iframe blocks, event handler attributes and javascript: URLs. */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '')
}

/** The site stores plain-text sections (heading, paragraphs, bullets), so inline markup is flattened. h2/h3 start a section; p becomes a
 *  paragraph; li becomes a bullet. Text before the first heading is returned as `lead`. */
export function htmlToSections(html: string): { sections: Section[]; lead: string[] } {
  const clean = sanitizeHtml(html), sections: Section[] = [], lead: string[] = []
  const re = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi
  let cur: Section | null = null, m: RegExpExecArray | null
  while ((m = re.exec(clean))) {
    const tag = m[1].toLowerCase(), t = text(keepLinks(m[2]))
    if (!t) continue
    if (tag[0] === 'h') { if (tag === 'h1') continue; cur = { heading: t, paragraphs: [] }; sections.push(cur) }
    else if (!cur) { if (tag === 'p') lead.push(t) }
    else if (tag === 'li') (cur.bullets ??= []).push(t)
    else cur.paragraphs.push(t)
  }
  return { sections, lead }
}
export function sectionsToHtml(sections: Section[] | null): string {
  return (sections ?? []).map((s) => (s.heading ? `<h2>${escapeHtml(s.heading)}</h2>` : '') + s.paragraphs.map((p) => `<p>${withLinks(p)}</p>`).join('')
    + (s.bullets?.length ? `<ul>${s.bullets.map((b) => `<li>${withLinks(b)}</li>`).join('')}</ul>` : '')).join('\n')
}

// ---------- images ----------
/** next/image only allows site images and Vercel Blob, so other hosts are refused. Returns the stored src or null. */
export function heroSrc(url: string): string | null {
  if (/^\/(?!\/)[\w\-./%]+$/.test(url)) return url
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return null
    if (u.hostname === 'www.hellohattie.co.uk') return u.pathname + u.search
    if (u.hostname.endsWith('.public.blob.vercel-storage.com')) return u.toString()
  } catch { /* fall through */ }
  return null
}

const url = (slug: string) => `${SITE}/blog/${slug}`
export function toItem(r: Row) {
  const published = r.status === 'published'
  return {
    kind: 'blog', id: r.id ?? r.slug, slug: r.slug, title: r.title, status: r.status, primary_keyword: null, secondary_keywords: [] as string[],
    meta_title: r.meta_title ?? '', meta_description: r.meta_description ?? '',
    hero: r.image_src ? { url: r.image_src.startsWith('/') ? SITE + r.image_src : r.image_src, alt: r.image_brief ?? '' } : null,
    content_html: sectionsToHtml(r.sections), faqs: r.faqs ?? [], created_at: r.created_at ?? r.updated_at, updated_at: r.updated_at,
    published_at: r.published_at, url: published ? url(r.slug) : null,
  }
}

// ---------- handlers ----------
const blogOnly = (kind: unknown): Res | null => (kind === 'blog' ? null : fail(400, 'Only kind "blog" is supported'))
const getRow = (d: Deps, slug: string) => d.rpc<Row | null>('article_get', { slug })
/** Same payload shape as saveArticle in app/admin/actions.ts, saved through the same RPC action. */
const save = (d: Deps, row: Row, status: 'draft' | 'published', published_at: string | null | undefined) => d.rpc('article_save', {
  a: { kind: row.kind, slug: row.slug, title: row.title, summary: row.summary ?? '', meta_title: row.meta_title ?? '', meta_description: row.meta_description ?? '',
    category: row.category, image_src: row.image_src, image_brief: row.image_brief, sections: row.sections ?? [], faqs: row.faqs ?? [], sources: row.sources ?? [],
    status, ...(published_at ? { published_at } : {}) },
  old_slug: row.slug,
})

export async function ping(d: Deps): Promise<Res> {
  const all = await d.rpc<ListRow[]>('articles_list')
  const blogs = all.filter((r) => r.kind === 'blog')
  return ok({ site: 'hellohattie', version: 1, kinds: ['blog'], counts: { draft: blogs.filter((r) => r.status === 'draft').length, published: blogs.filter((r) => r.status === 'published').length } })
}

export async function drafts(d: Deps, q: URLSearchParams): Promise<Res> {
  const kind = q.get('kind') ?? 'blog', status = q.get('status') ?? 'draft'
  const bad = blogOnly(kind); if (bad) return bad
  if (!['draft', 'published', 'all'].includes(status)) return fail(400, 'status must be draft, published or all')
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 100))
  const list = (await d.rpc<(ListRow & { updated_at?: string })[]>('articles_list')).filter((r) => r.kind === 'blog' && (status === 'all' || r.status === status))
    .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? ''))).slice(0, limit)
  const items: ReturnType<typeof toItem>[] = []
  for (let i = 0; i < list.length; i += 8) {
    const rows = await Promise.all(list.slice(i, i + 8).map((r) => getRow(d, r.slug)))
    for (const r of rows) if (r && r.kind === 'blog') items.push(toItem(r))
  }
  return ok({ items })
}

type SlugBody = { kind?: unknown; slug?: unknown }
async function find(d: Deps, b: SlugBody): Promise<Res | Row> {
  const bad = blogOnly(b.kind); if (bad) return bad
  if (typeof b.slug !== 'string' || !SLUG_RE.test(b.slug)) return fail(400, 'Invalid slug')
  const row = await getRow(d, b.slug)
  return row && row.kind === 'blog' ? row : fail(404, 'Unknown slug')
}
const isRes = (x: Res | Row): x is Res => 'body' in x

export async function publish(d: Deps, b: SlugBody): Promise<Res> {
  const row = await find(d, b); if (isRes(row)) return row
  if (row.status === 'published') return ok({ status: 'published', url: url(row.slug), published_at: row.published_at })
  const missing = [!row.image_src && 'hero image', !row.meta_title?.trim() && 'meta title', !row.meta_description?.trim() && 'meta description'].filter(Boolean)
  if (missing.length) return fail(409, `Cannot publish: missing ${missing.join(', ')}`)
  const at = (row.published_at ?? (d.now?.() ?? new Date()).toISOString())
  await save(d, row, 'published', at)
  d.refresh()
  await d.announce?.([`/blog/${row.slug}`, '/blog'])
  return ok({ status: 'published', url: url(row.slug), published_at: at })
}

export async function unpublish(d: Deps, b: SlugBody): Promise<Res> {
  const row = await find(d, b); if (isRes(row)) return row
  if (row.status === 'draft') return ok({ status: 'draft' })
  await save(d, row, 'draft', null)
  d.refresh()
  await d.announce?.([`/blog/${row.slug}`, '/blog'])
  return ok({ status: 'draft' })
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export async function draft(d: Deps, b: Record<string, any>): Promise<Res> {
  const bad = blogOnly(b.kind); if (bad) return bad
  const slug = str(b.slug, 120), title = str(b.title, 200)
  if (!SLUG_RE.test(slug)) return fail(400, 'Invalid slug: use lowercase letters, digits and hyphens')
  if (!title) return fail(400, 'title is required')
  if (typeof b.content_html !== 'string' || !b.content_html.trim()) return fail(400, 'content_html is required')
  const { sections, lead } = htmlToSections(b.content_html)
  if (!sections.length) return fail(400, 'content_html needs at least one h2 heading with paragraphs')
  let image_src: string | null = null, image_brief: string | null = null
  if (b.hero) {
    image_src = heroSrc(str(b.hero.url, 1000))
    if (!image_src) return fail(422, 'hero.url must be a site image path or a Vercel Blob URL (other hosts cannot be shown by the site)')
    image_brief = str(b.hero.alt, 300) || title
  }
  const faqs = (Array.isArray(b.faqs) ? b.faqs : []).map((f: any) => ({ q: str(f?.q, 300), a: str(f?.a, 2000) })).filter((f: Faq) => f.q && f.a)
  const sources = (Array.isArray(b.sources) ? b.sources : []).map((s: any) => ({ label: str(s?.label, 200), url: str(s?.url, 500) })).filter((s: { label: string; url: string }) => s.label && /^https?:\/\//.test(s.url))
  const existing = await getRow(d, slug)
  if (existing && existing.kind !== 'blog') return fail(409, 'That slug belongs to another kind of article')
  if (existing && existing.status === 'published') return fail(409, 'That article is published; unpublish it first')
  const row: Row = {
    kind: 'blog', slug, title, summary: str(b.excerpt, 400) || lead.join(' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').slice(0, 400), meta_title: str(b.meta_title, 120), meta_description: str(b.meta_description, 300),
    category: existing?.category ?? null, image_src: image_src ?? existing?.image_src ?? null, image_brief: image_src ? image_brief : existing?.image_brief ?? null,
    // paragraphs before the first heading are the post's opening: kept as a section with no heading
    sections: lead.length ? [{ heading: '', paragraphs: lead }, ...sections] : sections, faqs, sources, status: 'draft', published_at: null, updated_at: '',
  }
  await d.rpc('article_save', {
    a: { kind: 'blog', slug, title, summary: row.summary, meta_title: row.meta_title, meta_description: row.meta_description, category: row.category, image_src: row.image_src,
      image_brief: row.image_brief, sections: row.sections, faqs, sources, status: 'draft' },
    old_slug: existing ? slug : '',
  })
  d.refresh()
  return ok({ id: slug, slug, status: 'draft', created: !existing })
}
