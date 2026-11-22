'use client'

import Link from 'next/link'
import { RequireOwner } from '../../components/RequireOwner'
import { Icon, type IconName } from '../../components/Icon'

/**
 * The things that are set once and rarely changed, kept apart from the everyday pages so a leader never
 * has to wade through them. Owners only.
 */
const SECTIONS: Array<{ href: string; icon: IconName; title: string; body: string }> = [
  {
    href: '/settings/messages',
    icon: 'bell',
    title: 'Automatic messages',
    body: 'The reminders and encouragements the app sends by itself. Switch them on or off and change the wording.',
  },
  {
    href: '/settings/greetings',
    icon: 'globe',
    title: 'Greetings',
    body: 'The line members see at the top of Today. Add everyday and seasonal greetings.',
  },
  {
    href: '/users',
    icon: 'users',
    title: 'Who is a leader',
    body: 'Open a person on the People page to make them a leader or an owner, or to take that away.',
  },
]

export default function Settings() {
  return (
    <RequireOwner>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">Things you set once and rarely change. Only owners see this page.</p>
        </div>
      </div>

      <div className="stack">
        {SECTIONS.map((section) => (
          <Link key={section.href} href={section.href} className="card" style={{ color: 'inherit', display: 'flex', gap: 14, alignItems: 'center' }}>
            <span style={{ flex: 'none', color: 'var(--accent)' }}>
              <Icon name={section.icon} size={22} />
            </span>
            <span>
              <strong>{section.title}</strong>
              <span className="muted" style={{ display: 'block', fontSize: '.85rem' }}>{section.body}</span>
            </span>
          </Link>
        ))}
      </div>
    </RequireOwner>
  )
}
