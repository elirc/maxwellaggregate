import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  LayoutDashboard,
  ShoppingCart,
  Warehouse,
  Users,
  Store,
  ChartNoAxesCombined,
  Settings as Cog,
  CircleHelp,
  PanelLeft,
  Search,
  Bell,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Check,
  ArrowRightLeft,
  ShoppingBag,
  Menu,
  CheckCircle2,
  Building2,
  ChevronsUpDown,
  CircleAlert,
  Undo2,
  RefreshCw,
  X,
  PackageX,
  HandCoins,
  Banknote,
  Receipt,
  CalendarClock,
  BookOpen,
  Package,
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './style.css'
import './e.css'
import * as ledger from './ledger'
import { calculate, validate, money, displayDate } from './ledger'
import * as insights from './insights'
import { aging } from './insights'
import { getTheme, applyTheme } from './theme'
import { Context, useApp, Modal, matches, weight, Empty } from './ui'
import { Trade, Detail } from './Trade'
import {
  History,
  Inventory,
  Directory,
  Edit,
  Item,
  Reports,
  Settings,
  Statement,
  ContactPayment,
  Expenses,
  Expense,
  Daybook,
} from './Pages'
import Dashboard from './Dashboard'
import Help from './Help'

const nav = {
  Dashboard: LayoutDashboard,
  Purchases: ShoppingCart,
  Sales: ShoppingBag,
  Warehouse: Warehouse,
  Transactions: ArrowRightLeft,
  Expenses: Receipt,
  Suppliers: Users,
  Buyers: Store,
  Reports: ChartNoAxesCombined,
  Settings: Cog,
}
// Fills defaults for optional fields (expenses, due dates, …) once ledger.js provides normalize().
const normalize = (db) => (typeof ledger.normalize === 'function' ? ledger.normalize(db) : db)
// Overdue trades, oldest due date first; empty until insights.js provides overdue().
const overdueOf = (rows) =>
  typeof insights.overdue === 'function'
    ? insights.overdue(rows)
    : { receivable: { total: 0, rows: [] }, payable: { total: 0, rows: [] } }
