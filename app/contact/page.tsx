import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@/lib/site'
import { Crumbs } from '@/components/Blocks'
import { ContactForm } from '@/components/ContactForm'
// Messages go to hubyardz.com.

export const metadata: Metadata = { title: 'Contact us', description: `Ask ${BRAND.name} a question about the service, your details or working with us.`, alternates: { canonical: '/contact' } }

export default function Contact() {
  return (
    <section className="section"><div className="in">
      <div className="prose">
        <Crumbs items={[{ label: 'Contact us' }]} />
        <p className="eyebrow">Contact</p>
        <h1>Ask us a question</h1>
        <p>Looking for care for someone? <Link href="/get-matched">Tell us what you need</Link> and we will match you with one agency. For anything else, send us a message here.</p>
        <p>We use what you send only to reply. See our <Link href="/privacy">privacy notice</Link>. You can also email <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.</p>
      </div>
      <div style={{ maxWidth: 640 }}><ContactForm /></div>
    </div></section>
  )
}
