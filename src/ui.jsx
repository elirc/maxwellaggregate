import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useId,
} from 'react'
import {
  X,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRightLeft,
  Minus,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Download,
  PackageOpen,
  ChevronLeft,
} from 'lucide-react'
import { displayDate, num, money, today } from './ledger'
export const Context = createContext(null)
export const useApp = () => useContext(Context)
export const weight = (g) => num(g / 1000) + ' kg'
export const quantity = (t) =>
  num(t.units / 1000) + ' ' + (t.unit === 'bags' ? 'bags × ' + t.bag + ' kg' : t.unit)
export const matches = (query, ...fields) =>
  fields.join(' ').toLowerCase().includes(query.trim().toLowerCase())
export const partners = { Purchase: 'Supplier', Sale: 'Buyer' }
export function download(name, content, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'CropLedger-' + name + '-' + today() + (type === 'text/csv' ? '.csv' : '.json')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
export function Export({ name, rows }) {
  function csv() {
    const cell = (v) => {
      const s = String(v ?? '')
      return (
        '"' +
        (/^[\s]*[=+@-]/.test(s) && typeof v !== 'number' ? "'" : '') +
        s.replaceAll('"', '""') +
        '"'
      )
    }
    download(
      name,
      '\uFEFF' +
        [Object.keys(rows[0]), ...rows.map((x) => Object.values(x))]
          .map((r) => r.map(cell).join(','))
          .join('\r\n'),
      'text/csv',
    )
  }
  return (
    <button className="btn" disabled={!rows.length} onClick={csv}>
      <Download />
      Export CSV
    </button>
  )
}
export const tradeExport = (rows) =>
  rows.map((r) => ({
    ID: r.ref,
    Date: r.date,
    Type: r.type,
    Product: r.item.name,
    Warehouse: r.location.name,
    Destination: r.destination?.name,
    Partner: r.person?.name,
    Quantity: r.units / 1000,
    Unit: r.unit,
    'Weight (kg)': r.qty / 1000,
    'Price (NGN)': r.rate / 100,
    'Total (NGN)': r.value / 100,
    'Transport (NGN)': r.fee / 100,
    'Paid (NGN)': r.paid / 100,
    'Due (NGN)': r.due / 100,
    'FIFO cost (NGN)': r.cost / 100,
    'Gross profit (NGN)': r.profit / 100,
    Sources: r.sources
      .map((l) => l.source.ref + ' ' + l.source.person.name + ' ' + weight(l.qty))
      .join(' / '),
    Notes: r.note,
  }))
export function Select({ options, placeholder, ...rest }) {
  return (
    <span className="select">
      <select {...rest}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((x) => (
          <option value={x.id ?? x} key={x.id ?? x}>
            {x.name ?? x}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  )
}
export function Filter({ value, onChange, placeholder }) {
  return (
    <div className="filter">
      <Search size={17} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  )
}
// Fields that count as unsaved input: anything inside a <form>, except search boxes and opt-outs.
const guarded = (el) =>
  el?.closest?.('form') && el.type !== 'search' && !el.closest('[data-noguard]')
// Dialog shell. Edits to form fields inside it are tracked, and closing (X, Esc, backdrop, Cancel)
// asks "Discard changes?" inline instead of silently dropping input. Children see a guarded close().
// The app routes other ways of leaving (opening another dialog, Back, Undo) through the same prompt
// via app.guard, and the browser warns before unloading the page while input is unsaved.
// Initial focus: [data-autofocus], else the first form field (fine pointers only), else the dialog.
const firstField =
  'form :is(input:not([type=hidden]):not([hidden]):not([type=file]), select, textarea):not(:disabled)'
export function Modal({ title, children, wide = false }) {
  const app = useApp()
  const { close, error, version, busy, reload } = app
  const ref = useRef(),
    section = useRef(),
    keep = useRef(),
    toasts = useRef(),
    titleId = useId()
  // Forms with unsaved edits. A form that is removed (e.g. a cancelled payment form) or reset no
  // longer counts, so only input that would really be lost triggers the prompt.
  const edited = useRef(new Set()),
    [asking, ask] = useState(false),
    // What Discard does (default: close), and the control to refocus when the user keeps editing.
    pending = useRef(null),
    trigger = useRef(null),
    wasAsking = useRef(false)
  const dirty = () => [...edited.current].some((f) => f.isConnected)
  function prompt(action) {
    const active = document.activeElement
    if (ref.current?.contains(active) && !active.closest('.discard')) trigger.current = active
    pending.current = action || null
    ask(true)
  }
  function keepEditing() {
    pending.current = null
    ask(false)
  }
  function discard() {
    const action = pending.current
    pending.current = null
    if (action) action()
    else close()
  }
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const fine = !matchMedia('(pointer: coarse)').matches
    const target = dialog.querySelector('[data-autofocus]') || (fine && dialog.querySelector(firstField))
    ;(target || section.current).focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  // Layout effects so the guard and toast host are in place before any event can reach them.
  useLayoutEffect(() => {
    const host = toasts.current
    const check = {
      // Returns true when it asked "Discard changes?"; Discard then runs action.
      ask: (action) => {
        if (!dirty()) return false
        prompt(action)
        return true
      },
      // A successful save commits the input right away, before a follow-up open() is checked.
      commit: () => edited.current.clear(),
    }
    app.setToastHost?.(host)
    if (app.guard) app.guard.current = check
    return () => {
      if (app.guard?.current === check) app.guard.current = null
      app.setToastHost?.((h) => (h === host ? null : h))
    }
  }, [])
  useEffect(() => {
    const warn = (e) => {
      if (!dirty()) return
      e.preventDefault()
      e.returnValue = ''
    }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])
  useEffect(() => {
    if (error) ref.current?.querySelector('.error')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  // A successful save (version changes) commits the edits, e.g. a payment saved with keepOpen.
  useEffect(() => {
    edited.current.clear()
    pending.current = null
    ask(false)
  }, [version])
  useEffect(() => {
    if (asking) {
      keep.current?.focus()
      keep.current?.scrollIntoView({ block: 'nearest' })
    } else if (wasAsking.current && ref.current?.open) {
      // The prompt (and the focused button in it) is gone: go back to where the user was.
      const back = trigger.current
      const target =
        (back?.isConnected && ref.current.contains(back) && back) ||
        ref.current.querySelector(firstField) ||
        section.current
      target.focus({ preventScroll: true })
    }
    if (!asking) trigger.current = null
    wasAsking.current = asking
  }, [asking])
  function request() {
    if (busy) return
    if (dirty()) prompt()
    else close()
  }
  function track(e) {
    if (guarded(e.target)) edited.current.add(e.target.closest('form'))
  }
  return (
    <dialog
      aria-labelledby={titleId}
      className={wide ? 'wide' : ''}
      ref={ref}
      onInput={track}
      onChange={track}
      onReset={(e) => edited.current.delete(e.target)}
      onCancel={(e) => {
        e.preventDefault()
        if (asking) keepEditing()
        else request()
      }}
      onClose={() => {
        // The browser can force-close a dialog (e.g. repeated Esc); keep React state in step.
        if (!ref.current?.isConnected) return
        if (dirty()) {
          ref.current.showModal()
          // An Esc that force-closed the dialog while the prompt was up means "keep editing".
          if (asking) keepEditing()
          else prompt(pending.current)
        } else close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) request()
      }}
    >
      <section ref={section} tabIndex={-1}>
        <div className="modalHead">
          <h2 id={titleId}>{title}</h2>
          <button className="icon" aria-label="Close" onClick={request}>
            <X />
          </button>
        </div>
        <Context.Provider value={{ ...app, close: request }}>{children}</Context.Provider>
        {asking && (
          <div className="confirm discard" role="alertdialog" aria-label="Discard changes?">
            <p>
              <strong>Discard changes?</strong> The information you entered in this form has not been
              saved.
            </p>
            <div className="actions">
              <button ref={keep} className="btn" onClick={keepEditing}>
                Keep editing
              </button>
              <button className="btn danger" onClick={discard}>
                Discard
              </button>
            </div>
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            {/another tab/.test(error) && reload && (
              <button
                className="btn"
                onClick={async () => {
                  if (await reload()) close()
                }}
              >
                Reload latest records
              </button>
            )}
          </div>
        )}
      </section>
      {/* Toasts shown while this dialog is open render here: the page behind a modal is inert. */}
      <div className="toasts" role="status" aria-live="polite" ref={toasts} />
    </dialog>
  )
}
export function Submit({ label, children }) {
  const { close, busy } = useApp()
  return (
    <div className="actions end">
      {children}
      <button type="button" className="btn" onClick={close}>
        Cancel
      </button>
      <button className="btn primary" disabled={busy}>
        {busy ? 'Saving…' : label}
      </button>
    </div>
  )
}
export function NewTrade({ type, ...opts }) {
  const { open } = useApp()
  return (
    <button
      className={'btn ' + (type === 'Purchase' ? 'primary' : '')}
      onClick={() => open('trade', { type, ...opts })}
    >
      <Plus />
      Record {type.toLowerCase()}
    </button>
  )
}
export function Empty({ children = 'No matching records', action, Icon = PackageOpen }) {
  return (
    <div className="empty">
      <i>
        <Icon size={24} />
      </i>
      <span>{children}</span>
      {action}
    </div>
  )
}
export function Status({ status }) {
  return <span className={'badge ' + status.split(' ')[0]}>{status}</span>
}
export function Kind({ type }) {
  const Icon = { Sale: ArrowUpRight, Purchase: ArrowDownLeft, Transfer: ArrowRightLeft, Loss: Minus }[
    type
  ]
  return (
    <span className={'kind ' + type}>
      <i>
        <Icon size={16} />
      </i>
      {type}
    </span>
  )
}
export function Transactions({ rows, short = false }) {
  const { open } = useApp()
  const [p, set] = useState(0)
  const page = Math.min(p, Math.max(0, Math.ceil(rows.length / 12) - 1))
  if (!rows.length)
    return (
      <Empty
        action={
          short && (
            <button className="btn primary" onClick={() => open('trade', { type: 'Purchase' })}>
              <Plus />
              Record purchase
            </button>
          )
        }
      >
        {short ? 'Record a purchase to start tracking stock.' : 'No transactions found'}
      </Empty>
    )
  return (
    <>
      <div className="scroll">
        <table className="txTable">
          <thead>
            <tr>
              <th>Type</th>
              <th>Product</th>
              <th>Supplier / Buyer</th>
              <th>Quantity</th>
              <th>Amount</th>
              <th>Date</th>
              <th>Status</th>
              <th>
                <span className="sr">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(short ? rows.slice(0, 5) : rows.slice(page * 12, page * 12 + 12)).map((r) => {
              // Transfers have no partner: show the route, from → to.
              const party =
                r.person?.name ||
                (r.destination ? r.location.name + ' → ' + r.destination.name : r.location.name)
              const status = r.value ? r.status : 'Recorded'
              return (
                <tr key={r.id} onClick={() => open('detail', { row: r })}>
                  <td className="tType">
                    <button
                      className="plain"
                      aria-label={'Open ' + r.type.toLowerCase() + ' ' + r.ref + ', ' + r.item.name}
                    >
                      <Kind type={r.type} />
                    </button>
                  </td>
                  <td className="tProduct">
                    <strong>{r.item.name}</strong>
                    <small className="mOnly">
                      {r.type} · {party}
                      <br />
                      {quantity(r)} · {displayDate(r.date)}
                    </small>
                  </td>
                  <td className="mHide">{party}</td>
                  <td className="mHide">{quantity(r)}</td>
                  <td className="tAmount">
                    <strong>{r.value ? money(r.value) : '—'}</strong>
                    <span className="mOnly">
                      <Status status={status} />
                    </span>
                  </td>
                  <td className="mHide">{displayDate(r.date)}</td>
                  <td className="mHide">
                    <Status status={status} />
                  </td>
                  <td className="mHide">
                    <ChevronRight size={16} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!short && rows.length > 12 && (
        <div className="pagination">
          {page * 12 + 1}–{Math.min(rows.length, (page + 1) * 12)} of {rows.length}
          <button className="icon" aria-label="Previous" disabled={!page} onClick={() => set(page - 1)}>
            <ChevronLeft />
          </button>
          <button
            aria-label="Next"
            className="icon"
            disabled={page * 12 + 12 >= rows.length}
            onClick={() => set(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  )
}
export function Summary({ items }) {
  return (
    <div className="summary">
      {items.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