const narrow = () => matchMedia('(max-width: 900px)').matches
// The page named by the address, matched without regard to case ('#purchases' opens Purchases).
const pageOf = (hash) => {
  const name = decodeURIComponent(hash.replace(/^#/, '')).toLowerCase()
  return Object.keys(nav).find((k) => k.toLowerCase() === name)
}
const currentPage = () => pageOf(location.hash) || 'Dashboard'
// Keep the address in step with the page shown: '#purchases' or '#Nonsense' become '#Purchases'
// or '#Dashboard' without adding a history entry.
function tidyHash() {
  const page = currentPage()
  if (location.hash && location.hash !== '#' + page) history.replaceState(history.state, '', '#' + page)
}
// First letters of the first two words that start with a letter (emoji and symbols are skipped;
// Array.from walks whole code points, so no half surrogate pairs).
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => Array.from(word).find((ch) => /\p{L}/u.test(ch)))
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?'
// True when the keyboard event comes from a text field, so single-key shortcuts stay out of the way.
const typing = (e) =>
  e.target.closest?.('input, textarea, select, [contenteditable="true"]') && e.target.type !== 'checkbox'
function Sidebar({ on, page, toggle }) {
  const { open, go, db, workspace } = useApp()
  function link(k) {
    const Icon = nav[k]
    return (
      <button
        key={k}
        className={page === k ? 'active' : ''}
        aria-current={page === k ? 'page' : undefined}
        onClick={() => go(k)}
      >
        <Icon />
        {k}
      </button>
    )
  }
  return (
    <>
      {on && <div className="shade" onClick={toggle} />}
      <aside id="sidebar">
        <button className="brand" onClick={() => go('Dashboard')}>
          <img src="/mark.svg" width="34" height="34" alt="" />
          CropLedger
        </button>
        <nav className="navInner" aria-label="Main">
          <div className="navTitle">Trading</div>
          {Object.keys(nav).slice(0, 6).map(link)}
          <div className="navTitle">People & reports</div>
          {Object.keys(nav).slice(6, 9).map(link)}
          <div className="grow" />
          {link('Settings')}
          <button onClick={() => open('help')}>
            <CircleHelp />
            Help & guide
          </button>
        </nav>
        <button className="business" onClick={() => open('workspaces')}>
          <i aria-hidden="true">
            <Building2 />
          </i>
          <span>
            <span className="sr">Switch workspace. Current: </span>
            {db.profile.business}
            <small>{workspace === 'demo' ? 'Demo workspace' : 'Your ledger'}</small>
          </span>
          <ChevronsUpDown size={16} aria-hidden="true" />
        </button>
      </aside>
    </>
  )
}
function Header({ page, on, toggle, small }) {
  const { open, db, workspace, stock, rows } = useApp()
  // Same grouping as the Notifications dialog: overdue trades, then one item per low product and
  // per contact owed.
  const owed = aging(rows),
    late = overdueOf(rows),
    count =
      late.receivable.rows.length +
      late.payable.rows.length +
      stock.filter((p) => p.qty <= p.threshold).length +
      owed.receivable.contacts.length +
      owed.payable.contacts.length
  return (
    <header>
      <button
        className="icon"
        aria-label="Main menu"
        aria-controls="sidebar"
        // Phones: the menu slides in when toggled. Desktop: the sidebar shows unless toggled away.
        aria-expanded={small ? on : !on}
        onClick={toggle}
      >
        <PanelLeft className="desktop" />
        <Menu className="mobile" />
      </button>
      <span className="divider" />
      {/* The page's own <h1> is the heading; this is a visual location label only. */}
      <p className="pageTitle">{page}</p>
      {workspace === 'demo' && (
        <button
          className="chip"
          title="Sample records. Switch to My business for your own ledger."
          onClick={() => open('workspaces')}
        >
          Demo data
        </button>
      )}
      <div className="grow" />
      <button className="searchBar" onClick={() => open('search')}>
        <Search size={17} aria-hidden="true" />
        {/* Hidden on phones by CSS; the .sr copy keeps an accessible name there. */}
        <span aria-hidden="true">Search products, people, trades…</span>
        <em className="sr">Search products, people, trades</em>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      <button
        className="icon bell"
        aria-label={count ? 'Notifications, ' + count + (count === 1 ? ' item' : ' items') : 'Notifications'}
        onClick={() => open('alerts')}
      >
        <Bell />
        {!!count && <b>{count > 99 ? '99+' : count}</b>}
      </button>
      <span className="divider" />
      <button className="profile" onClick={() => open('account')}>
        <em className="sr">Account: </em>
        <i aria-hidden="true">{initials(db.profile.name)}</i>
        <span>
          {db.profile.name}
          <small>{db.profile.business}</small>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </header>
  )
}
// True when the query is a number (₦ and thousands commas ignored) found in one of the amounts
// (kobo) or weights (grams), e.g. "48,112" or "48112" finds a ₦48,112.50 trade.
function amountMatch(q, kobo = [], grams = []) {
  const digits = q.replace(/[₦,\s]/g, '')
  if (!/^\d+(\.\d+)?$/.test(digits) || digits.length < 2) return false
  return (
    kobo.some((k) => k && String(k / 100).includes(digits)) ||
    grams.some((g) => g && String(g / 1000).includes(digits))
  )
}
// Search results, grouped. Each item: [dialog key, props, name, description].
function searchGroups(q, { rows, db, stock, expenses }) {
  const groups = q
    ? [
        {
          title: 'Products',
          Icon: Package,
          items: stock
            .filter((p) => matches(q, p.name))
            .map((p) => ['stock', { item: p }, p.name, weight(p.qty) + ' in stock']),
        },
        {
          title: 'People',
          Icon: Users,
          // A contact matches by name, place or phone, or by what they owe or are owed now.
          items: db.contacts
            .map((c) => ({ c, owed: insights.balanceOf(rows, c.id) }))
            .filter(({ c, owed }) => matches(q, c.name, c.address, c.phone) || amountMatch(q, [owed]))
            .map(({ c, owed }) => [
              'person',
              { item: c },
              c.name,
              [
                c.role,
                owed > 0 && (c.role === 'Buyer' ? 'owes you ' : 'you owe ') + money(owed),
                c.phone,
                c.address,
              ]
                .filter(Boolean)
                .join(' · '),
            ]),
        },
        {
          title: 'Transactions',
          Icon: ArrowRightLeft,
          items: rows
            .filter(
              (r) =>
                matches(q, r.ref, r.item.name, r.type, r.note, r.person?.name, r.date, r.location.name) ||
                amountMatch(q, [r.value, r.due, r.paid, r.rate], [r.qty]),
            )
            .map(tradeResult),
        },
        {
          title: 'Expenses',
          Icon: Receipt,
          items: expenses
            .filter((x) => matches(q, x.ref, x.category, x.note, x.date) || amountMatch(q, [x.amount]))
            .map((x) => [
              'expense',
              { item: x },
              x.category + ' · ' + money(x.amount),
              [x.ref, displayDate(x.date), x.note].filter(Boolean).join(' · '),
            ]),
        },
      ]
    : [{ title: 'Recent transactions', Icon: ArrowRightLeft, items: rows.slice(0, 8).map(tradeResult) }]
  // At most 30 results in all, keeping the group order.
  let left = 30
  const shown = groups
    .map((g) => {
      const items = g.items.slice(0, left)
      left -= items.length
      return { ...g, items, found: g.items.length }
    })
    .filter((g) => g.items.length)
  shown.total = q ? groups.reduce((n, g) => n + g.items.length, 0) : 0
  return shown
}
const tradeResult = (r) => [
  'detail',
  { row: r },
  r.item.name + ' · ' + (r.person?.name || r.location.name),
  r.type + ' · ' + r.ref + ' · ' + weight(r.qty) + ' · ' + displayDate(r.date),
]
function SearchBox() {
  const app = useApp(),
    { open, close, go } = app,
    [q, setQ] = useState(''),
    [active, setActive] = useState(0)
  const list = useRef()
  const groups = searchGroups(q, { ...app, expenses: app.expenses || [] })
  const results = groups.flatMap((g) => g.items)
  const more = groups.total > results.length
  const current = Math.min(active, results.length - 1)
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  function key(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + results.length) % Math.max(1, results.length))
    } else if (e.key === 'Enter' && results[current]) {
      e.preventDefault()
      open(results[current][0], results[current][1])
    } else if (e.key === 'Escape') {
      // One Esc closes search, typed text or not (a search field would otherwise clear first).
      e.preventDefault()
      close()
    }
  }
  let index = -1
  return (
    <Modal title="Search">
      <input
        type="search"
        data-autofocus
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls={results.length ? 'search-results' : undefined}
        aria-activedescendant={results.length ? 'search-result-' + current : undefined}
        aria-label="Search products, people, trades and expenses"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={key}
        placeholder="Search products, people, trades…"
      />
      <p className="searchCount" role="status">
        {q
          ? results.length
            ? more
              ? 'Showing ' + results.length + ' of ' + groups.total + ' results'
              : results.length + (results.length === 1 ? ' result' : ' results')
            : ''
          : ''}
      </p>
      {results.length ? (
        <div role="listbox" id="search-results" aria-label="Search results" ref={list}>
          {groups.map((g) => (
            <div role="group" key={g.title} aria-labelledby={'search-group-' + g.title}>
              <div role="presentation" className="searchGroup" id={'search-group-' + g.title}>
                <g.Icon size={15} aria-hidden="true" />
                {g.title}
              </div>
              {g.items.map(([k, args, name, desc]) => {
                const i = ++index
                return (
                  <button
                    className={'result' + (i === current ? ' active' : '')}
                    key={i}
                    id={'search-result-' + i}
                    role="option"
                    aria-selected={i === current}
                    tabIndex={-1}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => open(k, args)}
                  >
                    <span>
                      {name}
                      <small>{desc}</small>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      ) : (
        <Empty>{q ? 'No results for “' + q.trim() + '”' : 'No transactions yet'}</Empty>
      )}
      {more && (
        <p className="searchMore">
          Only the first {results.length} are listed. Type more of the name or amount, or{' '}
          <button type="button" className="link" onClick={() => go('Transactions')}>
            open Transactions
          </button>{' '}
          to search and filter the full list.
        </p>
      )}
      <p className="keys" aria-hidden="true">
        <kbd>↑</kbd>
        <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close
      </p>
    </Modal>
  )
}
// Heading text for a notification group: the count and total are read as part of the sentence.
function GroupHeading({ Icon, title, count, total, noun }) {
  return (
    <h3>
      <Icon size={17} aria-hidden="true" />
      {title}
      <span className="sr">: </span>
      <span className="count">
        {count}
        <span className="sr"> {noun + (count === 1 ? '' : 's')}</span>
      </span>
      {total !== undefined && (
        <b>
          <span className="sr">, total </span>
          {money(total)}
        </b>
      )}
    </h3>
  )
}
function Alerts() {
  const { stock, rows, open } = useApp()
  const low = stock.filter((p) => p.qty <= p.threshold)
  const { receivable, payable } = aging(rows)
  const late = overdueOf(rows)
  const groups = [
    // Overdue money owed to you and money you owe are separate totals, never added together.
    ...[
      ['Overdue: to collect', late.receivable],
      ['Overdue: to pay', late.payable],
    ].map(([title, side]) => ({
      title,
      Icon: CalendarClock,
      noun: 'trade',
      late: true,
      count: side.rows.length,
      total: side.total,
      items: side.rows.map((r) => ({
        key: r.id,
        name: (r.person?.name || r.item.name) + ' · ' + r.ref,
        desc:
          money(r.due) +
          ' · was due ' +
          displayDate(r.dueDate) +
          ' · ' +
          r.daysOverdue +
          (r.daysOverdue === 1 ? ' day late' : ' days late'),
        action: () => open('detail', { row: r }),
      })),
    })),
    {
      title: 'Low stock',
      Icon: PackageX,
      noun: 'product',
      count: low.length,
      items: low.map((p) => ({
        key: p.id,
        name: p.name,
        desc: p.qty
          ? 'Low stock · ' + weight(p.qty) + ' left · alert at ' + weight(p.threshold)
          : 'Out of stock',
        action: () => open('stock', { item: p }),
      })),
    },
    ...[
      ['To collect', receivable, HandCoins, 'buyer'],
      ['To pay', payable, Banknote, 'supplier'],
    ].map(([title, side, Icon, noun]) => ({
      title,
      Icon,
      noun,
      count: side.contacts.length,
      total: side.total,
      items: side.contacts.map((c) => {
        const old = c.buckets[1] + c.buckets[2] + c.buckets[3]
        return {
          key: c.contact.id,
          name: c.contact.name,
          desc:
            money(c.total) +
            ' · since ' +
            displayDate(c.oldest) +
            (old ? ' · ' + money(old) + ' over 30 days' : ''),
          action: () => open('statement', { item: c.contact }),
        }
      }),
    })),
  ].filter((g) => g.count)
  return (
    <Modal title="Notifications">
      {groups.length ? (
        groups.map((g) => (
          <div className={'group' + (g.late ? ' late' : '')} key={g.title}>
            <GroupHeading {...g} />
            {g.items.map((x) => (
              <button className="result" key={x.key} onClick={x.action}>
                <span>
                  {x.name}
                  <small>{x.desc}</small>
                </span>
                <ChevronRight aria-hidden="true" />
              </button>
            ))}
          </div>
        ))
      ) : (
        <Empty>Nothing overdue, no low stock and no open balances. You are all caught up.</Empty>
      )}
    </Modal>
  )
}
function Workspace() {
  const { workspace, switchTo, db } = useApp()
  return (
    <Modal title="Switch workspace">
      <p>Sample records and your own business records are kept separate.</p>
      {['demo', 'business'].map((key) => (
        <button
          className="result"
          key={key}
          aria-current={key === workspace ? 'true' : undefined}
          onClick={() => switchTo(key)}
        >
          <Building2 aria-hidden="true" />
          <span>
            {key === 'demo' ? 'Demo workspace' : 'My business'}
            <small>
              {key === workspace
                ? db.profile.business + ' · current'
                : key === 'demo'
                  ? 'Explore with sample records'
                  : 'Use your own ledger'}
            </small>
          </span>
          {key === workspace ? <Check aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
        </button>
      ))}
    </Modal>
  )
}
function Account() {
  const { go, open, db } = useApp()
  return (
    <Modal title={db.profile.name}>
      <p>{db.profile.business}</p>
      <button className="result" onClick={() => open('daybook')}>
        <BookOpen aria-hidden="true" />
        Day book: today at a glance
      </button>
      <button className="result" onClick={() => go('Settings')}>
        <Cog aria-hidden="true" />
        Profile and settings
      </button>
      <button className="result" onClick={() => open('workspaces')}>
        <Building2 aria-hidden="true" />
        Switch workspace
      </button>
      <button className="result" onClick={() => open('help')}>
        <CircleHelp aria-hidden="true" />
        Help and keyboard shortcuts
      </button>
    </Modal>
  )
}
const dialogs = {
  trade: Trade,
  detail: Detail,
  stock: Item,
  person: Item,
  edit: Edit,
  help: Help,
  search: SearchBox,
  alerts: Alerts,
  workspaces: Workspace,
  account: Account,
  statement: Statement,
  contactPayment: ContactPayment,
  expense: Expense,
  daybook: Daybook,
}
// Reads a JSON API response. Non-JSON replies (e.g. an older server without this route) become errors.
async function reply(res) {
  const body = (res.headers.get('content-type') || '').includes('json') ? await res.json() : {}
  if (!res.ok) throw Object.assign(Error(body.error || 'Request failed (' + res.status + ').'), { status: res.status })
  return body
}
function Boot({ error, retry }) {
  return (
    <div className="boot" role={error ? 'alert' : 'status'}>
      <img src="/mark.svg" width="44" height="44" alt="" />
      <strong>CropLedger</strong>
      {error ? (
        <>
          <p>{error}</p>
          <button className="btn primary" onClick={retry}>
            <RefreshCw />
            Retry
          </button>
        </>
      ) : (
        <p>Loading your ledger…</p>
      )}
    </div>
  )
}
// One toast. Keyed by toast id, so hover/focus pause state never carries over to the next toast.
function ToastItem({ toast, dismiss, undo, reload }) {
  const [paused, pause] = useState(false),
    box = useRef()
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(dismiss, toast.undo ? 8000 : toast.kind === 'error' ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast, paused])
  // The pressed button is about to be removed or disabled; keep focus in the dialog or the page
  // instead of letting it fall back to <body>.
  const then = (action) => () => {
    if (box.current?.contains(document.activeElement)) {
      const scope = box.current.closest('dialog')
      ;(scope?.querySelector('section') || document.querySelector('main'))?.focus({ preventScroll: true })
    }
    action()
  }
  return (
    <div
      ref={box}
      className={'toast ' + (toast.kind || '')}
      onMouseEnter={() => pause(true)}
      onMouseLeave={() => pause(false)}
      onFocus={() => pause(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && pause(false)}
    >
      {toast.kind === 'error' ? <CircleAlert /> : <CheckCircle2 />}
      <span>{toast.message}</span>
      {toast.undo && (
        <button className="undo" disabled={toast.working} onClick={then(undo)}>
          <Undo2 size={16} />
          {toast.working ? 'Undoing…' : 'Undo'}
        </button>
      )}
      {toast.reload && (
        <button className="undo" onClick={then(reload)}>
          <RefreshCw size={16} />
          Reload
        </button>
      )}
      <button className="icon" aria-label="Dismiss" onClick={then(dismiss)}>
        <X size={16} />
      </button>
    </div>
  )
}
// A modal dialog makes the rest of the page inert, so while one is open the toast is rendered in
// that dialog's own live region (host); otherwise in the page-level region. Both regions stay
// mounted, so screen readers announce new messages either way.
function Toast({ toast, host, ...actions }) {
  const item = toast && <ToastItem key={toast.id} toast={toast} {...actions} />
  return (
    <>
      <div className="toasts" role="status" aria-live="polite">
        {!host && item}
      </div>
      {host && createPortal(item, host)}
    </>
  )
}
function App() {
  const [workspace, setWorkspace] = useState(
    localStorage.getItem('workspace') === 'business' ? 'business' : 'demo',
  )
  const [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [toast, setToast] = useState(null),
    [loadError, setLoadError] = useState('')
  const [page, setPage] = useState(currentPage),
    [modal, setModal] = useState(null),
    [on, toggle] = useState(false),
    // Phone layout (sidebar slides in) versus desktop (sidebar shown unless toggled away).
    [small, setSmall] = useState(narrow),
    [theme, setThemeState] = useState(getTheme)
  // Refs give async handlers the latest values and stop double submits within one render.
  const latest = useRef(null),
    saving = useRef(false),
    returnFocus = useRef(null),
    // The workspace the UI shows now; a reply for another workspace arrived too late and is ignored.
    shown = useRef(workspace),
    // Set by the open dialog: guard.current.ask(action) returns true when it asked "Discard
    // changes?" and will run action itself if the user discards; commit() marks input as saved.
    guard = useRef(null),
    // The hash the page currently reflects, restored when Back is cancelled by the discard prompt.
    hash = useRef(location.hash),
    routing = useRef(false),
    // True while an open dialog owns an extra history entry, so the browser or phone Back button
    // closes the dialog instead of leaving the page. ignorePop skips the popstate caused by our own
    // history.back() when a dialog closes another way.
    dialogEntry = useRef(false),
    ignorePop = useRef(false),
    [toastHost, setToastHost] = useState(null)
  const moved = (ws) => shown.current !== ws
  function update(next) {
    // Older records (server GET, history, backups) lack the newer optional fields: fill defaults.
    if (next?.db) next = { ...next, db: normalize(next.db) }
    latest.current = next
    setData(next)
  }
  function setTheme(value) {
    applyTheme(value)
    setThemeState(value)
  }
  useEffect(() => {
    const query = matchMedia('(max-width: 900px)')
    const change = () => setSmall(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  const db = data?.db,
    computed = useMemo(() => (db ? calculate(db) : null), [db])
  const url = '/api/' + workspace
  async function reload() {
    const ws = workspace
    try {
      const value = await reply(await fetch(url, { cache: 'no-store' }))
      if (moved(ws)) return false
      update(value)
      setLoadError('')
      // An Undo offer refers to the version that was just replaced, so drop it.
      setToast((t) => (t?.undo ? null : t))
      return true
    } catch {
      if (!moved(ws))
        setLoadError('Cannot load your ledger. Check that the CropLedger server window is still open.')
      return false
    }
  }
  useEffect(() => {
    let active = true
    setLoadError('')
    fetch(url)
      .then(reply)
      .then((v) => active && update(v))
      .catch(
        () =>
          active &&
          setLoadError('Cannot load your ledger. Check that the CropLedger server window is still open.'),
      )
    return () => {
      active = false
    }
  }, [workspace])
  useEffect(() => {
    document.title = page + ' · CropLedger'
  }, [page])
  useEffect(() => {
    // Return focus to whatever opened the dialog once the last dialog closes.
    if (modal || !returnFocus.current) return
    const target = returnFocus.current
    returnFocus.current = null
    if (target.isConnected && !document.querySelector('dialog')) target.focus({ preventScroll: true })
  }, [modal])
  useEffect(() => {
    if (modal && !dialogEntry.current) {
      dialogEntry.current = true
      history.pushState({ cropDialog: true }, '', location.href)
    } else if (!modal && dialogEntry.current) {
      // Closed by X, Esc, Cancel or a save: drop the dialog's history entry again.
      dialogEntry.current = false
      ignorePop.current = true
      history.back()
    }
  }, [modal])
  useEffect(() => {
    const at = (h) => h || location.pathname + location.search
    tidyHash()
    function apply() {
      tidyHash()
      hash.current = location.hash
      setPage(currentPage())
      // A new address replaces the dialog; its history entry stays behind and is harmless.
      dialogEntry.current = false
      setModal(null)
      fail('')
      window.scrollTo(0, 0)
    }
    function route() {
      if (routing.current) {
        routing.current = false
        return apply()
      }
      // Back/Forward or a typed hash while a dialog has unsaved input: re-push the current address
      // and ask first. The requested page is then the previous history entry, so Discard steps
      // back to it and Keep editing leaves the history as it was.
      const asked = guard.current?.ask(() => {
        routing.current = true
        history.back()
      })
      if (asked) history.pushState(history.state, '', at(hash.current))
      else apply()
    }
    function key(e) {
      const dialogOpen = document.querySelector('dialog')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!dialogOpen) open('search')
      } else if (!dialogOpen && !typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '/') {
          e.preventDefault()
          open('search')
        } else if (e.key === '?') {
          e.preventDefault()
          open('help')
        } else if (e.key === 'Escape' && innerWidth <= 900) toggle(false)
      }
    }
    // Back (or a phone's back gesture) with a dialog open: close only the dialog, asking first when
    // it holds unsaved input. The dialog's entry is pushed again while the question is open.
    function pop(e) {
      if (ignorePop.current) {
        ignorePop.current = false
        return
      }
      if (!dialogEntry.current || e.state?.cropDialog) return
      const shut = () => {
        if (saving.current) return
        setModal(null)
        fail('')
      }
      history.pushState({ cropDialog: true }, '', location.href)
      if (saving.current) return
      if (!guard.current?.ask(shut)) shut()
    }
    window.addEventListener('hashchange', route)
    window.addEventListener('popstate', pop)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('popstate', pop)
      window.removeEventListener('keydown', key)
    }
  }, [])
  // Runs action now, or after "Discard changes?" when the open dialog has unsaved input.
  function confirmed(action) {
    if (!guard.current?.ask(action)) action()
  }
  function close() {
    if (!saving.current) {
      setModal(null)
      fail('')
    }
  }
  function open(key, props = {}) {
    confirmed(() => {
      fail('')
      if (!document.querySelector('dialog')) returnFocus.current = document.activeElement
      setModal({ key, props, token: crypto.randomUUID() })
      if (innerWidth <= 900) toggle(false)
    })
  }
  function go(next, force = false) {
    const run = () => {
      close()
      if (innerWidth <= 900) toggle(false)
      if (location.hash !== '#' + next) {
        routing.current = true
        // Leaving from a dialog: the new page takes the dialog's history entry, so one Back
        // returns to the page the dialog was opened on.
        if (dialogEntry.current) {
          dialogEntry.current = false
          location.replace('#' + next)
        } else location.hash = next
      }
      window.scrollTo(0, 0)
    }
    force ? run() : confirmed(run)
  }
  function switchTo(key) {
    if (key === workspace) return close()
    confirmed(() => {
      shown.current = key
      update(null)
      setToast(null)
      localStorage.setItem('workspace', key)
      setWorkspace(key)
      go('Dashboard', true)
    })
  }
  function notify(message, extra = {}) {
    setToast({ message, id: crypto.randomUUID(), ...extra })
  }
  // save(next, message, opts): opts is { reset, keepOpen }; a bare boolean still means reset.
  async function save(next, message, opts = {}) {
    const { reset = false, keepOpen = false } = typeof opts === 'boolean' ? { reset: opts } : opts || {}
    if (saving.current) return false
    const ws = workspace
    saving.current = true
    fail('')
    setBusy(true)
    try {
      next = normalize(next)
      validate(next)
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: latest.current.version,
          db: next,
          label: String(message || 'Saved changes').slice(0, 120),
        }),
      })
      if (res.status === 413)
        throw Error('The ledger exceeds the 20 MB storage limit. Download a backup.')
      const response = await reply(res)
      // The user switched workspace meanwhile: this ledger is no longer on screen.
      if (moved(ws)) return false
      update({ db: next, version: response.version })
      guard.current?.commit()
      if (!keepOpen) setModal(null)
      notify(message || 'Saved', { undo: response.version })
      if (reset) go('Dashboard', true)
      return true
    } catch (e) {
      if (moved(ws)) return false
      fail(
        e.status === 409
          ? 'The ledger changed in another tab or window. Reload to get the latest records, then try again.'
          : e instanceof TypeError
            ? 'Cannot reach the CropLedger server. Check that its window is still open, then retry.'
            : e.message || 'Check your connection and retry.',
      )
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  // Undo closes any open dialog, so unsaved input there is confirmed first.
  function undo() {
    if (!toast?.undo || saving.current) return
    const offer = toast
    confirmed(() => restore(offer))
  }
  async function restore(offer) {
    if (saving.current) return
    const target = offer.undo - 1,
      ws = workspace
    saving.current = true
    setToast({ ...offer, working: true })
    try {
      const body = await reply(
        await fetch(url + '/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: latest.current.version, target }),
        }),
      )
      if (moved(ws)) return
      validate(normalize(body.db))
      update({ db: body.db, version: body.version })
      setModal(null)
      fail('')
      notify('Change undone.')
    } catch (e) {
      if (moved(ws)) return
      notify(
        e.status === 409
          ? 'Cannot undo: the ledger changed in another tab. Reload to see the latest records.'
          : e.status === 404
            ? 'This change can no longer be undone. Use Settings to restore an older version.'
            : e instanceof TypeError
              ? 'Cannot reach the CropLedger server to undo.'
              : 'Undo failed. ' + (e.message || ''),
        { kind: 'error', reload: e.status === 409 },
      )
    } finally {
      saving.current = false
    }
  }
  if (!db) return <Boot error={loadError} retry={() => (setLoadError(''), reload())} />
  const alerts = [
    ...computed.stock
      .filter((p) => p.qty <= p.threshold)
      .map((p) => [
        'stock',
        { item: p },
        p.name,
        p.qty ? 'Low stock · ' + weight(p.qty) : 'Out of stock',
      ]),
    ...computed.rows
      .filter((r) => r.due)
      .map((r) => [
        'detail',
        { row: r },
        r.person.name + ' · ' + r.ref,
        (r.type === 'Sale' ? 'To collect · ' : 'To pay · ') + money(r.due),
      ]),
  ]
  const Page =
    {
      Dashboard,
      Warehouse: Inventory,
      Expenses,
      Reports,
      Settings,
      Suppliers: Directory,
      Buyers: Directory,
    }[page] || History
  const Dialog = dialogs[modal?.key]
  const stale = /another tab/.test(error)
  return (
    <Context.Provider
      value={{
        db,
        ...computed,
        // calculate() adds expenses (newest first, with EX- references); older builds did not.
        expenses:
          computed.expenses ||
          [...(db.expenses || [])]
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
            .map((x) => ({ ...x, ref: 'EX-' + x.id.slice(0, 8).toUpperCase() })),
        theme,
        setTheme,
        // notify(message, { undo: newVersion }) shows the save toast; Undo restores newVersion - 1.
        notify,
        workspace,
        switchTo,
        open,
        go,
        close,
        save,
        busy,
        error,
        fail,
        alerts,
        reload,
        version: data.version,
        guard,
        setToastHost,
      }}
    >
      <button className="skip" onClick={() => document.querySelector('main')?.focus()}>
        Skip to content
      </button>
      <div className={on ? 'app toggled' : 'app'}>
        <Sidebar page={page} on={on} toggle={() => toggle(!on)} />
        <div className="main">
          <Header page={page} on={on} small={small} toggle={() => toggle(!on)} />
          <main tabIndex={-1}>
            {loadError && (
              <div role="alert" className="error banner">
                {loadError}
                <button className="btn" onClick={reload}>
                  <RefreshCw />
                  Retry
                </button>
              </div>
            )}
            {error && !modal && (
              <div role="alert" className="error banner">
                {error}
                {stale && (
                  <button className="btn" onClick={() => reload().then((ok) => ok && fail(''))}>
                    <RefreshCw />
                    Reload
                  </button>
                )}
              </div>
            )}
            <Page key={workspace + page} page={page} />
          </main>
        </div>
      </div>
      {Dialog && <Dialog key={modal.token} {...modal.props} alertsOnly={modal.key === 'alerts'} />}
      <Toast
        toast={toast}
        host={toastHost}
        dismiss={() => setToast(null)}
        undo={undo}
        reload={() => reload().then((ok) => ok && setToast(null))}
      />
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
