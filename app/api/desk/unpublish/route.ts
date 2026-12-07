import { unpublish } from '@/lib/desk'
import { body, deps, run } from '@/lib/desk-route'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => run(req, async () => unpublish(deps, await body(req)))
