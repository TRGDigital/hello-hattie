import { ping } from '@/lib/desk'
import { deps, run } from '@/lib/desk-route'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => run(req, () => ping(deps))
