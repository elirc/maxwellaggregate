// Colour theme: 'light' | 'dark' | 'system'. The choice is stored in localStorage 'theme'; 'system'
// (the default) follows prefers-color-scheme and keeps following it while the page is open.
// index.html runs the same logic inline before first paint so there is no flash of the wrong theme.
const KEY = 'theme'
const media = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)')
const valid = (v) => (v === 'light' || v === 'dark' ? v : 'system')

export function getTheme() {
  try {
    return valid(localStorage.getItem(KEY))
  } catch {
    return 'system'
  }
}

// The theme actually shown for a choice: 'light' or 'dark'.
export const resolveTheme = (value = getTheme()) =>
  valid(value) === 'system' ? (media()?.matches ? 'dark' : 'light') : value

let listening = false
function paint() {
  const shown = resolveTheme()
  document.documentElement.dataset.theme = shown
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', shown === 'dark' ? '#151d19' : '#126444')
}

export function applyTheme(value) {
  value = valid(value)
  try {
    if (value === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, value)
  } catch {
    // Storage can be unavailable (private mode); the theme still applies for this page.
  }
  paint()
  if (!listening) {
    listening = true
    media()?.addEventListener?.('change', () => getTheme() === 'system' && paint())
  }
  return value
}
