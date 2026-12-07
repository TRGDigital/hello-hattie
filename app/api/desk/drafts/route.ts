import { drafts } from '@/lib/desk'
import { deps, run } from '@/lib/desk-route'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => run(req, () => drafts(deps, new URL(req.url).searchParams))
