// Regelwerk (§4.4). Der Text liegt als Markdown im Bundle und wird beim Build
// eingebettet – offline verfügbar, ohne Nachladen.

import { useMemo, useState } from 'react'
import { marked } from 'marked'
import regelwerk from '../content/regelwerk.md?raw'

interface Heading {
  id: string
  text: string
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[„"‚']/g, '')
    .replace(/[^a-z0-9äöüß]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function RulesTab() {
  const [tocOpen, setTocOpen] = useState(false)

  const { html, headings } = useMemo(() => {
    const found: Heading[] = []

    const renderer = new marked.Renderer()
    renderer.heading = function heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens)
      const plain = text.replace(/<[^>]+>/g, '')
      const id = slugify(plain)
      if (depth === 2) found.push({ id, text: plain })
      return `<h${depth} id="${id}">${text}</h${depth}>`
    }

    const rendered = marked.parse(regelwerk, { renderer, async: false })
    return { html: rendered, headings: found }
  }, [])

  return (
    <>
      <button className="btn ghost" onClick={() => setTocOpen((open) => !open)}>
        {tocOpen ? 'Inhalt ausblenden' : 'Inhalt'}
      </button>

      {tocOpen ? (
        <nav className="card toc">
          {headings.map((heading) => (
            <a key={heading.id} href={`#${heading.id}`} onClick={() => setTocOpen(false)}>
              {heading.text}
            </a>
          ))}
        </nav>
      ) : null}

      {/* Eigener, gebündelter Text – keine Fremdeingabe, nichts zu sanitisieren. */}
      <article className="prose" dangerouslySetInnerHTML={{ __html: html }} />
    </>
  )
}
