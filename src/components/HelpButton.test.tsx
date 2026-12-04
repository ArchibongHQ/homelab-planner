// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import HelpButton from './HelpButton.tsx'

let root: Root | null = null
let container: HTMLDivElement | null = null

function renderButton(helpId = 'app:ghost', itemName = 'Ghost') {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(<HelpButton helpId={helpId} itemName={itemName} />)
  })
  return container.querySelector('button')
}

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function pressEscape() {
  act(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
  })
}

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  root = null
  container?.remove()
  container = null
  document.body.innerHTML = ''
})

describe('HelpButton', () => {
  it('renders a "?" button naming the item', () => {
    const button = renderButton()
    expect(button?.textContent).toBe('?')
    expect(button?.getAttribute('aria-label')).toBe('About Ghost')
    expect(button?.getAttribute('aria-haspopup')).toBe('dialog')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('opens a dialog with what / used-for / rationale on click', () => {
    const button = renderButton()
    click(button!)
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(dialog?.textContent).toContain('Ghost')
    expect(dialog?.textContent).toContain('What it is')
    expect(dialog?.textContent).toContain('What it is used for')
    expect(dialog?.textContent).toContain('Why this one')
    expect(dialog?.textContent).toContain('publishing platform')
  })

  it('moves focus into the dialog on open and back to the button on Escape', () => {
    const button = renderButton()
    button?.focus()
    click(button!)
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null
    expect(document.activeElement).toBe(dialog)
    pressEscape()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('closes from the close button', () => {
    const button = renderButton()
    click(button!)
    const close = document.querySelector('[aria-label="Close help"]') as HTMLElement | null
    expect(close).not.toBeNull()
    click(close!)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('closes when the overlay is clicked', () => {
    const button = renderButton()
    click(button!)
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null
    const overlay = dialog?.parentElement as HTMLElement | null
    expect(overlay).not.toBeNull()
    click(overlay!)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('renders nothing for an unknown help id', () => {
    const button = renderButton('app:no-such-app', 'No Such App')
    expect(button).toBeNull()
  })

  it('clicking "?" inside a <label> opens help without toggling the checkbox', () => {
    // The app picker renders each "?" inside the row's <label>. A click on
    // the button must not reach the label's activation behaviour.
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root?.render(
        <label>
          <input type="checkbox" />
          <HelpButton helpId="app:ghost" itemName="Ghost" />
        </label>,
      )
    })
    const checkbox = container?.querySelector('input[type="checkbox"]') as HTMLInputElement | null
    const button = container?.querySelector('button')
    expect(checkbox?.checked).toBe(false)
    click(button!)
    expect(checkbox?.checked).toBe(false)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('Shift+Tab from the initially focused dialog wraps to the last focusable element', () => {
    const button = renderButton()
    click(button!)
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null
    expect(document.activeElement).toBe(dialog)
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
      )
    })
    const close = document.querySelector('[aria-label="Close help"]')
    expect(document.activeElement).toBe(close)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('Tab from the initially focused dialog moves to the first focusable element', () => {
    const button = renderButton()
    click(button!)
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      )
    })
    const close = document.querySelector('[aria-label="Close help"]')
    expect(document.activeElement).toBe(close)
  })

  it('locks body scroll while open and restores it on close', () => {
    const button = renderButton()
    click(button!)
    expect(document.body.style.overflow).toBe('hidden')
    pressEscape()
    expect(document.body.style.overflow).toBe('')
  })
})
