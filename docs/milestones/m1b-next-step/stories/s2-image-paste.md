# S2 Image paste: story spec

Status: approved by the user on 2026-11-28 ("Approve"), with the recommended open choices (1 A, 2 A, 3 A, 4 A) and a budget of 15. Design review run 1: FAIL (3 serious, 9 minor). Run 2: FAIL (1 serious, 5 minor). This version has the fixes of both. The user asked for it in the hand test of m1b on 2026-11-28: "I'm not able to past an image on aether composer the same way I'm able to do it on claude". Then: "Image paste should run now like the next step inside m1b".

- Milestone: m1b-next-step. Brief: `../brief.md`.
- Mockup: [s2-image-paste.mockup.html](s2-image-paste.mockup.html).
- Model of the behavior: the composer of the Claude desktop app. A pasted screenshot shows as a thumbnail in the composer and goes to Claude with the message.
- Depends on: S1 (merged, `dd8c86a`), and the fix of hand test finding 1 (`1eba7b3`). S2 builds on the milestone head.

## Facts from the probe

A live probe on 2026-11-28 checked `claude-agent-acp` 0.112.0 with Claude Code 2.1.331. Scripts: `probe4.mjs` and `probe6.mjs` in the scratchpad of the coordinator, outside the repository.

| Fact | Evidence |
|---|---|
| The adapter reports `promptCapabilities: { image: true, embeddedContext: true }`. | `initialize` result. |
| An ACP `image` block (`{ type: 'image', mimeType, data }`, base64) in `session/prompt` reaches Claude as an image. The adapter converts it to an Anthropic `image` block with a `base64` source (`prompt-to-claude.js` 78-98). | A 64×64 green PNG: Claude answered "Green". No tool call, no permission request. |
| A screenshot-sized image works. | 1920×1080 PNG, 43 KB: Claude described the stripes. |
| A large image works. Claude Code resizes it. | 1600×1600 noise PNG, 7.7 MB: Claude described it, 5.5 s. |
| A resume in a new process keeps the image in the conversation. | `session/resume` of the 1920×1080 session: Claude described the image again. |
| The adapter sends a `user_message_chunk` with image content only when it replays history (`session/load`, `sdk-to-acp.js` 207-216). A resume replays nothing. | Probe output; adapter source. |

## Behavior

### Flow

1. The user copies an image, for example with Win+Shift+S, and presses Ctrl+V in a composer: the reply composer of a session or the composer of a new session.
2. The composer reads the image from the paste event (`clipboardData`). It adds a thumbnail above the text, in a row of thumbnails. The text does not change.
3. The user can paste more images, up to the limit, and can remove one with its × button.
4. The user sends. The images go with the message, after its text, as ACP `image` blocks.
5. The `user` entry of the transcript shows the thumbnails above the text. A click on a thumbnail opens the image at full size in a dialog.

### Paste rules

- The composer listens to the paste in the capture phase on the composer box (`onPasteCapture`), not on the text area. So the handler runs before a handler inside the box, and the same handler works with the M2 editor (`ComposerEditor`, Lexical) after the M2 sync.
- It reads `event.clipboardData.files` and `event.clipboardData.items` only. It never reads the system clipboard (Electron `clipboard`, `navigator.clipboard`). So tests can send a synthetic paste event, and a test never changes the clipboard of the user.
- When the clipboard has plain text (`text/plain` with characters other than white space), the paste is a normal text paste. No image is added, also when the clipboard has an image too. Reason: Word, Excel and browsers put a picture of copied text next to the text.
- When the clipboard has no plain text and one or more image files, the composer prevents the default paste and adds each image as a thumbnail.
- An image is a file with the type `image/png`, `image/jpeg`, `image/gif` or `image/webp`. A paste with only files of other types (for example SVG or PDF) adds nothing and shows the line "Aether can add only PNG, JPEG, GIF and WebP images." under the box.
- MB means 1,048,576 bytes, here and in the contract.
- Each image: at most 10 MB. A larger one is not added. The line says "<name> is larger than 10 MB." The name of a pasted screenshot is "image.png".
- All images of one message: at most 20 MB together. An image that goes past the total is not added. The line says "The images of a message can have at most 20 MB together."
- At most 10 images in one message. A paste past the limit adds the images up to the limit. The line says "A message can have at most 10 images."
- The line goes away at the next paste, the next send or a click on its own ×.

### The composer with images

