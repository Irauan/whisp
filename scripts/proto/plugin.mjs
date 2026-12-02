// The dev-only route of ADR 0019: a Vite plugin that only the dev server applies.
//
// - It serves the page `/__prototype` (PROTOTYPE_PATH). The page runs src/renderer/src/dev/host.tsx.
// - It gives the module `virtual:aether-prototypes`: a loader for each folder of the prototypes folder.
// No HTML file and no build input names the route, and a build does not apply the plugin.
// So a production build never holds the route or a prototype.
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** The prototypes of the app, relative to the repository root. */
export const PROTOTYPES = 'src/prototypes'
export const PROTOTYPE_PATH = '/__prototype'
export const VIRTUAL_ID = 'virtual:aether-prototypes'
const RESOLVED_ID = `\0${VIRTUAL_ID}`
/** The host of the route, relative to the renderer root (src/renderer). */
export const HOST_MODULE = '/src/dev/host.tsx'

/** The entry file of a prototype folder: index.tsx, or index.ts. */
export function prototypeEntry(folder) {
  for (const name of ['index.tsx', 'index.ts']) if (existsSync(join(folder, name))) return join(folder, name)
  return null
}

/** The prototypes of a folder: { id, entry } for each subfolder with an entry file, by id. */
export function listPrototypes(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => ({ id: e.name, entry: prototypeEntry(join(dir, e.name)) }))
    .filter((p) => p.entry !== null)
    .sort((a, b) => a.id.localeCompare(b.id))
}

/** The source of `virtual:aether-prototypes`. */
export function virtualModule(dir) {
  const rows = listPrototypes(dir).map(({ id, entry }) => {
    const url = `/@fs/${resolve(entry).replaceAll('\\', '/').replace(/^\//, '')}`
    return `  ${JSON.stringify(id)}: () => import(${JSON.stringify(url)}),`
  })
  return `export const prototypes = {\n${rows.join('\n')}\n}\n`
}

/** The page of the route. The host reads the milestone and the data set from the query. */
export const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Aether prototype</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${HOST_MODULE}"></script>
  </body>
</html>
`

/**
 * @param {{ dir: string }} options `dir` holds one folder per prototype: src/prototypes in the app.
 * @returns {import('vite').Plugin}
 */
export function prototypes({ dir }) {
  return {
    name: 'aether-prototypes',
    apply: 'serve',
    resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : null),
    load: (id) => (id === RESOLVED_ID ? virtualModule(dir) : null),
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        if (path !== PROTOTYPE_PATH) return next()
        try {
          const html = await server.transformIndexHtml(req.url ?? PROTOTYPE_PATH, PAGE)
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(html)
        } catch (cause) {
          next(cause)
        }
      })
    }
  }
}
