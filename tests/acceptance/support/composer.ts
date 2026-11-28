// The text field "Prompt" of a composer, read and written so that a test works for a `<textarea>` and
// for an editor with inline tokens (a contenteditable element with the role `textbox`).
//
// Story S1 of milestone m2-slash-menu replaces the text area of the reply composer with the approved
// token editor (spec `s1-slash-menu.md`, open choice 6; user decision 2026-11-28, "Adapt m1 tests").
// Playwright reads `toHaveValue` only from an input, a text area or a select, so the m1 tests read
// the text of "Prompt" with these helpers. The meaning of each check stays.
import { expect, type Locator } from '@playwright/test'

/**
 * The text of "Prompt": the value of a text area or an input, or the rendered text of an editor.
 * A no-break space counts as a space, and zero-width characters do not count. A line break at the
 * end does not count: an editor can end its rendered text with one.
 */
export async function promptText(field: Locator): Promise<string> {
  const text = await field.evaluate((element) => {
    const node = element as unknown as { tagName: string; value?: string; innerText: string }
    return node.tagName === 'TEXTAREA' || node.tagName === 'INPUT' ? (node.value ?? '') : node.innerText
  })
  return text.replaceAll(/[​﻿]/g, '').replaceAll(' ', ' ').replace(/[\r\n]+$/, '')
}

/** Checks the text of "Prompt", as `toHaveValue` does for a text area: it waits until the text is `expected`. */
export async function expectPromptText(field: Locator, expected: string, message?: string): Promise<void> {
  await expect.poll(() => promptText(field), message === undefined ? {} : { message }).toBe(expected)
}

/**
 * Writes a text in "Prompt" in place of its text, as `fill` does. A text area takes `fill`. An editor
 * takes `fill` for the first line, then Shift+Enter and the text of each next line, as a user types
 * a message of several lines.
 */
export async function fillPrompt(field: Locator, text: string): Promise<void> {
  const isTextArea = await field.evaluate((element) => {
    const name = (element as unknown as { tagName: string }).tagName
    return name === 'TEXTAREA' || name === 'INPUT'
  })
  if (isTextArea) {
    await field.fill(text)
    return
  }
  const [first = '', ...rest] = text.split('\n')
  await field.fill(first)
  for (const line of rest) {
    await field.press('Shift+Enter')
    if (line !== '') await field.page().keyboard.insertText(line)
  }
}

/**
 * Checks that the empty "Prompt" shows the placeholder: the attribute `placeholder` of a text area,
 * the attribute `aria-placeholder`, or a visible text in `scope` (the editor or the element next to
 * it) with exactly this text.
 */
export async function expectPlaceholder(field: Locator, scope: Locator, placeholder: string, message: string): Promise<void> {
  const shown = async () =>
    (await field.getAttribute('placeholder')) === placeholder ||
    (await field.getAttribute('aria-placeholder')) === placeholder ||
    (await scope.getByText(placeholder, { exact: true }).filter({ visible: true }).count()) > 0
  await expect.poll(shown, { message }).toBe(true)
}
