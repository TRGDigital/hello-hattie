import { draft } from '@/lib/desk'
import { body, deps, run } from '@/lib/desk-route'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => run(req, async () => draft(deps, await body(req)))
