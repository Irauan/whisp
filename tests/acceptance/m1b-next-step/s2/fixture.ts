// The fixture of the acceptance tests of story S2 of milestone m1b-next-step: image paste.
// Spec: `docs/milestones/m1b-next-step/stories/s2-image-paste.md`, "Checks" P1 to P24, of the kind
// Acceptance: P1 to P12, P19, P20, P22 and P24. The unit checks (P13 to P18, P21, P23) belong to the
// builder. The visual reference is `s2-image-paste.mockup.html`, approved by the user on 2026-11-28.
//
// The setup is the fixture of S1 (through the m1-chat fixtures of S11, S5, S8 and S4): the built app
// in a temporary data folder, a temporary APPDATA and home, the fake `gh`, the simulated agent as
// Claude Code in `agents.json`, and the check that the real data folder (`%APPDATA%\aether`) does
// not change. The profile "Personal" and its drafts come from an old `workspace.json`, in plain
// folders under the workspace directory, so Aether asks no trust question. All data is fake: the
// images are small PNGs that the fixture draws. The product has no test hook.
//
// The paste. A test never touches the clipboard of the user. `paste` builds a `DataTransfer` with
// `File` objects (and plain text, when the test gives it) in the window, and dispatches a synthetic
// `paste` event with it as `clipboardData` on the text field "Prompt", where the user presses
// Ctrl+V. The event bubbles and can be cancelled, so the capture handler of the composer box gets it
// (spec, "Paste rules"). `paste` returns `defaultPrevented`. A synthetic event has no default action,
// so the browser never inserts its text. `paste` fails with a setup error when the event that it
// built does not carry its files, so a test cannot fail for a broken harness under the name of a check.
//
// The simulated agent. The scenarios `image…` of `tests/simulated-agent/scenarios.mjs` advertise
// `promptCapabilities.image`; every other scenario does not (the default capabilities). The agent reads
// the capabilities at `initialize`, so the scenario is set before the session starts. The agent reports
// each `session/prompt` with its `params.prompt`; `blocksOf` reads its blocks.
//
// A check that something does not show, or that nothing is sent, first waits for a later fact: the
// error line, the end of the turn, a later paste, then `settle` (one call through the bridge, then
// three frames). No test sleeps.
//
// The UI that these tests expect (S2 test contract, from the spec, "Paste rules", "The composer with
// images", "In the transcript", and the mockup). The S1 and m1-chat contracts stay. The spec names
// the remove buttons, the `alt` texts, the dialog and the lines; the test author took the other names
// from the mockup.
// - Composer: the `form` that holds the text field "Prompt" (the reply composer and the composer of a
//   new session). Each thumbnail is an image (role `img`) named exactly "Image <n>" inside the form,
//   above the text field, with a button named exactly "Remove image <n>" (n by position). The tests
//   count the thumbnails by their remove buttons, which are always in the tab order (spec). A
//   thumbnail shows the picture of its file: an `img` with a `data:` URL of its bytes.
// - Error line: the exact text of the line (spec, "Paste rules", "Send"), in the main region, under
//   the composer box. Its × is a button named exactly "Close" (mockup) in the smallest element that
//   holds the line.
// - Transcript: the thumbnails of a `user` entry are in the log "Transcript", above its text. Each is
//   an `img` with `alt="Image <n>"` (spec), or a button named exactly "Image <n>" (mockup) that holds
//   the `img`. It shows the picture of the sent bytes (a `data:` URL). A click opens a dialog named
//   exactly "Image <n>" with the picture and a button "Close". Escape closes it.
// - Send: "Send" of the reply composer, "Start session" of the composer of a new session.
import { crc32, deflateSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import type { AcpMessage, ScenarioName } from '../../../simulated-agent/control'
import {
  DRAFT_IN_REPO_A,
  expectReady,
  expectInTranscript,
  folderPath,
  main,
  paramsOf,
  promptField,
  startImported,
  startSession,
  transcript,
  writeOldProfile,
  type ChatApp
} from '../s1/fixture'

export * from '../s1/fixture'
export { pathOfUri } from '../../m1-chat/s7/fixture'

/** The lines of the composer (spec, "Paste rules", "Send", "Error and empty states"). */
export const LINE = {
  types: 'Aether can add only PNG, JPEG, GIF and WebP images.',
  count: 'A message can have at most 10 images.',
  tooLarge: (name: string) => `${name} is larger than 10 MB.`,
  unsupported: 'This agent does not accept images.',
  invalid: (n: number) => `Image ${n} is not a valid PNG, JPEG, GIF or WebP image.`
} as const

/** The notice of a turn whose agent reported no image capability at its start (spec, "Send"). */
export const NOT_SENT = 'This agent does not accept images. The images were not sent.'

/** The title and the first message of the session of each test. */
export const SESSION = 'Fix the login page'

/** The reply of the first turn. */
export const FIRST_REPLY = 'Ready.'

/** One MB, as the spec defines it. */
export const MB = 1_048_576

// The images.

/** Draws a PNG of one color: a real image, so that a thumbnail can show it. */
export function drawPng(width: number, height: number, [red, green, blue]: readonly [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // color type: RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [red, green, blue]).flat())])
  const pixels = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

/** Two images that a test can tell apart: their bytes as base64. */
export const RED = drawPng(24, 16, [220, 40, 40]).toString('base64')
export const GREEN = drawPng(16, 24, [40, 170, 80]).toString('base64')

/** A file of a paste. `data` is base64. `size` makes a file of that many bytes that starts with the PNG signature. */
export interface PasteFile {
  name: string
  type: string
  data?: string
  size?: number
}

/** A pasted screenshot: Windows names it "image.png" (spec, "Paste rules"). */
export const pngFile = (data: string): PasteFile => ({ name: 'image.png', type: 'image/png', data })

/** An SVG file: an image type that Aether does not add. */
export const SVG_FILE: PasteFile = {
  name: 'drawing.svg',
  type: 'image/svg+xml',
  data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>').toString('base64')
}

/** The ACP image block of a PNG, as the agent must get it (spec, "Send"). */
export const imageBlock = (data: string) => ({ type: 'image', mimeType: 'image/png', data })

/**
 * Dispatches a synthetic paste on the text field "Prompt" of the main region, with the files and the
 * plain text in its `clipboardData`. Returns `defaultPrevented`. Fails with a setup error when the
 * event does not carry the files.
 */
export async function paste(page: Page, files: readonly PasteFile[], text?: string): Promise<boolean> {
  const field = promptField(page)
  await expect(field, 'Setup: the main region has no text field "Prompt" to paste into.').toBeVisible()
  const outcome = await field.evaluate(
    (element, input) => {
      // The test zone of the typecheck has no DOM types: the window objects come through `globalThis`.
      interface Transfer {
        items: { add(data: unknown, type?: string): unknown }
        files: { length: number }
      }
      interface PasteEvent {
        clipboardData: Transfer | null
        defaultPrevented: boolean
      }
      const win = globalThis as unknown as {
        DataTransfer: new () => Transfer
        File: new (parts: unknown[], name: string, options: { type: string }) => unknown
        ClipboardEvent: new (type: string, init: Record<string, unknown>) => PasteEvent
        atob(data: string): string
      }
      const transfer = new win.DataTransfer()
      for (const file of input.files) {
        let bytes: Uint8Array
        if (file.size !== undefined) {
          bytes = new Uint8Array(file.size)
          bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        } else {
          const binary = win.atob(file.data ?? '')
          bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
        }
        transfer.items.add(new win.File([bytes], file.name, { type: file.type }))
      }
      if (input.text !== null) transfer.items.add(input.text, 'text/plain')
      const event = new win.ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
      if (event.clipboardData === null) Object.defineProperty(event, 'clipboardData', { value: transfer })
      if (event.clipboardData?.files.length !== input.files.length) {
        return { ok: false as const, files: event.clipboardData?.files.length ?? -1 }
      }
      ;(element as unknown as { dispatchEvent(event: unknown): boolean }).dispatchEvent(event)
      return { ok: true as const, prevented: event.defaultPrevented }
    },
    { files: files.map((file) => ({ ...file })), text: text ?? null }
  )
  if (!outcome.ok) throw new Error(`Setup: the synthetic paste event carries ${outcome.files} files, not ${files.length}.`)
  return outcome.prevented
}

// The composer.

const field = (page: Page) => page.getByRole('textbox', { name: 'Prompt', exact: true })

/** The composer: the form of the main region that holds the text field "Prompt". */
export const composer = (page: Page) => main(page).locator('form').filter({ has: field(page) })

/** The remove buttons of the thumbnails of the composer: one for each thumbnail. */
export const thumbnails = (page: Page) => composer(page).getByRole('button', { name: /^Remove image \d+$/ })
export const removeButton = (page: Page, n: number) => composer(page).getByRole('button', { name: `Remove image ${n}`, exact: true })
export const composerImage = (page: Page, n: number) => composer(page).getByRole('img', { name: `Image ${n}`, exact: true })

/** Checks the number of thumbnails of the composer. */
export async function expectThumbnails(page: Page, count: number, message: string): Promise<void> {
  await expect(thumbnails(page), message).toHaveCount(count)
}

/** An error line of the composer, by its exact text. */
export const line = (page: Page, text: string) => main(page).getByText(text, { exact: true })

/** The × of an error line: the button "Close" of the smallest element that holds the line. */
export const lineClose = (page: Page, text: string) =>
  main(page)
    .locator('*')
    .filter({ has: page.getByText(text, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: 'Close', exact: true }) })
    .last()
    .getByRole('button', { name: 'Close', exact: true })

// The pictures.

/**
 * The bytes (base64) of the picture that an element shows: the element is an `img`, or holds one,
 * that loaded a `data:` URL. Null while it shows none.
 */
function pictureOf(locator: Locator): Promise<string | null> {
  return locator.evaluate((element) => {
    interface Img {
      tagName: string
      src: string
      complete: boolean
      naturalWidth: number
      querySelector(selector: string): Img | null
    }
    const node = element as unknown as Img
    const img = node.tagName === 'IMG' ? node : node.querySelector('img')
    if (!img || !img.complete || img.naturalWidth === 0) return null
    const match = /^data:image\/[a-z+.-]+;base64,(.*)$/s.exec(img.src)
    return match ? match[1]! : null
  })
}

/** Checks that the element shows the picture of `data` (base64): an `img` that loaded it as a `data:` URL. */
export async function expectPicture(locator: Locator, data: string, message: string): Promise<void> {
  const expected = Buffer.from(data, 'base64')
  await expect
    .poll(
      async () => {
        if ((await locator.count()) === 0) return false
        const shown = await pictureOf(locator.first())
        return shown !== null && Buffer.from(shown, 'base64').equals(expected)
      },
      { message }
    )
    .toBe(true)
}

/** A thumbnail of a `user` entry in the transcript: the button "Image <n>", or the `img` with that `alt`. */
export const sentImage = (page: Page, n: number) =>
  transcript(page)
    .getByRole('button', { name: `Image ${n}`, exact: true })
    .or(transcript(page).getByAltText(`Image ${n}`, { exact: true }))
    .first()

/** The text of the entry of the transcript that holds the element: the child of the log around it. */
export function entryTextOf(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    interface Node {
      parentElement: Node | null
      getAttribute(name: string): string | null
      innerText: string
    }
    let node = element as unknown as Node
    while (node.parentElement && node.parentElement.getAttribute('role') !== 'log') node = node.parentElement
    return node.innerText.trim()
  })
}

