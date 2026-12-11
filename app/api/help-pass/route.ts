import { currentAdmin } from '@/lib/admin-auth'
import { helpPass } from '@/lib/help-pass'

export const dynamic = 'force-dynamic'

/** A pass for the Help form, for signed in staff only. */
export async function GET() {
  const email = currentAdmin()
  return helpPass(email ? { id: email, name: email.split('@')[0], email, plan: 'staff' } : null)
}