- Thumbnails: data URLs (`FileReader.readAsDataURL`). The CSP allows `img-src 'self' data:` only, so the composer never uses `blob:` URLs.
- Thumbnails: 56 px squares, rounded like the composer chips, `object-fit: cover`. Each has an × button at the top right, name "Remove image <n>". Hover or focus shows it; it is always in the tab order.
- The thumbnail row sits inside the composer box, above the text, like the desktop app. It wraps to more rows.
- Send is ready when the text is not empty, or when there is at least one image (reply composer only, see "Image-only message"). The rules of today for a running turn and for open cards stay.
- The composer is "empty" for Ctrl+Enter (S1, "Keys") only when the text is white space and there are no images. With images, Ctrl+Enter does what Enter does today with text: it sends.
- A click on a button of a next-step card sends the label only. The images stay in the composer.
- The images live where the composer text lives (the state of `SessionPage` for the reply composer, of `SessionComposer` for a new session). They are not saved before the send. Like the text, they go away when the window of the session closes or Aether quits.

### Image-only message

- In the reply composer, a message can have images and no text. The `user` entry then has only thumbnails.
- A draft session uses the reply composer for its first message. When that first message has no text but the session has URL attachments, the text for the agent is the references text of today (`textForAgent`, `session.ts`). "When there is text" (see "Send") means: when that text for the agent is not empty.
- In the composer of a new session, text is still needed: `sessions.create` makes the title from the first line of the prompt. Send stays disabled with images and no text.

### Send

- The renderer sends the images in `sessions.send-message` as `images: [{ mimeType, data }]`, with `data` in base64. The renderer reads the bytes of the paste file with `FileReader`.
- The main process checks each image again (see "Checks in the main process"), saves the images and the `user` entry in one transaction (a new store method, see "Session slice"), and sends the prompt.
- The prompt of the agent: the text block (when there is text), then the links of the first message (as today), then one `image` block for each image, in the order of the thumbnails.
- An agent that does not report `promptCapabilities.image` cannot take images. The capability is known only after `initialize`, so there are two cases:
  - A live process that did not report the capability: `send-message` refuses at once, in its synchronous part, with the new error `images-unsupported`: "This agent does not accept images." It saves no entry. The composer keeps the text and the images.
  - No live process (the first send, a send after a restart or after an idle release): `send-message` accepts and saves the entry with its images, as for any message. When the process has started and the capability is missing, the turn sends the prompt without the image blocks: the text, and on the first message the links and the references, as today. It adds a notice entry with the tone of an error and the code `images-unsupported`: "This agent does not accept images. The images were not sent." The images stay in the saved entry. So the first message keeps its links and references, and the user does not need to send it again.
- For a new session, `App.tsx` creates the session first, then sends. When the send refuses, the draft keeps its prompt (as today), and the images are lost. The problem line says the reason and "The images were not sent." Accepted gap: the draft does not save images.

### Checks in the main process

- The contract checks: at most 10 images; `mimeType` is one of the 4 types; `data` is base64; a refine computes the decoded length (`length × 3 / 4` minus the `=` padding) and refuses more than 10 MB for one image or more than 20 MB for all images.
- The contract refuses `images` together with `nextStep`: a card button sends the label only.
- The handler decodes the bytes and checks the magic bytes: PNG `89 50 4E 47 0D 0A 1A 0A`, JPEG `FF D8 FF`, GIF `GIF87a` or `GIF89a`, WebP `RIFF....WEBP`. The type of the bytes must be the `mimeType`. Else it refuses with the new error `invalid-image`: "Image <n> is not a valid PNG, JPEG, GIF or WebP image." It saves nothing.
- The bytes are never a path. The renderer never names a file.

### In the transcript

- The `user` entry shows the thumbnails above the text: 96 px high, width by the ratio of the image, at most 240 px wide, in a row that wraps. The text keeps its style of today.
- The thumbnails load through the new contract `sessions.image`. The renderer gets a data URL. Each thumbnail has `alt="Image <n>"`.
- A click on a thumbnail, or Enter on it, opens a dialog "Image <n>" with the image at full size (fit to the window, at most its own size) and a "Close" button. Escape closes it.
- An image that cannot load (a missing row) shows a gray square with the text "Image not available".

### Restart, resume, delete

- After a restart of Aether, the `user` entry shows its thumbnails from the database.
- On resume, the agent has the images in its own conversation (probe). Aether sends nothing again.
- On `session/load` (an agent without resume), the adapter replays `user_message_chunk` updates with images. `translateUpdate` (`providers/acp/acp-agents.ts`) returns null for a user chunk today (the transcript comes from the database). S2 keeps that, and adds a unit test for a `user_message_chunk` with image content.
- An `agent_message_chunk` with image content (Claude never sends one today) gives null too (`textOf` returns null). Unit test.
- Delete session deletes the images with the entries (`ON DELETE CASCADE`).

