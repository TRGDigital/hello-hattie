// Run: node --test tests/desk.test.ts   (no network, no database: the data layer is mocked)
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkAuth, draft, drafts, htmlToSections, heroSrc, ping, publish, sanitizeHtml, unpublish, type Row } from '../lib/desk.ts'

const row = (o: Partial<Row> = {}): Row => ({ kind: 'blog', slug: 'a-post', title: 'A post', meta_title: 'MT', meta_description: 'MD', summary: 's', category: null,
  image_src: '/images/x.jpg', image_brief: 'alt', sections: [{ heading: 'H', paragraphs: ['p'] }], faqs: [], sources: [], status: 'draft', published_at: null, updated_at: '2026-01-01T00:00:00Z', ...o })
function mock(rows: Row[]) {
  const calls: { action: string; args: any }[] = []; let refreshed = 0
  const deps = {
    rpc: async (action: string, args: any = {}) => { calls.push({ action, args }); if (action === 'articles_list') return rows; if (action === 'article_get') return rows.find((r) => r.slug === args.slug) ?? null; return {} },
    refresh: () => { refreshed++ }, now: () => new Date('2026-02-02T00:00:00Z'),
  } as any
  return { deps, calls, refreshed: () => refreshed }
}

test('auth', () => {
  const t = 'x'.repeat(32)
  assert.equal(checkAuth('Bearer ' + t, undefined)!.status, 503)
  assert.equal(checkAuth(null, t)!.status, 401)
  assert.equal(checkAuth('Bearer ' + 'y'.repeat(32), t)!.status, 401)
  assert.equal(checkAuth('Bearer short', t)!.status, 401)
  assert.equal(checkAuth('Bearer ' + t, t), null)
})
test('ping counts blogs only', async () => {
  const m = mock([row(), row({ slug: 'b', status: 'published' }), row({ slug: 'g', kind: 'guide' })])
  const r = await ping(m.deps)
  assert.deepEqual(r.body.counts, { draft: 1, published: 1 }); assert.deepEqual(r.body.kinds, ['blog'])
})
test('drafts lists items with html and rejects other kinds', async () => {
  const m = mock([row()])
  const r = await drafts(m.deps, new URLSearchParams('kind=blog'))
  const it = (r.body.items as any[])[0]
  assert.equal(it.content_html, '<h2>H</h2><p>p</p>'); assert.equal(it.hero.url, 'https://www.hellohattie.co.uk/images/x.jpg'); assert.equal(it.url, null)
  assert.equal((await drafts(m.deps, new URLSearchParams('kind=guide'))).status, 400)
})
test('publish refuses missing fields, then publishes and refreshes', async () => {
  const bad = mock([row({ image_src: null, meta_title: '' })])
  const r = await publish(bad.deps, { kind: 'blog', slug: 'a-post' })
  assert.equal(r.status, 409); assert.match(String(r.body.error), /hero image, meta title/)
  assert.equal(bad.calls.filter((c) => c.action === 'article_save').length, 0)
  const good = mock([row()])
  const p = await publish(good.deps, { kind: 'blog', slug: 'a-post' })
  assert.equal(p.status, 200); assert.equal(p.body.url, 'https://www.hellohattie.co.uk/blog/a-post')
  const save = good.calls.find((c) => c.action === 'article_save')!
  assert.equal(save.args.a.status, 'published'); assert.equal(save.args.a.published_at, '2026-02-02T00:00:00.000Z'); assert.equal(good.refreshed(), 1)
  assert.equal((await publish(good.deps, { kind: 'blog', slug: 'nope' })).status, 404)
  assert.equal((await publish(good.deps, { kind: 'blog', slug: 'Bad Slug' })).status, 400)
})
test('publish is idempotent', async () => {
  const m = mock([row({ status: 'published', published_at: '2026-01-05T00:00:00Z' })])
  const r = await publish(m.deps, { kind: 'blog', slug: 'a-post' })
  assert.equal(r.body.published_at, '2026-01-05T00:00:00Z'); assert.equal(m.calls.filter((c) => c.action === 'article_save').length, 0)
})
test('unpublish', async () => {
  const m = mock([row({ status: 'published' })])
  assert.deepEqual((await unpublish(m.deps, { kind: 'blog', slug: 'a-post' })).body, { ok: true, status: 'draft' })
  assert.equal(m.calls.find((c) => c.action === 'article_save')!.args.a.status, 'draft'); assert.equal(m.refreshed(), 1)
})
test('draft creates, updates, and refuses published', async () => {
  const body = { kind: 'blog', slug: 'new-one', title: 'T', meta_title: 'm', meta_description: 'd', excerpt: 'e', hero: { url: 'https://www.hellohattie.co.uk/images/h.jpg', alt: 'a' },
    content_html: '<p>lead</p><h2>One</h2><p>Hello <b>there</b> &amp; you</p><ul><li>x</li></ul><script>alert(1)</script>', faqs: [{ q: 'q', a: 'a' }] }
  const m = mock([])
  const r = await draft(m.deps, body)
  assert.deepEqual(r.body, { ok: true, id: 'new-one', slug: 'new-one', status: 'draft', created: true })
  const a = m.calls.find((c) => c.action === 'article_save')!.args.a
  assert.equal(a.status, 'draft'); assert.equal(a.image_src, '/images/h.jpg'); assert.deepEqual(a.sections, [{ heading: '', paragraphs: ['lead'] }, { heading: 'One', paragraphs: ['Hello there & you'], bullets: ['x'] }])
  assert.equal(JSON.stringify(a).includes('alert'), false)
  const upd = mock([row({ slug: 'new-one' })]); assert.equal((await draft(upd.deps, body)).body.created, false)
  const pub = mock([row({ slug: 'new-one', status: 'published' })]); assert.equal((await draft(pub.deps, body)).status, 409)
  assert.equal(pub.calls.filter((c) => c.action === 'article_save').length, 0)
})
test('draft validation', async () => {
  const m = mock([])
  assert.equal((await draft(m.deps, { kind: 'guide' })).status, 400)
  assert.equal((await draft(m.deps, { kind: 'blog', slug: 'Bad_Slug', title: 't', content_html: '<h2>a</h2><p>b</p>' })).status, 400)
  assert.equal((await draft(m.deps, { kind: 'blog', slug: 'ok', title: 't', content_html: '<h2>a</h2><p>b</p>', hero: { url: 'https://evil.example/x.jpg' } })).status, 422)
  assert.equal(m.calls.length, 0)
})
test('helpers', () => {
  assert.equal(sanitizeHtml('<p onclick="x()">a</p><script>b</script>'), '<p>a</p>')
  assert.equal(heroSrc('https://abc.public.blob.vercel-storage.com/u/x.jpg'), 'https://abc.public.blob.vercel-storage.com/u/x.jpg')
  assert.equal(heroSrc('http://www.hellohattie.co.uk/x.jpg'), null)
  assert.equal(htmlToSections('<h2>A</h2><p>b</p>').sections.length, 1)
})
