import React, { useEffect, useMemo, useState } from 'react'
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
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './style.css'
import { calculate, validate, money } from './ledger'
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
function Sidebar({ on, page, toggle }) {
  const { open, go, db, workspace } = useApp()
  function link(k) {
    const Icon = nav[k]
    return (
      <button key={k} className={page === k ? 'active' : ''} onClick={() => go(k)}>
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
          <img src="/mark.svg" width="34" alt="" />
          CropLedger
        </button>
        <div className="navInner">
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
        </div>
        <button className="business" onClick={() => open('workspaces')}>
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
function Header({ page, toggle }) {
  const { open, alerts, db } = useApp()
  return (
    <header>
      <button className="icon" aria-label="Toggle navigation" onClick={toggle}>
        <PanelLeft className="desktop" />
        <Menu className="mobile" />
      </button>
      <span className="divider" />
      <h2>{page}</h2>
      <div className="grow" />
      <button className="searchBar" aria-label="Search" onClick={() => open('search')}>
        <Search size={17} />
        <span>Search anything…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button className="icon bell" aria-label="Notifications" onClick={() => open('alerts')}>
        <Bell />
        {!!alerts.length && <b />}
      </button>
      <span className="divider" />
      <button className="profile" onClick={() => open('account')}>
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
function SearchBox({ alertsOnly = false }) {
  const { rows, db, stock, open, alerts } = useApp(),
    [q, setQ] = useState('')
  const results = alertsOnly
    ? alerts
    : [
        ...stock
          .filter((p) => q && matches(q, p.name))
          .map((p) => ['stock', { item: p }, p.name, 'Stock · ' + weight(p.qty)]),
        ...db.contacts
          .filter((c) => q && matches(q, c.name, c.address, c.phone))
          .map((c) => ['person', { item: c }, c.name, c.role]),
        ...rows
          .filter((r) =>
            matches(q, r.ref, r.item.name, r.type, r.note, r.person?.name, r.date, r.location.name),
          )
          .map((r) => [
            'detail',
            { row: r },
            r.item.name + ' · ' + (r.person?.name || r.location.name),
            r.type + ' · ' + r.ref + ' · ' + weight(r.qty),
          ]),
      ]
  return (
    <Modal title={alertsOnly ? 'Notifications' : 'Search'}>
      {!alertsOnly && (
        <input
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search products, people or transactions…"
        />
      )}
      {!alertsOnly && !q && <h3>Recent transactions</h3>}
      {results.length ? (
        results.slice(0, alertsOnly ? results.length : 30).map(([key, args, name, desc], i) => (
          <button className="result" key={i} onClick={() => open(key, args)}>
            <span>
              {name}
              <small>{desc}</small>
            </span>
            <ChevronRight />
          </button>
        ))
      ) : (
        <Empty>{alertsOnly ? 'No low stock or open balances' : 'No results'}</Empty>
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
        <button className="result" key={key} onClick={() => switchTo(key)}>
          <Building2 />
          <span>
            {key === 'demo' ? 'Demo workspace' : 'My business'}
            <small>
              {key === workspace
                ? db.profile.business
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
    </Modal>
  )
}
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
      <h3>Protect your records</h3>
      <p>
        Records stay on this computer. Download a backup regularly in Settings. Keep the backup private.
      </p>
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
  alerts: SearchBox,
  workspaces: Workspace,
  account: Account,
  statement: Statement,
  contactPayment: ContactPayment,
}
function App() {
  const [workspace, setWorkspace] = useState(
    localStorage.getItem('workspace') === 'business' ? 'business' : 'demo',
  )
  const [data, update] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [toast, notify] = useState('')
  const [page, setPage] = useState(currentPage),
    [modal, setModal] = useState(null),
    [on, toggle] = useState(false)
  const db = data?.db,
    computed = useMemo(() => (db ? calculate(db) : null), [db])
  const url = '/api/' + workspace
  useEffect(() => {
    let active = true
    fetch(url)
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((v) => {
        if (active) update(v)
      })
      .catch(() => fail('Cannot load your ledger. Check the local server and refresh.'))
    return () => {
      active = false
    }
  }, [workspace])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 3000)
      return () => clearTimeout(timer)
    }
  }, [toast])
  useEffect(() => {
    function route() {
      setPage(currentPage())
      setModal(null)
      fail('')
      window.scrollTo(0, 0)
    }
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog')) open('search')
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
    if (!busy) {
      setModal(null)
      fail('')
    }
  }
  function open(key, props = {}) {
    fail('')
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
    localStorage.setItem('workspace', key)
    setWorkspace(key)
    go('Dashboard')
  }
  async function save(next, message, reset = false) {
    if (busy) return
    fail('')
    setBusy(true)
    try {
      validate(next)
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: data.version, db: next }),
      })
      if (res.status === 413)
        throw Error('The ledger exceeds the 20 MB storage limit. Download a backup.')
      const response = await res.json()
      if (!res.ok) throw Error(response.error || 'Unable to save.')
      update({ db: next, version: response.version })
      setModal(null)
      notify(message)
      if (reset) go('Dashboard')
    } catch (e) {
      fail(e.message || 'Check your connection and retry.')
    } finally {
      setBusy(false)
    }
  }
  if (!db) return <div className="empty">{error || 'Loading CropLedger…'}</div>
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
  return (
    <Context.Provider
      value={{ db, ...computed, workspace, switchTo, open, go, close, save, busy, error, fail, alerts }}
    >
      <div className={on ? 'app toggled' : 'app'}>
        <Sidebar page={page} on={on} toggle={() => toggle(!on)} />
        <div className="main">
          <Header page={page} toggle={() => toggle(!on)} />
          <main>
            {error && !modal && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <Page key={workspace + page} page={page} />
          </main>
        </div>
      </div>
      {Dialog && <Dialog key={modal.token} {...modal.props} alertsOnly={modal.key === 'alerts'} />}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {toast}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