### Checks

| ID | Given | When | Then | Kind |
|---|---|---|---|---|
| P1 | A running session, empty reply composer | A paste event with one PNG file and no text | One thumbnail shows in the composer. The text is unchanged. | Acceptance |
| P2 | P1 | The user types "What is this?" and sends | The agent gets a prompt with the text block and one `image` block with the bytes and `image/png`. The `user` entry shows the thumbnail above the text. | Acceptance (the simulated agent records the prompt) |
| P3 | A paste event with plain text and a PNG file | The paste | No thumbnail. The handler does not prevent the default (`defaultPrevented` is false), so the browser pastes the text. | Acceptance |
| P4 | A paste event with one SVG file | The paste | No thumbnail. The line "Aether can add only PNG, JPEG, GIF and WebP images." | Acceptance |
| P5 | 9 thumbnails | A paste with 2 PNG files | 10 thumbnails. The line "A message can have at most 10 images." | Acceptance |
| P6 | Two thumbnails | A click on "Remove image 1" | One thumbnail, the second image. | Acceptance |
| P7 | One thumbnail and no text, reply composer | Send | The prompt has only the `image` block. The `user` entry shows only the thumbnail. | Acceptance |
| P8 | One thumbnail and no text, composer of a new session | — | Send is disabled. | Acceptance |
| P9 | P2 | Aether restarts | The `user` entry shows the thumbnail. A click opens the dialog "Image 1"; Escape closes it. | Acceptance |
| P10a | A running session of an agent without `promptCapabilities.image`, one thumbnail | Send | The line "This agent does not accept images." No `user` entry. The composer keeps the text and the thumbnail. | Acceptance |
| P10b | A draft session of an agent without `promptCapabilities.image` (no process), with a file attachment, one thumbnail and "Hi" | Send | The `user` entry shows the thumbnail and "Hi". The agent gets one `session/prompt` with the text "Hi" and the link of the attachment, and no `image` block. The notice "This agent does not accept images. The images were not sent." | Acceptance |
| P11 | An open next-step card (S1), one thumbnail, no text | Ctrl+Enter | The image is sent as a message. The card closes as `replaced`. | Acceptance |
| P12 | An open next-step card, one thumbnail | A click on a card button | The label is sent without the image. The thumbnail stays. | Acceptance |
| P13 | A send with `mimeType: 'image/png'` and JPEG bytes, or bytes that are no image | The call | `invalid-image`. Nothing is saved. | Unit |
| P14 | A send with 11 images, or an image of 10,485,761 bytes, or images of 20,971,521 bytes together, or the type `image/svg+xml`, or `images` with `nextStep` | The contract | The contract refuses it. An image of exactly 10,485,760 bytes passes. | Unit (contract cases) |
| P15 | A session with images | Delete session | No image row of the session is left. | Unit |
| P16 | A `user_message_chunk` or an `agent_message_chunk` with image content | `translateUpdate` | Null: no entry, no text. | Unit |
| P17 | Each start path of the first message with images and links | The prompt | Order: text, links, images. | Unit |
| P18 | `sessions.image` for an unknown image ID | The call | `unknown-image`. | Unit |
| P19 | A paste of a PNG of 10,485,761 bytes | The paste | No thumbnail. The line "image.png is larger than 10 MB." | Acceptance |
| P20 | One thumbnail; the main process refuses the bytes (a file that says PNG and has other bytes) | Send | The line "Image 1 is not a valid PNG, JPEG, GIF or WebP image." The composer keeps everything. | Acceptance |
| P21 | A `user` entry whose image row is missing | The transcript shows it | A gray square with "Image not available". | Unit (renderer helper) |
| P22 | The composer of a new session, "Look" and one thumbnail | Send | The session window opens. The `user` entry shows the thumbnail and "Look". The agent gets the text and the image. | Acceptance |
| P23 | The composer of a new session; `sessions.create` passes and the first send refuses | Send | The problem line has the reason and "The images were not sent." | Unit (a pure helper `problemOfFirstSend(sent, imageCount)` in `src/renderer/src/first-send.ts`, which `startSession` in `App.tsx` calls) |
| P24 | An error line under the box | The next paste, a send, or a click on its × | The line goes away. | Acceptance |

