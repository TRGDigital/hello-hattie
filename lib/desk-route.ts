import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { adminRpc } from '@/lib/admin-db'
import { indexNow } from '@/lib/indexnow'
import { checkAuth, type Deps, type Res } from '@/lib/desk'

// Wiring for the Content Desk routes: bearer DESK_TOKEN only (never the admin session or HH_ROUTINE_TOKEN),
// the same hh_admin RPC as /admin, and the same cache refresh as app/admin/actions.ts.
export const deps: Deps = {
  rpc: adminRpc,
  announce: indexNow,
  refresh: () => { revalidateTag('cms'); revalidatePath('/', 'layout'); revalidatePath('/blog'); revalidatePath('/sitemap.xml') },
}
export async function run(req: Request, fn: () => Promise<Res>) {
  const denied = checkAuth(req.headers.get('authorization'), process.env.DESK_TOKEN || process.env.DESK_TOKEN_HELLOHATTIE_NEW)
  if (denied) return NextResponse.json(denied.body, { status: denied.status })
  try { const r = await fn(); return NextResponse.json(r.body, { status: r.status }) }
  catch { return NextResponse.json({ ok: false, error: 'Server error' }, { status: 500 }) }
}
export const body = (req: Request) => req.json().catch(() => ({})) as Promise<Record<string, any>>
