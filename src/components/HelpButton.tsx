import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getHelp } from '../lib/help.ts'

interface HelpButtonProps {
  /** Key into the help content (`node:<id>`, `app:<id>`, …). */
  helpId: string
  /** Item name, used in the button's accessible label and the dialog title. */
  itemName: string
}

/**
 * A small "?" button that opens a modal explaining one item: what it is,
 * what it is used for, and the rationale for it.
 *
 * The modal is portalled to document.body so it never sits inside a <label>
 * (clicking inside a label would toggle that label's checkbox). Focus moves
 * into the dialog on open and back to the "?" on close; Escape closes; a
 * light focus trap keeps Tab inside the dialog. On small screens the modal
 * is a full-width bottom sheet.
 */
export default function HelpButton({ helpId, itemName }: HelpButtonProps) {
  const content = getHelp(helpId)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Per-instance id: the same item can render in two places at once (e.g.
  // an app in the picker and in the verdict card), and two open modals must
  // not share a title id.
  const titleId = `help-title-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const button = buttonRef.current
    dialog?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      // Focus starts on the dialog container itself (tabIndex -1, excluded
      // from the focusable list), so Tab/Shift+Tab from there must wrap
      // explicitly — otherwise Shift+Tab escapes the modal.
      if (document.activeElement === dialog) {
        event.preventDefault()
        if (event.shiftKey) last.focus()
        else first.focus()
        return
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.body.style.overflow = previousOverflow
      // Focus goes back to the "?" that opened the modal.
      button?.focus()
    }
  }, [open])

  // No help text for this id: render nothing rather than a dead button.
  if (!content) return null

  const close = () => setOpen(false)

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          // Inside a <label> (app picker), stop the click reaching the label
          // so opening help never toggles the checkbox.
          e.preventDefault()
          e.stopPropagation()
          setOpen(true)
        }}
        aria-label={`About ${itemName}`}
        aria-haspopup="dialog"
        title={`About ${itemName}`}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 text-xs font-bold leading-none text-slate-500 hover:border-cyan-700 hover:text-cyan-700 dark:border-slate-600 dark:text-slate-400 dark:hover:border-cyan-400 dark:hover:text-cyan-300"
      >
        ?
      </button>
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4"
            onClick={close}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 text-slate-900 shadow-xl outline-none dark:bg-slate-900 dark:text-slate-100 sm:max-w-lg sm:rounded-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id={titleId} className="text-lg font-semibold">
                  {itemName}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close help"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 text-lg leading-none hover:border-cyan-700 hover:text-cyan-700 dark:border-slate-600 dark:hover:border-cyan-400 dark:hover:text-cyan-300"
                >
                  ×
                </button>
              </div>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="font-semibold">What it is</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-400">{content.what}</dd>
                </div>
                <div>
                  <dt className="font-semibold">What it is used for</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-400">{content.usedFor}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Why this one</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-400">{content.rationale}</dd>
                </div>
              </dl>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