- Live check (validator): with real Claude in Aether, paste a screenshot, ask "What is in this image?", and read a reply that describes it.

### Locked tests

- The simulated agent files are locked (`tests/locks.json`). The test author changes them as needed, not the builder.
- The simulated agent reports `promptCapabilities.image` only in the new scenarios that need it. Every scenario of today keeps its capabilities. P10a and P10b use the default scenario, which has no `promptCapabilities` (`DEFAULT_CAPABILITIES`, `agent.mjs`).
- It already reports each `session/prompt` with its `params.prompt` on the control pipe (`agent.mjs`), so P2, P7, P10b and P22 read the blocks without a change to the simulated agent. The S1 fixture (`tests/acceptance/m1b-next-step/s1/fixture.ts`, locked) reads text blocks only (`promptTextOf`). S2 gets its own fixture (`tests/acceptance/m1b-next-step/s2/fixture.ts`) with a reader of image blocks.
- `scenario.agentCapabilities` replaces the default capabilities (`agent.mjs`). Each new image scenario repeats `sessionCapabilities.resume` and `additionalDirectories` of the default, so P9 resumes as today.
- The locked S1 file `keys.spec.ts` defines "empty composer" by the text. S2 adds "and no images". The S1 tests have no images, so their meaning stays.
- Trailer: `Locked-Test-Change: m1b S2 image paste (image capability in new scenarios; meaning kept)`. A change of meaning goes to the user.

## Screens

See the mockup. It marks each change against the screen of S1.

- Composer with thumbnails: the row of 56 px thumbnails above the text, inside the box. The × of each thumbnail. The error line under the box, in the color of the S1 error line.
- `user` entry with images: thumbnails above the text, right-aligned like the text bubble.
- The image dialog: the `Modal` frame of `components/Dialogs.tsx`, the image, "Close".
- Narrow window (600 px): the thumbnails wrap; the dialog image fits the width.

## Data

Hot item: the saved format.

- New migration `007-entry-images.sql`:

  ```sql
  CREATE TABLE entry_images (
    id         TEXT PRIMARY KEY,
    entry_id   TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL,
    mime_type  TEXT NOT NULL,
    bytes      BLOB NOT NULL,
    UNIQUE (entry_id, position)
  ) STRICT;
  ```

  `entries` already cascades from `sessions`, so Delete session deletes the images.
- The `user` entry gets an optional field `images: [{ id, mimeType }]` (`z.array(...).min(1).max(10).optional()`). An entry without images keeps today's shape, so old rows parse.
- `sessions.open` and the event `entry-added` carry the entry with `images` (IDs only). The bytes come only from `sessions.image`.

## Interfaces

### Agent port (`src/building-blocks/agent.port.ts`)

- `prompt(text, links?, images?)`. `images: readonly PromptImage[]`, with `PromptImage = { mimeType: ImageType; data: string }` (base64). The port has no ACP type.
- `capabilities()` or an equal read after the start: `{ images: boolean }`. The provider sets it from `promptCapabilities.image`.

### ACP provider (`src/providers/acp/`)

- `prompt` adds one `{ type: 'image', mimeType, data }` block for each image, after the text and the links. With no text, it sends no empty text block.
- It reads `promptCapabilities.image` from `initialize`.
- `translateUpdate`: the unit tests of P16.

### Contracts

- `sessions.send-message`: `text` becomes `z.string().trim().max(200_000)`, and a refine needs text or at least one image. New optional `images`. New errors `images-unsupported` and `invalid-image`. New valid and invalid cases.
- New contract `sessions.image`: input `{ id }`, output `{ mimeType, data }` (base64), error `unknown-image`. The handler checks only that the image exists, the same rule as `sessions.open` (the session exists).
- No new folder IPC and no new preload method. Both go through the contract registry (architecture, IPC).

### Session slice

- `send-message.handler.ts`: decodes, checks the magic bytes, refuses `images-unsupported` for a live process without the capability, saves the entry and its images with the new store method, passes the images to `agent.prompt`. `drive` checks the capability after the start (P10b).
- `session.store.ts`: new method `insertEntryWithImages(entry, images)`, one transaction for the `entries` row and its `entry_images` rows. `Transcript.addEntry` gets an equal path for a `user` entry with images.
- New slice `image/` with the contract `sessions.image`.

### Renderer