/** The image dialog. */
export const imageDialog = (page: Page, n: number) => page.getByRole('dialog', { name: `Image ${n}`, exact: true })

// The prompts that reach the agent.

/** One block of a `session/prompt`. */
export interface Block {
  type?: unknown
  text?: unknown
  mimeType?: unknown
  data?: unknown
  uri?: unknown
}

/** The blocks of a `session/prompt`. */
export function blocksOf(message: AcpMessage | undefined): Block[] {
  const prompt = paramsOf(message).prompt
  return Array.isArray(prompt) ? (prompt as Block[]) : []
}

/** Each `session/prompt` that the agents received so far, in order. */
export const prompts = (chat: ChatApp) => chat.control.received('session/prompt')

/** Waits until the agents got `count` prompts, and returns the last one. */
export async function expectPrompts(chat: ChatApp, count: number, message: string): Promise<AcpMessage> {
  await expect.poll(() => prompts(chat).length, { message }).toBe(count)
  return prompts(chat).at(-1)!
}

// The sessions.

/**
 * Starts the app on one draft and starts the session `SESSION` with the scenario `name`, then waits
 * for the reply `FIRST_REPLY` and the ready composer. The agent process then runs.
 */
export async function startRunning(chat: ChatApp, name: ScenarioName, check: string): Promise<Page> {
  await chat.control.scenario(name, name === 'image-next-step' ? {} : { chunks: [FIRST_REPLY] })
  await writeOldProfile(chat, [DRAFT_IN_REPO_A])
  const page = await startImported(chat)
  await startSession(page, SESSION, check)
  if (name !== 'image-next-step') await expectInTranscript(page, FIRST_REPLY, `${check}: the first turn of the session gets no reply "${FIRST_REPLY}".`)
  await expectReady(page, check)
  return page
}

