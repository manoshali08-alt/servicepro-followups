import React, { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { api, dmy, dt, followupDueText, expiryDueText, getCustomerStage, makeReturnState, qs } from '../api.js'
import { useApp } from '../App.jsx'

export default function Customers() {
  const { meta, user } = useApp()
  const location = useLocation()
  const [sp, setSp] = useSearchParams()
  const get = (k) => sp.get(k) || ''
  const [q, setQ] = useState(get('q'))
  const [signupFrom, setSignupFrom] = useState(get('signup_from'))
  const [signupTo, setSignupTo] = useState(get('signup_to'))
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState(location.state?.flash || '')

  const linkState = makeReturnState(location, 'Customers')

  useEffect(() => {
    if (location.state?.flash) setSyncMsg(location.state.flash)
  }, [location.state])

  const params = {
    q: get('q'),
    status: get('status'),
    subscription: get('subscription'),
    sort: get('sort'),
    due: get('due'),
    expiry: get('expiry'),
    assigned: get('assigned'),
    import_id: get('import_id'),
    signup_from: get('signup_from'),
    signup_to: get('signup_to')
  }
  const key = JSON.stringify(params) + get('page')

  const loadData = () => {
    setErr('')
    api('/customers' + qs({ ...params, page: get('page') }))
      .then(setData)
      .catch((e) => setErr(e.message))
  }

  useEffect(() => {
    setQ(get('q'))
    setSignupFrom(get('signup_from'))
    setSignupTo(get('signup_to'))
  }, [sp])

  useEffect(() => {
    loadData()
    // eslint-disable-next-line
  }, [key])

  const set = (k, v) => {
    const n = new URLSearchParams(sp)
    v ? n.set(k, v) : n.delete(k)
    n.delete('page')
    setSp(n)
  }
  const go = (p) => {
    const n = new URLSearchParams(sp)
    n.set('page', p)
    setSp(n)
  }
  const sel = (k, label, opts, extraStyle = {}) => (
    <select
      value={get(k)}
      onChange={(e) => set(k, e.target.value)}
      style={{
        flex: '1 1 150px',
        minWidth: '135px',
        height: '38px',
        padding: '0 0.65rem',
        fontSize: '0.88rem',
        margin: 0,
        ...extraStyle
      }}
    >
      <option value="">{label}</option>
      {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  )

  const handleSyncPostHog = async () => {
    setSyncing(true)
    setSyncMsg('')
    setErr('')
    try {
      const res = await api('/posthog/sync', { method: 'POST' })
      setSyncMsg(`✓ PostHog Synced: ${res.total_fetched} users fetched (${res.added} new added, ${res.updated} updated)`)
      loadData()
    } catch (e) {
      setErr('Sync failed: ' + e.message)
    } finally {
      setSyncing(false)
    }
  }

  const handleClearAllData = async () => {
    if (!window.confirm('⚠️ WARNING: Are you sure you want to delete ALL customers, follow-ups, and imports from the database? This cannot be undone!')) {
      return
    }
    setErr('')
    setSyncMsg('')
    try {
      const res = await api('/admin/clear-data', { method: 'POST' })
      setSyncMsg(res.message)
      loadData()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <>
      <div className="row">
        <div>
          <h1>Customers {data && <span className="muted">({data.total})</span>}</h1>
          {data && (
            <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.88rem' }}>
              📲 Total Install Count: <b style={{ color: '#047857' }}>{data.total}</b>
              {(params.signup_from || params.signup_to) && (
                <span> (Filtered from <b>{params.signup_from || 'start'}</b> to <b>{params.signup_to || 'now'}</b>)</span>
              )}
            </p>
          )}
        </div>
        <span>
          <button
            type="button"
            className="btn sync-btn"
            onClick={handleSyncPostHog}
            disabled={syncing}
            title="Fetch all users & activity from PostHog using HogQL query"
          >
            {syncing ? '⏳ Syncing PostHog…' : '🔄 Sync from PostHog'}
          </button>
          <Link className="btn" to="/customers/new" state={linkState}>+ Add customer</Link>
          <Link className="btn success" to="/whatsapp" style={{ background: '#25D366', color: '#fff', borderColor: '#16a34a' }} title="Send bulk WhatsApp messages to customers">
            📢 Bulk WhatsApp
          </Link>
          <a className="btn alt" href={'/api/export' + qs({ ...params, format: 'xlsx' })}>Export Excel</a>
          <a className="btn alt" href={'/api/export' + qs({ ...params, format: 'csv' })}>Export CSV</a>
          {user && user.role === 'admin' && (
            <button
              type="button"
              className="btn danger"
              onClick={handleClearAllData}
              title="Delete all customers and follow-ups from the database"
            >
              🗑️ Clear All Data
            </button>
          )}
        </span>
      </div>

      {syncMsg && <div className="flash ok">{syncMsg}</div>}
      {err && <div className="flash error">{err}</div>}

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault()
          const n = new URLSearchParams(sp)
          if (q.trim()) n.set('q', q.trim()); else n.delete('q')
          if (signupFrom) n.set('signup_from', signupFrom); else n.delete('signup_from')
          if (signupTo) n.set('signup_to', signupTo); else n.delete('signup_to')
          n.delete('page')
          setSp(n)
        }}
        style={{
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          gridTemplateColumns: 'none',
          boxSizing: 'border-box',
          width: '100%'
        }}
      >
        <input
          type="search"
          placeholder="Search phone, name, business, city..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ flex: '2 1 200px', minWidth: '180px', height: '38px', padding: '0 0.75rem', fontSize: '0.88rem', margin: 0 }}
        />
        {sel('status', 'All follow-up statuses', meta.statuses.map((s) => [s, s]), { flex: '1 1 150px', minWidth: '140px' })}
        {sel('subscription', 'All subscriptions', [
          ['Paid', 'Paid (Subscribed)'],
          ['Trial', 'Trial'],
          ['Free', 'Free']
        ], { flex: '1 1 130px', minWidth: '120px' })}
        {sel('sort', 'Sort: Default (Top Uses)', [
          ['default', 'Paid & Top Usage first'],
          ['signup', 'Signup Date (Newest first)'],
          ['activity', 'Most Recent Activity'],
          ['recent', 'Recently Added']
        ], { flex: '1 1 160px', minWidth: '150px' })}
        {sel('due', 'Any follow-up date', [
          ['today', 'Due today'],
          ['overdue', 'Overdue'],
          ['upcoming', 'Upcoming 7 days']
        ], { flex: '1 1 130px', minWidth: '120px' })}

        {/* Compact Signup / Install Date Range */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          background: '#f8fafc',
          padding: '0 0.55rem',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          height: '38px',
          boxSizing: 'border-box',
          flex: '0 0 auto'
        }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--muted)', whiteSpace: 'nowrap' }}>📅 Signup:</span>
          <input
            type="date"
            value={signupFrom}
            onChange={(e) => {
              setSignupFrom(e.target.value)
              set('signup_from', e.target.value)
            }}
            style={{ width: '125px', height: '30px', padding: '0 0.35rem', fontSize: '0.82rem', margin: 0, border: '1px solid #cbd5e1', borderRadius: '4px' }}
            title="Signup from date"
          />
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--muted)' }}>–</span>
          <input
            type="date"
            value={signupTo}
            onChange={(e) => {
              setSignupTo(e.target.value)
              set('signup_to', e.target.value)
            }}
            style={{ width: '125px', height: '30px', padding: '0 0.35rem', fontSize: '0.82rem', margin: 0, border: '1px solid #cbd5e1', borderRadius: '4px' }}
            title="Signup to date"
          />
        </div>

        <button className="btn" style={{ height: '38px', padding: '0 1rem', fontSize: '0.88rem', margin: 0, flex: '0 0 auto' }}>
          Search
        </button>
        <button
          type="button"
          className="link"
          style={{ fontSize: '0.88rem', padding: '0 0.45rem', flex: '0 0 auto' }}
          onClick={() => { setQ(''); setSignupFrom(''); setSignupTo(''); setSp({}) }}
        >
          Clear
        </button>

        {/* Install Count badge */}
        <div
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            background: '#ecfdf5',
            border: '1px solid #10b981',
            padding: '0 0.95rem',
            borderRadius: '8px',
            color: '#065f46',
            fontWeight: 700,
            fontSize: '0.9rem',
            height: '38px',
            boxSizing: 'border-box',
            whiteSpace: 'nowrap',
            flex: '0 0 auto'
          }}
          title="Total installs / customers matching the selected filters"
        >
          <span style={{ fontSize: '1.15rem' }}>📲</span>
          <span>Install Count: <span style={{ fontSize: '1.2rem', color: '#047857', fontWeight: 800 }}>{data ? data.total : '—'}</span></span>
        </div>
      </form>

      {!data ? (
        <p className="muted">Loading…</p>
      ) : data.items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <p className="muted">No customers found matching your filters.</p>
          <button className="btn sync-btn" onClick={handleSyncPostHog} disabled={syncing}>
            {syncing ? 'Syncing…' : '🔄 Fetch from PostHog Now'}
          </button>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              marginBottom: '0.65rem',
              padding: '0.45rem 0.75rem',
              background: '#ffffff',
              border: '1px solid var(--line)',
              borderRadius: '8px',
              fontSize: '0.78rem'
            }}
          >
            <span style={{ fontWeight: 700, color: '#475569' }}>Stage Key:</span>
            <span className="badge" style={{ background: '#e0f2fe', color: '#0369a1', border: '1px solid #38bdf8' }}>📥 Install / Trial Active</span>
            <span className="badge" style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #f59e0b' }}>⏳ Trial Expiring Soon</span>
            <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #f87171' }}>🔴 Trial Expired</span>
            <span className="badge" style={{ background: '#dcfce7', color: '#15803d', border: '1px solid #22c55e' }}>💰 Paid Active</span>
            <span className="badge" style={{ background: '#fae8ff', color: '#86198f', border: '1px solid #d946ef' }}>💎 Paid Expired / Inactive</span>
          </div>

          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Business / City</th>
                  <th>Customer / Phone</th>
                  <th>Subscription</th>
                  <th>Follow-up Status</th>
                  <th>Trial / Expiry Date</th>
                  <th>App Usage</th>
                  <th>Last Active</th>
                  <th>Next follow-up</th>
                  <th>Signup / Install Date</th>
                  <th>Staff</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => {
                  const waNumber = (c.phone || '').replace(/\D/g, '')
                  const stage = getCustomerStage(c, meta?.today)
                  return (
                    <tr key={c.id} style={{ borderLeft: `4px solid ${stage.stripe}` }}>
                      <td>
                        <Link to={'/customers/' + c.id} state={linkState} style={{ fontWeight: 600 }}>
                          {c.business_name || c.distinct_id || '(no business name)'}
                        </Link>
                        {c.city && <small style={{ display: 'block', color: 'var(--muted)' }}>📍 {c.city}</small>}
                        {c.signup_stage && (
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.75rem' }}>
                            {c.signup_stage}
                          </small>
                        )}
                      </td>
                      <td>
                        <div>{c.customer_name || '—'}</div>
                        <div style={{ display: 'flex', alignItems: 'center', marginTop: '2px' }}>
                          <a href={'tel:' + c.phone} style={{ fontWeight: 500 }}>{c.phone}</a>
                          {waNumber && (
                            <a
                              href={`https://wa.me/${waNumber}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="wa-link"
                              title="Chat on WhatsApp"
                            >
                              💬 WA
                            </a>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{ background: stage.bg, color: stage.color, border: `1px solid ${stage.border}`, fontWeight: 700 }}
                        >
                          {stage.label}
                        </span>
                        <div style={{ marginTop: '3px', display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className={'badge sub-' + (c.subscription_type || 'Free').toLowerCase()} style={{ fontSize: '0.72rem' }}>
                            {c.subscription_type || 'Free'}
                          </span>
                          {c.plan_name && (
                            <small style={{ color: 'var(--muted)', fontSize: '0.74rem' }}>
                              {c.plan_name}
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={
                            'badge ' +
                            (c.status === 'Expired'
                              ? 'status-expired'
                              : c.status === 'Converted to Paid'
                              ? 'status-paid'
                              : c.status === 'Closed'
                              ? 'status-closed'
                              : 's' + meta.statuses.indexOf(c.status))
                          }
                        >
                          {c.status === 'Closed' ? '🔒 Closed' : c.status}
                        </span>
                      </td>
                      {/* Trial / Expiry End Date */}
                      <td>
                        {c.trial_end_date ? (
                          <div>
                            <span style={{ fontWeight: 600 }}>{dmy(c.trial_end_date)}</span>
                            {(() => {
                              const exp = expiryDueText(c.trial_end_date, meta.today)
                              if (!exp) return null
                              const cls = exp.kind === 'bad' ? 'status-expired' : exp.kind === 'warn' ? 's3' : exp.kind === 'upcoming' ? 's4' : 'status-paid'
                              return (
                                <span className={'badge ' + cls} style={{ display: 'block', fontSize: '0.72rem', marginTop: '2px', width: 'fit-content' }}>
                                  {exp.text}
                                </span>
                              )
                            })()}
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <span className="badge usage">
                          ⚡ {c.usage_count || 1} uses
                        </span>
                      </td>
                      <td style={{ fontSize: '0.85rem' }}>
                        {dt(c.last_activity)}
                      </td>
                      <td>
                        {c.next_followup_date ? (
                          <div>
                            <div>{dmy(c.next_followup_date)}</div>
                            {!meta.closed.includes(c.status) && (() => {
                              const due = followupDueText(c.next_followup_date, meta.today)
                              if (!due) return null
                              return (
                                <span className={'badge ' + (due.kind === 'bad' ? 'status-expired' : due.kind === 'warn' ? 's3' : 's4')} style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                                  {due.text}
                                </span>
                              )
                            })()}
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {c.signup_date ? (
                          <div>
                            <span style={{ fontWeight: 600 }}>{dmy(c.signup_date)}</span>
                            <small style={{ color: 'var(--muted)', fontSize: '0.72rem' }}>{dt(c.signup_date)}</small>
                          </div>
                        ) : c.created_at ? (
                          <div>
                            <span>{dmy(c.created_at)}</span>
                            <small style={{ color: 'var(--muted)', fontSize: '0.72rem' }}>Added: {dt(c.created_at)}</small>
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>{c.staff || '—'}</td>
                      <td>
                        <Link
                          to={'/customers/' + c.id}
                          state={linkState}
                          className="btn"
                          style={{ padding: '0.25rem 0.65rem', fontSize: '0.8rem', whiteSpace: 'nowrap', margin: 0 }}
                          title="Open customer to log call, outcome & schedule next follow-up"
                        >
                          📞 Follow up
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="row pager">
            <button className="btn alt" disabled={data.page <= 1} onClick={() => go(data.page - 1)}>
              ← Previous
            </button>
            <span className="muted">
              Page {data.page} of {data.pages} ({data.total} total · Install Count: <b>{data.total}</b>)
            </span>
            <button className="btn alt" disabled={data.page >= data.pages} onClick={() => go(data.page + 1)}>
              Next →
            </button>
          </div>
        </>
      )}
    </>
  )
}
