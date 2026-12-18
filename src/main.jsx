import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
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
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './style.css'
import { calculate, validate, money, displayDate } from './ledger'
import { aging } from './insights'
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
} from './Pages'
import Dashboard from './Dashboard'

const nav = {
  Dashboard: LayoutDashboard,
  Purchases: ShoppingCart,
  Sales: ShoppingBag,
  Warehouse: Warehouse,
  Transactions: ArrowRightLeft,
  Suppliers: Users,
  Buyers: Store,
  Reports: ChartNoAxesCombined,
  Settings: Cog,
}
const currentPage = () =>
  Object.hasOwn(nav, location.hash.slice(1)) ? location.hash.slice(1) : 'Dashboard'
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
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
      <aside>
        <button className="brand" onClick={() => go('Dashboard')}>
          <img src="/mark.svg" width="34" height="34" alt="" />
          CropLedger
        </button>
        <nav className="navInner" aria-label="Main">
          <div className="navTitle">Workspace</div>
          {Object.keys(nav).slice(0, 5).map(link)}
          <div className="navTitle">Management</div>
          {Object.keys(nav).slice(5, 8).map(link)}
          <div className="grow" />
          {link('Settings')}
          <button onClick={() => open('help')}>
            <CircleHelp />
            Help & guide
          </button>
        </nav>
        <button
          className="business"
          aria-label={'Switch workspace, current: ' + db.profile.business}
          onClick={() => open('workspaces')}
        >
          <i>
            <Building2 />
          </i>
          <span>
            {db.profile.business}
            <small>{workspace === 'demo' ? 'Demo workspace' : 'My workspace'}</small>
          </span>
          <ChevronsUpDown size={16} />
        </button>
      </aside>
    </>
  )
}
function Header({ page, on, toggle }) {
  const { open, db, workspace, stock, rows } = useApp()
  // Same grouping as the Notifications dialog: one item per low product and per contact owed.
  const owed = aging(rows),
    count =
      stock.filter((p) => p.qty <= p.threshold).length +
      owed.receivable.contacts.length +
      owed.payable.contacts.length
  return (
    <header>
      <button
        className="icon"
        aria-label="Toggle navigation"
        aria-expanded={innerWidth <= 900 ? on : !on}
        onClick={toggle}
      >
        <PanelLeft className="desktop" />
        <Menu className="mobile" />
      </button>
      <span className="divider" />
      <h2>{page}</h2>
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
      <button className="searchBar" aria-label="Search" onClick={() => open('search')}>
        <Search size={17} />
        <span>Search anything…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button
        className="icon bell"
        aria-label={count ? 'Notifications, ' + count + ' items' : 'Notifications'}
        onClick={() => open('alerts')}
      >
        <Bell />
        {!!count && <b>{count > 99 ? '99+' : count}</b>}
      </button>
      <span className="divider" />
      <button className="profile" aria-label="Account" onClick={() => open('account')}>
        <i>{initials(db.profile.name)}</i>
        <span>
          {db.profile.name}
          <small>Administrator</small>
        </span>
        <ChevronDown size={16} />
      </button>
    </header>
  )
}
function SearchBox() {
  const { rows, db, stock, open } = useApp(),
    [q, setQ] = useState(''),
    [active, setActive] = useState(0)
  const list = useRef()
  const results = [
    ...stock
      .filter((p) => q && matches(q, p.name))
      .map((p) => ['stock', { item: p }, p.name, 'Product · ' + weight(p.qty) + ' in stock']),
    ...db.contacts
      .filter((c) => q && matches(q, c.name, c.address, c.phone))
      .map((c) => ['person', { item: c }, c.name, [c.role, c.phone, c.address].filter(Boolean).join(' · ')]),
    ...rows
      .filter((r) =>
        matches(q, r.ref, r.item.name, r.type, r.note, r.person?.name, r.date, r.location.name),
      )
      .map((r) => [
        'detail',
        { row: r },
        r.item.name + ' · ' + (r.person?.name || r.location.name),
        r.type + ' · ' + r.ref + ' · ' + weight(r.qty) + ' · ' + displayDate(r.date),
      ]),
  ].slice(0, 30)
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
    }
  }
  return (
    <Modal title="Search">
      <input
        type="search"
        data-autofocus
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls="search-results"
        aria-activedescendant={results.length ? 'search-result-' + current : undefined}
        aria-label="Search products, people or transactions"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={key}
        placeholder="Search products, people or transactions…"
      />
      <h3>{q ? results.length + (results.length === 30 ? '+' : '') + ' results' : 'Recent transactions'}</h3>
      <div role="listbox" id="search-results" aria-label="Search results" ref={list}>
        {results.length ? (
          results.map(([k, args, name, desc], i) => (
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
              <ChevronRight />
            </button>
          ))
        ) : (
          <Empty>{q ? 'No results for “' + q.trim() + '”' : 'No transactions yet'}</Empty>
        )}
      </div>
      <p className="keys" aria-hidden="true">
        <kbd>↑</kbd>
        <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close
      </p>
    </Modal>
  )
}
function Alerts() {
  const { stock, rows, open } = useApp()
  const low = stock.filter((p) => p.qty <= p.threshold)
  const { receivable, payable } = aging(rows)
  const groups = [
    {
      title: 'Low stock',
      Icon: PackageX,
      count: low.length,
      items: low.map((p) => ({
        key: p.id,
        name: p.name,
        desc: p.qty
          ? 'Low stock · ' + weight(p.qty) + ' left · alert at ' + weight(p.threshold)
          : 'Out of stock',
        action: () => open('stock', { item: p }),
        tone: p.qty ? 'Low' : 'Out',
      })),
    },
    ...[
      ['To collect', receivable, HandCoins],
      ['To pay', payable, Banknote],
    ].map(([title, side, Icon]) => ({
      title,
      Icon,
      count: side.contacts.length,
      total: side.total,
      items: side.contacts.map((c) => ({
        key: c.contact.id,
        name: c.contact.name,
        desc:
          (title === 'To collect' ? 'To collect · ' : 'To pay · ') +
          money(c.total) +
          ' · since ' +
          displayDate(c.oldest),
        action: () => open('statement', { item: c.contact }),
        tone: c.buckets[1] + c.buckets[2] + c.buckets[3] ? 'Out' : 'Low',
        overdue: c.buckets[1] + c.buckets[2] + c.buckets[3],
      })),
    })),
  ].filter((g) => g.count)
  return (
    <Modal title="Notifications">
      {groups.length ? (
        groups.map(({ title, Icon, count, total, items }) => (
          <div className="group" role="group" key={title} aria-label={title}>
            <h3>
              <Icon size={17} />
              {title}
              <span className="count">{count}</span>
              {total !== undefined && <b>{money(total)}</b>}
            </h3>
            {items.map((x) => (
              <button className="result" key={x.key} onClick={x.action}>
                <span>
                  {x.name}
                  <small>
                    {x.desc}
                    {x.overdue ? ' · ' + money(x.overdue) + ' over 30 days' : ''}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        ))
      ) : (
        <Empty>No low stock or open balances. You are all caught up.</Empty>
      )}
    </Modal>
  )
}
function Workspace() {
  const { workspace, switchTo, db } = useApp()
  return (
    <Modal title="Switch workspace">
      <p>Sample and business records are kept separate.</p>
      {['demo', 'business'].map((key) => (
        <button
          className="result"
          key={key}
          aria-current={key === workspace ? 'true' : undefined}
          onClick={() => switchTo(key)}
        >
          <Building2 />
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
          {key === workspace ? <Check /> : <ArrowRight />}
        </button>
      ))}
    </Modal>
  )
}
function Account() {
  const { go, open, db } = useApp()
  return (
    <Modal title={db.profile.name}>
      <p>Administrator · {db.profile.business}</p>
      <button className="result" onClick={() => go('Settings')}>
        <Cog />
        Profile and settings
      </button>
      <button className="result" onClick={() => open('workspaces')}>
        <Building2 />
        Switch workspace
      </button>
      <button className="result" onClick={() => open('help')}>
        <CircleHelp />
        Help and keyboard shortcuts
      </button>
    </Modal>
  )
}
const shortcuts = [
  [['Ctrl', 'K'], 'Search products, people and transactions'],
  [['/'], 'Search (when not typing in a field)'],
  [['?'], 'Open this help'],
  [['↑', '↓'], 'Move through search results'],
  [['Enter'], 'Open the selected result or row'],
  [['Esc'], 'Close the dialog or menu'],
]
function Help() {
  return (
    <Modal title="Help & guide">
      <h3>Set up your business</h3>
      <p>
        Choose the business name in the sidebar and switch to My business for a separate ledger. Edit
        your profile in Settings and set up locations in Warehouse.
      </p>
      <h3>Receive and sell goods</h3>
      <p>
        Record a purchase for each product and supplier. Add them directly in the form. For opening
        stock, use the original purchase date and price. Enter a sale when goods leave. Stock is measured
        in kilograms, with 1 tonne equal to 1,000 kg.
      </p>
      <h3>Trace stock</h3>
      <p>
        Open a product to see batches. Sales, transfers and losses use the oldest purchased stock first
        (FIFO). Same-day transactions follow entry order. Backdated corrections recalculate later
        allocations.
      </p>
      <h3>Track profit and payments</h3>
      <p>
        Dashboard amounts cover this month to date compared with the previous full month. Stock is the
        current balance. Purchase transport increases batch cost. Sale transport reduces gross profit.
        Open any trade to update payments or print a receipt.
      </p>
      <h3>Undo and history</h3>
      <p>
        After each save, select Undo in the confirmation to go back one version. Settings keeps the
        latest saved versions so you can restore an earlier state.
      </p>
      <h3>Protect your records</h3>
      <p>
        Records stay on this computer. Download a backup regularly in Settings. Keep the backup private.
      </p>
      <h3>Keyboard shortcuts</h3>
      <dl className="shortcuts">
        {shortcuts.map(([keys, text]) => (
          <React.Fragment key={text}>
            <dt>
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dt>
            <dd>{text}</dd>
          </React.Fragment>
        ))}
      </dl>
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
function Toast({ toast, dismiss, undo, reload }) {
  const [paused, pause] = useState(false)
  useEffect(() => {
    if (!toast || paused) return
    const timer = setTimeout(dismiss, toast.undo ? 8000 : toast.kind === 'error' ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast, paused])
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toast && (
        <div
          className={'toast ' + (toast.kind || '')}
          key={toast.id}
          onMouseEnter={() => pause(true)}
          onMouseLeave={() => pause(false)}
          onFocus={() => pause(true)}
          onBlur={() => pause(false)}
        >
          {toast.kind === 'error' ? <CircleAlert /> : <CheckCircle2 />}
          <span>{toast.message}</span>
          {toast.undo && (
            <button className="undo" disabled={toast.working} onClick={undo}>
              <Undo2 size={16} />
              {toast.working ? 'Undoing…' : 'Undo'}
            </button>
          )}
          {toast.reload && (
            <button className="undo" onClick={reload}>
              <RefreshCw size={16} />
              Reload
            </button>
          )}
          <button className="icon" aria-label="Dismiss" onClick={dismiss}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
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
    [on, toggle] = useState(false)
  // Refs give async handlers the latest values and stop double submits within one render.
  const latest = useRef(null),
    saving = useRef(false),
    returnFocus = useRef(null)
  function update(next) {
    latest.current = next
    setData(next)
  }
  const db = data?.db,
    computed = useMemo(() => (db ? calculate(db) : null), [db])
  const url = '/api/' + workspace
  async function reload() {
    try {
      const value = await reply(await fetch(url, { cache: 'no-store' }))
      update(value)
      setLoadError('')
      // An Undo offer refers to the version that was just replaced, so drop it.
      setToast((t) => (t?.undo ? null : t))
      return true
    } catch {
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
    function route() {
      setPage(currentPage())
      setModal(null)
      fail('')
      window.scrollTo(0, 0)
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
    window.addEventListener('hashchange', route)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('keydown', key)
    }
  }, [])
  function close() {
    if (!saving.current) {
      setModal(null)
      fail('')
    }
  }
  function open(key, props = {}) {
    fail('')
    if (!document.querySelector('dialog')) returnFocus.current = document.activeElement
    setModal({ key, props, token: crypto.randomUUID() })
    if (innerWidth <= 900) toggle(false)
  }
  function go(next) {
    close()
    if (innerWidth <= 900) toggle(false)
    location.hash = next
    window.scrollTo(0, 0)
  }
  function switchTo(key) {
    if (key === workspace) return close()
    update(null)
    setToast(null)
    localStorage.setItem('workspace', key)
    setWorkspace(key)
    go('Dashboard')
  }
  function notify(message, extra = {}) {
    setToast({ message, id: crypto.randomUUID(), ...extra })
  }
  // save(next, message, opts): opts is { reset, keepOpen }; a bare boolean still means reset.
  async function save(next, message, opts = {}) {
    const { reset = false, keepOpen = false } = typeof opts === 'boolean' ? { reset: opts } : opts || {}
    if (saving.current) return false
    saving.current = true
    fail('')
    setBusy(true)
    try {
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
      update({ db: next, version: response.version })
      if (!keepOpen) setModal(null)
      notify(message || 'Saved', { undo: response.version })
      if (reset) go('Dashboard')
      return true
    } catch (e) {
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
  async function undo() {
    if (!toast?.undo || saving.current) return
    const target = toast.undo - 1
    saving.current = true
    setToast({ ...toast, working: true })
    try {
      const body = await reply(
        await fetch(url + '/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: latest.current.version, target }),
        }),
      )
      validate(body.db)
      update({ db: body.db, version: body.version })
      setModal(null)
      fail('')
      notify('Change undone. Restored version ' + target + '.')
    } catch (e) {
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
    { Dashboard, Warehouse: Inventory, Reports, Settings, Suppliers: Directory, Buyers: Directory }[
      page
    ] || History
  const Dialog = dialogs[modal?.key]
  const stale = /another tab/.test(error)
  return (
    <Context.Provider
      value={{
        db,
        ...computed,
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
      }}
    >
      <button className="skip" onClick={() => document.querySelector('main')?.focus()}>
        Skip to content
      </button>
      <div className={on ? 'app toggled' : 'app'}>
        <Sidebar page={page} on={on} toggle={() => toggle(!on)} />
        <div className="main">
          <Header page={page} on={on} toggle={() => toggle(!on)} />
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
        dismiss={() => setToast(null)}
        undo={undo}
        reload={() => reload().then((ok) => ok && setToast(null))}
      />
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
