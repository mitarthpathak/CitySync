import { Activity, Clock3, ListChecks } from 'lucide-react'

/** What is happening, what comes next, what to do. */
export default function Brief({ brief }) {
  const rows = [
    ['Now', Activity, brief.now.slice(0, 4).map((i) => i.text)],
    ['Next', Clock3, brief.next.slice(0, 3).map((i) => i.text)],
    ['Do', ListChecks, brief.actions.slice(0, 3)],
  ].filter(([, , items]) => items.length)
  if (!rows.length) return null
  return (
    <section className="mb-card mb-brief" aria-label="Brief">
      {rows.map(([title, Icon, items]) => (
        <div key={title}>
          <i>
            <Icon />
          </i>
          <div>
            <h3>{title}</h3>
            <ul>
              {items.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </section>
  )
}
