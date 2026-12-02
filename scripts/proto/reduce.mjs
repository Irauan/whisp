// The reduced HTML of a prototype state (ADR 0019 item 11). proto:snapshot and proto:compare share it.
//
// It keeps structure, text, the labels aria-label, title, placeholder and alt, roles, states, test
// ids and `data-placeholder`. It drops styles, scripts, class lists, ids, handlers and SVG data.
// The output is deterministic: attributes in name order, whitespace collapsed, one block per line.
// `mockupText` of scripts/process/design-lint.mjs reads it: attribute values use double quotes,
// and the only entities are &amp; &lt; &gt; and &quot;.

/** Elements dropped with their content. */
const DROP = new Set(['script', 'style', 'noscript', 'template', 'link', 'meta', 'base', 'head', 'title'])
/** Elements kept without their content: the drawing of an SVG is data, not structure. */
const EMPTY = new Set(['svg', 'canvas', 'video', 'audio', 'iframe', 'object'])
/** Elements whose content is raw text. */
const RAW = new Set(['script', 'style', 'textarea', 'title', 'noscript'])
const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'source', 'track', 'wbr'])
/** Inline elements stay on the line of their text. The same list as `INLINE` of design-lint. */
const INLINE = new Set(['a', 'b', 'i', 'em', 'strong', 'span', 'code', 'small', 'mark', 'kbd', 'label', 'u', 's', 'sub', 'sup'])

/** Attributes kept as they are. */
const KEEP = new Set([
  'role', 'title', 'placeholder', 'alt', 'value', 'type', 'name',
  'data-testid', 'data-placeholder', 'data-state',
  'disabled', 'checked', 'selected', 'open', 'hidden', 'readonly', 'required', 'multiple', 'inert'
])
/** aria attributes that point at an id. Ids change between runs, so they are dropped. */
const ARIA_REFS = new Set([
  'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant',
  'aria-details', 'aria-errormessage', 'aria-flowto'
])

export const keepAttribute = (name) => KEEP.has(name) || (name.startsWith('aria-') && !ARIA_REFS.has(name))

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

/** Decodes the entities that a browser serializer writes, and numeric ones. */
export function decode(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      const char = String.fromCodePoint(code)
      return char === ' ' ? ' ' : char
    }
    return NAMED[e] ?? m
  })
}

const escapeText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (t) => escapeText(t).replace(/"/g, '&quot;')

const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

function parseAttributes(source) {
  const attrs = []
  for (const m of source.matchAll(ATTR)) {
    const name = m[1].toLowerCase()
    attrs.push([name, decode(m[2] ?? m[3] ?? m[4] ?? '')])
  }
  return attrs
}

/** Parses well-formed HTML, as a browser serializes it, into a tree of { tag, attrs, children } and strings. */
export function parse(html) {
  const root = { tag: '#root', attrs: [], children: [] }
  const stack = [root]
  const top = () => stack[stack.length - 1]
  const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+|</gi
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    const [token, close, open, attrSource, selfClose] = m
    if (token.startsWith('<!')) continue
    if (close) {
      const tag = close.toLowerCase()
      const at = stack.map((n) => n.tag).lastIndexOf(tag)
      if (at > 0) stack.length = at
      continue
    }
    if (open) {
      const tag = open.toLowerCase()
      const node = { tag, attrs: parseAttributes(attrSource ?? ''), children: [] }
      top().children.push(node)
      if (RAW.has(tag)) {
        // A raw-text element: its content is text up to its end tag.
        const end = html.toLowerCase().indexOf(`</${tag}`, TOKEN.lastIndex)
        const stop = end < 0 ? html.length : end
        node.children.push(decode(html.slice(TOKEN.lastIndex, stop)))
        const after = html.indexOf('>', stop)
        TOKEN.lastIndex = end < 0 || after < 0 ? html.length : after + 1
        continue
      }
      if (!VOID.has(tag) && !selfClose) stack.push(node)
      continue
    }
    top().children.push(decode(token))
  }
  return root
}

/** The element of a tree with this tag, depth first, or null. */
function find(node, tag) {
  if (typeof node === 'string') return null
  if (node.tag === tag) return node
  for (const child of node.children) {
    const hit = find(child, tag)
    if (hit) return hit
  }
  return null
}