- `ReplyComposer.tsx` and `SessionComposer.tsx`: the paste handler on the box, the thumbnail row, the error line. A shared component `ImageStrip` and a pure helper `pasted-images.ts` (the paste rules, unit-tested).
- `card-view.ts` `composerKey`: takes the image count.
- `Transcript.tsx`: the thumbnails of a `user` entry, the image dialog.
- `SessionPage.tsx`: holds the images with the text.

### Simulated agent (`tests/simulated-agent/`, locked)

- New scenarios with `promptCapabilities.image`. Changed by the test author.

## Terms

- "Image": a picture that the user pastes into a composer. Not an attachment: attachments are files and folders of the first message, as links (m1 S4).
- "Thumbnail": the small picture of an image in the composer or in the transcript.

## Error and empty states

| Case | What the user sees |
|---|---|
| A file type that is not an image of the 4 types | The line "Aether can add only PNG, JPEG, GIF and WebP images." |
| An image larger than 10 MB | The line "<name> is larger than 10 MB." |
| More than 10 images | The line "A message can have at most 10 images." |
| The agent does not accept images (live process) | The line "This agent does not accept images." The composer keeps everything. |
| The agent does not accept images (found at the start) | The message goes without the images. The notice "This agent does not accept images. The images were not sent." (code `images-unsupported`). |
| The images of one message pass 20 MB | The line "The images of a message can have at most 20 MB together." |
| The main process refuses the bytes | The line "Image <n> is not a valid PNG, JPEG, GIF or WebP image." The composer keeps everything. |
| A thumbnail of the transcript cannot load | A gray square with "Image not available". |
| The first send of a new session refuses | The problem line with the reason and "The images were not sent." |

## Files and dependencies

- New: `src/database/migrations/007-entry-images.sql`, `src/features/sessions/image/`, `src/renderer/src/pasted-images.ts`, `src/renderer/src/components/ImageStrip.tsx`, the image dialog.
- Changed: `agent.port.ts`, `providers/acp/acp-agents.ts`, `send-message/`, `entry.ts`, `transcript.store.ts`, `session.store.ts`, `app/contracts.ts`, `ReplyComposer.tsx`, `SessionComposer.tsx`, `SessionPage.tsx`, `Transcript.tsx`, `card-view.ts`, `App.tsx`, `docs/architecture.md`.
- No new library.

### Sync with M2 and M3

- M2 (`milestone/m2-slash-menu`) replaced the text area of the reply composer with `ComposerEditor` (Lexical). The M2 sync moves the paste handler, the thumbnail row and the `composerKey` image count into the M2 composer. The handler sits on the box, so it does not depend on the text area. Lexical has its own paste listener inside the box. The box handler is a capture-phase handler (`onPasteCapture`), so it runs first and prevents the default (and stops the event) only for an image paste. If the M2 sync uses a Lexical `PASTE_COMMAND` handler instead, it keeps the same rules. The M2 sync adds one paste check (P1 in the M2 composer).
- M3 plans migration `007-session-effort` (S5). M3 renumbers it to `008` when it syncs `main`. `orderMigrations` refuses a gap or a duplicate, so CI catches a miss.
- The locked simulated agent: the M2 sync test-author run (brief, budget) takes the S2 changes too.
- Hand tests: after a hand test of S2, the database of that data folder is at `user_version` 7. A build of M2 or M3 from before its sync refuses it as newer (M2) or takes it for its own `007-session-effort` (M3). M2 and M3 hand tests use their own fake data folder until they sync.

## Open choices

The advisor's recommendation is first. The user answers the hot ones in the design review.

### 1. Where the image bytes live (hot: saved format)

- A (recommended): a table `entry_images` in the database (migration 007). One transaction with the entry. Delete session cascades. No file path.
- B: files in the data folder (`images/<session>/<image>.<ext>`), with the IDs in the entry. No migration, but Delete session must delete the folder, and a crash can leave files without an entry.

### 2. Text and image in one paste

- A (recommended): text wins. No image.
- B: paste the text and add the image too.

### 3. Drag and drop of image files

- A (recommended): not in S2. Paste only, as the user asked. A later story can add drop on the same path.
- B: also in S2.

### 4. Limits

- A (recommended): 4 types, 10 MB each, 10 images and 20 MB together per message. Claude Code resized a 7.7 MB image (probe). The total cap keeps one send at about 27 MB of base64 through IPC and to the adapter.
- B: other numbers.

## Skim list

- The thumbnails are 56 px in the composer and 96 px high in the transcript.
- The image dialog uses `Modal` (`components/Dialogs.tsx`).
- The name of a pasted screenshot is "image.png" in the error line.
- `alt` texts are "Image <n>", by position.
