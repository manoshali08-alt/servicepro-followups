let csrf = ''
export const setCsrf = (t) => { csrf = t }

export class ApiError extends Error {
  constructor(message, status, detail) { super(message); this.status = status; this.detail = detail }
}

function messageOf(d) {
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x) => x.msg || '').filter(Boolean).join('; ')
  if (d && d.message) return d.message
  return 'Something went wrong'
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  let payload
  if (form) payload = form
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf
  const r = await fetch('/api' + path, { method, headers, body: payload, credentials: 'same-origin' })
  let data = null
  try { data = await r.json() } catch { /* empty body */ }
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('unauth'))
    throw new ApiError(messageOf(data && data.detail), r.status, data && data.detail)
  }
  return data
}

export const qs = (obj) => {
  const p = new URLSearchParams()
  Object.entries(obj).forEach(([k, v]) => { if (v) p.set(k, v) })
  const s = p.toString()
  return s ? '?' + s : ''
}

export const makeReturnState = (location, fromLabel, restore = null) => ({
  from: (location?.pathname || '/') + (location?.search || ''),
  fromLabel: fromLabel || 'Previous Page',
  ...(restore ? { restore } : {})
})

export const localIsoDate = (d = new Date()) => {
  const yr = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const dy = String(d.getDate()).padStart(2, '0')
  return `${yr}-${mo}-${dy}`
}

export const dmy = (s) => {
  if (!s) return '—'
  const str = String(s).trim()
  const hasTime = str.includes('T') || str.includes(' ')
  const norm = hasTime ? str.replace(' ', 'T') : str + 'T00:00:00'
  const d = new Date(norm)
  return isNaN(d.getTime()) ? str : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const dt = (s) => {
  if (!s) return '—'
  try {
    const d = new Date(s)
    if (isNaN(d.getTime())) return s
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return s
  }
}

export const fmtDuration = (sec) => {
  if (!sec || isNaN(sec) || sec <= 0) return '0s'
  const s = Math.round(sec)
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m === 0) return `${rem}s`
  return `${m}m ${rem}s`
}

export const followupDueText = (dateStr, todayStr) => {
  if (!dateStr) return null
  if (!todayStr) todayStr = localIsoDate()
  const d1 = new Date(String(dateStr).slice(0, 10) + 'T00:00:00')
  const d0 = new Date(String(todayStr).slice(0, 10) + 'T00:00:00')
  const diffDays = Math.round((d1 - d0) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return { text: `Overdue by ${Math.abs(diffDays)}d`, kind: 'bad', days: diffDays }
  if (diffDays === 0) return { text: 'Due Today', kind: 'warn', days: 0 }
  if (diffDays === 1) return { text: 'Tomorrow (+1d)', kind: 'upcoming', days: 1 }
  return { text: `In ${diffDays} days`, kind: 'good', days: diffDays }
}

export const expiryDueText = (dateStr, todayStr) => {
  if (!dateStr) return null
  if (!todayStr) todayStr = localIsoDate()
  const d1 = new Date(String(dateStr).slice(0, 10) + 'T00:00:00')
  const d0 = new Date(String(todayStr).slice(0, 10) + 'T00:00:00')
  const diffDays = Math.round((d1 - d0) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return { text: `Expired ${Math.abs(diffDays)}d ago`, kind: 'bad', days: diffDays }
  if (diffDays === 0) return { text: 'Expires Today', kind: 'warn', days: 0 }
  if (diffDays === 1) return { text: 'Expires Tomorrow', kind: 'warn', days: 1 }
  if (diffDays <= 7) return { text: `Expires in ${diffDays}d`, kind: 'warn', days: diffDays }
  if (diffDays <= 14) return { text: `Next week (+${diffDays}d)`, kind: 'upcoming', days: diffDays }
  return { text: `In ${diffDays} days`, kind: 'good', days: diffDays }
}

/**
 * Unmistakable visual customer stage classifier so Trial Expiries, New Installs,
 * Paid Active, and Paid Expired / Inactive accounts are immediately distinguishable.
 */
export const getCustomerStage = (c, todayStr) => {
  const t = todayStr || localIsoDate()
  const isPaid = c?.subscription_type === 'Paid' || Number(c?.paid) === 1 || c?.status === 'Converted to Paid'
  const endDate = c?.trial_end_date ? String(c.trial_end_date).slice(0, 10) : ''
  const lastAct = c?.last_activity ? String(c.last_activity).slice(0, 10) : ''

  let inactiveDays = null
  if (lastAct && /^\d{4}-\d{2}-\d{2}$/.test(lastAct)) {
    inactiveDays = Math.round((new Date(t + 'T00:00:00') - new Date(lastAct + 'T00:00:00')) / (1000 * 60 * 60 * 24))
  }

  if (isPaid) {
    const paidExpired = (endDate && endDate < t) || c?.user_status === 'Inactive' || (inactiveDays !== null && inactiveDays > 14)
    if (paidExpired) {
      return {
        key: 'paid_expired',
        label: '💎 Paid Expired / Inactive',
        shortLabel: 'Paid Expired',
        bg: '#fae8ff',
        color: '#86198f',
        border: '#d946ef',
        stripe: '#a21caf'
      }
    }
    return {
      key: 'paid_active',
      label: '💰 Paid Active',
      shortLabel: 'Paid Active',
      bg: '#dcfce7',
      color: '#15803d',
      border: '#22c55e',
      stripe: '#16a34a'
    }
  }

  const trialExpired = c?.status === 'Expired' || (endDate && endDate < t)
  if (trialExpired) {
    return {
      key: 'trial_expired',
      label: '🔴 Trial Expired',
      shortLabel: 'Trial Expired',
      bg: '#fee2e2',
      color: '#b91c1c',
      border: '#f87171',
      stripe: '#dc2626'
    }
  }

  if (endDate) {
    const diff = Math.round((new Date(endDate + 'T00:00:00') - new Date(t + 'T00:00:00')) / (1000 * 60 * 60 * 24))
    if (diff <= 7) {
      return {
        key: 'trial_expiring',
        label: '⏳ Trial Expiring Soon',
        shortLabel: 'Trial Expiring',
        bg: '#fef3c7',
        color: '#b45309',
        border: '#f59e0b',
        stripe: '#d97706'
      }
    }
  }

  return {
    key: 'install',
    label: '📥 Install / Trial Active',
    shortLabel: 'New Install',
    bg: '#e0f2fe',
    color: '#0369a1',
    border: '#38bdf8',
    stripe: '#0284c7'
  }
}

