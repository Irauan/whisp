// The fake store of the dev-only route (ADR 0019 item 3). A prototype runs on it, never on the main
// process: the page has no preload, so no call reaches a database, an agent or a real profile.
// The fake bridge answers each contract from the fake data of the prototype.
import type { ComponentType } from 'react'
import type { AetherBridge, FolderInfo, Listing } from '../../../shared/bridge'
import { err } from '../../../building-blocks/result'

/** The fake data of one run and the events of the fake bridge. A handler may change the data. */
export interface FakeStore<Data> {
  data: Data
  /** Sends an event to the subscribers of this name, as the main process would. */
  emit(name: string, payload: unknown): void
}

/** The answer of one contract: a `Result`, as the main process sends it. */
export type FakeHandler<Data> = (input: unknown, store: FakeStore<Data>) => unknown

/** The calls of the bridge that are not contracts. Each has a fake default. */
export interface FakeBridgeCalls {
  chooseFolder(): Promise<string | null>
  chooseFolders(): Promise<string[]>
  chooseFiles(): Promise<string[]>
  inspectFolder(folder: string): Promise<FolderInfo>
  listRepositoryFiles(folder: string): Promise<Listing>
  listIssues(folder: string, githubLogin: string | null): Promise<Listing>
}

/** What `src/prototypes/<milestone>/index.tsx` exports as `default`. */
export interface Prototype<Data> {
  /** The fake data sets by name. The query `data` picks one; without it, `default`. */
  data: Record<string, Data>
  /** The answer of each contract, by contract name. A contract without a handler answers `defect`. */
  contracts?: Record<string, FakeHandler<Data>>
  /** The other bridge calls. The defaults choose nothing and list nothing. */
  calls?: (store: FakeStore<Data>) => Partial<FakeBridgeCalls>
  /** The platform the app reads. Default `win32`. */
  platform?: string
  /** The root of the prototype. It renders the real components of the app. */
  App: ComponentType
}

/** Types a prototype module. */
export const definePrototype = <Data,>(prototype: Prototype<Data>): Prototype<Data> => prototype

const noList: Listing = { ok: true, items: [] }

/** The fake store and its bridge for one data set. The data is a copy, so each run starts fresh. */
export function createFakeBridge<Data>(prototype: Prototype<Data>, dataName = 'default') {
  const source = prototype.data[dataName]
  if (source === undefined) {
    const names = Object.keys(prototype.data).join(', ') || 'none'
    throw new Error(`The prototype has no data set "${dataName}". It has: ${names}.`)
  }
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const store: FakeStore<Data> = {
    data: structuredClone(source),
    emit(name, payload) {
      for (const listener of listeners.get(name) ?? []) listener(structuredClone(payload))
    }
  }
  const calls: FakeBridgeCalls = {
    chooseFolder: async () => null,
    chooseFolders: async () => [],
    chooseFiles: async () => [],
    inspectFolder: async () => ({ exists: true, branch: 'main' }),
    listRepositoryFiles: async () => noList,
    listIssues: async () => noList,
    ...prototype.calls?.(store)
  }
  const bridge: AetherBridge = {
    platform: prototype.platform ?? 'win32',
    async invoke(name, input) {
      const handler = prototype.contracts?.[name]
      if (!handler) return err('defect', `The prototype answers no contract "${name}".`)
      // A copy, as IPC would send it: the app never shares objects with the store.
      return structuredClone(await handler(structuredClone(input), store))
    },
    subscribe(name, callback) {
      const set = listeners.get(name) ?? new Set()
      listeners.set(name, set)
      set.add(callback)
      return () => set.delete(callback)
    },
    ...calls
  }
  return { store, bridge }
}