/** Removes dropped elements and attributes, and empties SVG and media elements. */
function prune(node) {
  if (typeof node === 'string') return node
  if (DROP.has(node.tag)) return null
  const attrs = node.attrs.filter(([name]) => keepAttribute(name)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const children = EMPTY.has(node.tag) ? [] : node.children.map(prune).filter((c) => c !== null)
  return { tag: node.tag, attrs, children }
}

const isInline = (node) => typeof node === 'string' || INLINE.has(node.tag)

function openTag(node) {
  const attrs = node.attrs.map(([name, value]) => (value === '' ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`)).join('')
  return `<${node.tag}${attrs}>`
}

/** One line of inline content: text and inline elements, whitespace collapsed. */
function inline(node) {
  if (typeof node === 'string') return escapeText(node.replace(/\s+/g, ' '))
  if (VOID.has(node.tag)) return openTag(node)
  return `${openTag(node)}${node.children.map(inline).join('')}</${node.tag}>`
}

function lines(node, depth, out) {
  const pad = '  '.repeat(depth)
  if (typeof node === 'string') {
    const text = escapeText(node.replace(/\s+/g, ' ').trim())
    if (text) out.push(pad + text)
    return
  }
  if (VOID.has(node.tag)) {
    out.push(pad + openTag(node))
    return
  }
  if (node.children.every(isInline)) {
    out.push(pad + `${openTag(node)}${node.children.map(inline).join('').replace(/^ | $/g, '')}</${node.tag}>`)
    return
  }
  out.push(pad + openTag(node))
  // Runs of inline children share a line; each block child gets its own lines.
  let run = []
  const flush = () => {
    const text = run.map(inline).join('').replace(/^ +| +$/g, '')
    if (text) out.push(`${pad}  ${text}`)
    run = []
  }
  for (const child of node.children) {
    if (isInline(child)) run.push(child)
    else {
      flush()
      lines(child, depth + 1, out)
    }
  }
  flush()
  out.push(`${pad}</${node.tag}>`)
}

/**
 * The reduced body of an HTML text: the content of <body>, or of the whole text without a body.
 * @param {string} html
 * @returns {string} One element or text per line, without a trailing newline.
 */
export function reduceHtml(html) {
  const tree = parse(html)
  const body = find(tree, 'body') ?? tree
  const out = []
  for (const child of body.children) {
    const kept = prune(child)
    if (kept !== null) lines(kept, 0, out)
  }
  return out.join('\n')
}

/** The marks of the header line. proto:compare ignores the header. */
const HEADER = /^<!-- proto:snapshot [^\n]*-->\n/m

/**
 * A snapshot file: a header comment with its source, then the reduced body.
 * @param {{ milestone: string, scenario: string, state: string, html: string }} input
 */
export function snapshotFile({ milestone, scenario, state, html }) {
  const source = `${milestone} / ${scenario} / ${state}`.replace(/--/g, '- -')
  return `<!doctype html>\n<!-- proto:snapshot ${source}. Reduced HTML of ADR 0019: the approved record. -->\n<html>\n<body>\n${reduceHtml(html)}\n</body>\n</html>\n`
}

/** The reduced body of a snapshot file, for a comparison. */
export function snapshotBody(file) {
  const text = file.replaceAll('\r\n', '\n').replace(HEADER, '')
  const start = text.indexOf('<body>\n')
  const end = text.lastIndexOf('\n</body>')
  return start < 0 || end < start ? text.trim() : text.slice(start + 7, end)
}

/**
 * Runs in the page: the HTML of the body with the live state of form fields written as attributes.
 * It is self-contained, because Playwright sends its source to the page.
 */
export function liveBodyHtml() {
  const source = document.body
  const copy = source.cloneNode(true)
  const from = source.querySelectorAll('input, textarea, select, option')
  const to = copy.querySelectorAll('input, textarea, select, option')
  from.forEach((field, i) => {
    const target = to[i]
    if (!target) return
    if (field instanceof HTMLInputElement) {
      if (field.type === 'checkbox' || field.type === 'radio') {
        if (field.checked) target.setAttribute('checked', '')
        else target.removeAttribute('checked')
      } else if (field.type !== 'password') target.setAttribute('value', field.value)
    } else if (field instanceof HTMLTextAreaElement) target.textContent = field.value
    else if (field instanceof HTMLOptionElement) {
      if (field.selected) target.setAttribute('selected', '')
      else target.removeAttribute('selected')
    }
  })
  return copy.outerHTML
}