/**
 * Writes the old `workspace.json` of version 4 with the profile "Personal" and one draft in `repo-a`
 * with a file attachment `notes.txt` (a fake file in `repo-a`). Returns the path of the file.
 */
export async function writeDraftWithFile(chat: ChatApp, prompt: string): Promise<string> {
  for (const folder of ['repo-a', 'repo-b'] as const) await mkdir(folderPath(chat, folder), { recursive: true })
  const file = join(folderPath(chat, 'repo-a'), 'notes.txt')
  await writeFile(file, 'Fake notes for the test.\n')
  const profile = {
    version: 4,
    accounts: [{ id: 'personal', label: 'Personal', github: null }],
    currentAccountId: 'personal',
    projects: [],
    workItems: [],
    sessions: [
      {
        id: 'session-1',
        accountId: 'personal',
        title: prompt,
        prompt,
        settings: {
          folder: folderPath(chat, 'repo-a'),
          mode: 'interactive',
          permissions: 'ask',
          model: 'default',
          checkout: 'folder',
          attachments: [{ kind: 'file', ref: file, label: 'notes.txt' }]
        },
        createdAt: '2026-01-01T00:00:00.000Z'
      }
    ]
  }
  await writeFile(join(chat.dataDir, 'workspace.json'), JSON.stringify(profile, null, 2))
  return file
}
