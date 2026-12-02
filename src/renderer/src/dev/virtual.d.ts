// The module that scripts/proto/plugin.mjs gives the dev server: a loader for each prototype folder.
// The host checks each default export as a `Prototype` (fake-store.ts).
declare module 'virtual:aether-prototypes' {
  export const prototypes: Record<string, () => Promise<{ default: unknown }>>
}
