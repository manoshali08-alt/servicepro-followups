import React, { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { api, dmy, dt, followupDueText, getCustomerStage, makeReturnState, qs } from '../api.js'
import { useApp } from '../App.jsx'

const daysAgo = (dateStr, todayStr) => {
  if (!dateStr) return null
  const clean = String(dateStr).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null
  const base = todayStr ? new Date(todayStr + 'T00:00:00') : new Date()
  const d = new Date(clean + 'T00:00:00')
  const diff = Math.round((base - d) / (1000 * 60 * 60 * 24))
  return isNaN(diff) ? null : diff
}

export default function PaidFollowups() {
  const { meta } = useApp()
  const location = useLocation()
  const [sp, setSp] = useSearchParams()
  const get = (k, def = '') => sp.get(k) ?? def

  const activeTab = get('tab', 'active_2w')
  const days = get('days', '14')
  const selectedUser = get('user_id', 'all')
  const sortBy = get('sort', 'needs_followup')
  const page = get('page', '1')

  const [q, setQ] = useState(get('q'))
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState(location.state?.flash || '')

  useEffect(() => {
    if (location.state?.flash) setFlash(location.state.flash)
  }, [location.state])

  useEffect(() => {
    setQ(get('q'))
    // eslint-disable-next-line
  }, [sp])

  const queryObj = {
    tab: activeTab,
    days,
    user_id: selectedUser !== 'all' ? selectedUser : '',
    sort: sortBy,
    q: get('q'),
    page
  }
  const key = JSON.stringify(queryObj)

  useEffect(() => {
    setLoading(true)
    setErr('')
    api('/paid-followups' + qs(queryObj))
      .then(setData)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false))
    // eslint-disable-next-line
  }, [key])

  const setParam = (k, v) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    if (k !== 'page') n.delete('page')
    setSp(n)
  }

  const linkState = makeReturnState(location, 'Paid Follow-ups')

  const s = data?.summary || {
    all_paid: 0,
    active_2w: 0,
    needs_checkin: 0,
    inactive_2w: 0,
    due_followups: 0,
    contacted_recently: 0
  }

  const daysNum = Number(days) || 14
  const periodLabel = daysNum === 14 ? '2 Weeks' : daysNum === 7 ? '1 Week' : daysNum === 21 ? '3 Weeks' : daysNum === 30 ? '1 Month' : `${daysNum} Days`

  const tabs = [
    {
      id: 'active_2w',
      label: `✅ Active Paid (${periodLabel}+)`,
      desc: `Paid customers active in the software who joined/activated more than ${periodLabel.toLowerCase()} ago`,
      count: s.active_2w,
      color: '#059669',
      badgeBg: '#ecfdf5',
      badgeBorder: '#10b981'
    },
    {
      id: 'needs_checkin',
      label: `📞 Pending ${periodLabel} Check-in`,
      desc: `Active Paid (${periodLabel}+) customers who have not been followed up in the last ${daysNum} days`,
      count: s.needs_checkin,
      color: '#d97706',
      badgeBg: '#fffbeb',
      badgeBorder: '#f59e0b'
    },
    {
      id: 'inactive_2w',
      label: `💎 Paid Expired / Inactive (${periodLabel}+)`,
      desc: `Paid customers whose plan expired or who had no activity for ${daysNum}+ days (renewal / churn follow-up)`,
      count: s.inactive_2w,
      color: '#a21caf',
      badgeBg: '#fae8ff',
      badgeBorder: '#d946ef'
    },
    {
      id: 'due',
      label: '⏰ Follow-up Due / Overdue',
      desc: 'Paid customers with a scheduled follow-up due today or overdue',
      count: s.due_followups,
      color: '#7c3aed',
      badgeBg: '#f5f3ff',
      badgeBorder: '#8b5cf6'
    },
    {
      id: 'all',
      label: '💰 All Paid Customers',
      desc: 'All customers marked as Paid or Converted to Paid',
      count: s.all_paid,
      color: '#2563eb',
      badgeBg: '#eff6ff',
      badgeBorder: '#3b82f6'
    }
  ]

  const currentTabObj = tabs.find((t) => t.id === activeTab) || tabs[0]
  const exportHref = (fmt) => '/api/paid-followups/export' + qs({ ...queryObj, page: '', format: fmt })

  return (
    <>
      <div
        style={{
          background: 'linear-gradient(135deg, #faf5ff 0%, #f0fdf4 100%)',
          border: '1px solid #d8b4fe',
          borderLeft: '6px solid #9333ea',
          borderRadius: '12px',
          padding: '0.85rem 1.15rem',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.4rem', color: '#581c87' }}>
              <span>💎 Paid Customers &amp; Paid Expiries</span>
            </h1>
            <span style={{ background: '#9333ea', color: '#fff', padding: '0.15rem 0.6rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700 }}>
              Subscribed Paid Accounts Only
            </span>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.88rem', color: '#6b21a8' }}>
            Separate Paid check-ins ({periodLabel.toLowerCase()}+ active) and Paid Expired / Inactive accounts needing renewal or retention follow-ups.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginLeft: 'auto' }}>
          <Link className="btn success" to="/whatsapp" style={{ background: '#25D366', color: '#fff', borderColor: '#16a34a' }}>
            💬 Bulk WhatsApp
          </Link>
          <a className="btn alt" href={exportHref('xlsx')} download>
            📊 Export Excel
          </a>
          <a className="btn alt" href={exportHref('csv')} download>
            📄 Export CSV
          </a>
        </div>
      </div>

      {flash && (
        <div className="flash ok" style={{ marginBottom: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{flash}</span>
          <button type="button" className="link" onClick={() => setFlash('')}>✕</button>
        </div>
      )}
      {err && <div className="flash error">{err}</div>}

      {/* Interactive Tab Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: '0.65rem',
          marginBottom: '1rem'
        }}
      >
        {tabs.map((t) => {
          const isAct = t.id === activeTab
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setParam('tab', t.id)}
              style={{
                textAlign: 'left',
                padding: '0.8rem 0.95rem',
                borderRadius: '10px',
                border: isAct ? `2px solid ${t.badgeBorder}` : '1px solid #cbd5e1',
                background: isAct ? t.badgeBg : '#ffffff',
                cursor: 'pointer',
                boxShadow: isAct ? '0 3px 10px rgba(0,0,0,0.06)' : '0 1px 2px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <span style={{ fontWeight: 700, fontSize: '0.86rem', color: isAct ? t.color : '#334155' }}>
                  {t.label}
                </span>
              </div>
              <div style={{ fontSize: '1.55rem', fontWeight: 900, color: isAct ? t.color : '#0f172a', lineHeight: 1.1 }}>
                {t.count}
              </div>
              <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.25rem', lineHeight: 1.3 }}>
                {t.desc}
              </div>
            </button>
          )
        })}
      </div>

      {/* Active Group Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
          background: currentTabObj.badgeBg,
          border: `1px solid ${currentTabObj.badgeBorder}`,
          padding: '0.55rem 0.95rem',
          borderRadius: '8px',
          marginBottom: '0.9rem',
          color: currentTabObj.color,
          fontSize: '0.86rem',
          fontWeight: 600
        }}
      >
        <span>
          📌 <b>{currentTabObj.label}:</b> {currentTabObj.desc}
        </span>
        {data && (
          <span>
            Showing <b>{data.total}</b> Paid account{data.total === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault()
          setParam('q', q.trim())
        }}
        style={{
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.6rem',
          padding: '0.7rem 0.95rem',
          marginBottom: '1rem',
          gridTemplateColumns: 'none',
          width: '100%',
          boxSizing: 'border-box'
        }}
      >
        <input
          type="search"
          placeholder="Search phone, business, customer, city, plan..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ flex: '2 1 200px', minWidth: '180px', height: '36px', padding: '0 0.7rem', margin: 0, fontSize: '0.86rem' }}
        />

        <select
          value={days}
          onChange={(e) => setParam('days', e.target.value)}
          style={{ width: 'auto', minWidth: '145px', height: '36px', padding: '0 0.6rem', margin: 0, fontSize: '0.86rem' }}
          title="Minimum duration since activation / last activity"
        >
          <option value="7">⏱️ 1+ Week (7+ Days)</option>
          <option value="14">⏱️ 2+ Weeks (14+ Days)</option>
          <option value="21">⏱️ 3+ Weeks (21+ Days)</option>
          <option value="30">⏱️ 1+ Month (30+ Days)</option>
        </select>

        <select
          value={selectedUser}
          onChange={(e) => setParam('user_id', e.target.value)}
          style={{ width: 'auto', minWidth: '135px', height: '36px', padding: '0 0.6rem', margin: 0, fontSize: '0.86rem' }}
        >
          <option value="all">👥 All Staff</option>
          <option value="my">👤 My Assigned / Calls</option>
          <option value="none">Unassigned</option>
          {(meta?.staff || []).map((st) => (
            <option key={st.id} value={String(st.id)}>
              👤 {st.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setParam('sort', e.target.value)}
          style={{ width: 'auto', minWidth: '170px', height: '36px', padding: '0 0.6rem', margin: 0, fontSize: '0.86rem' }}
        >
          <option value="needs_followup">Sort: Not Contacted Recently</option>
          <option value="usage">Sort: Highest Usage</option>
          <option value="recent_active">Sort: Most Recently Active</option>
          <option value="least_active">Sort: Least Recently Active</option>
          <option value="oldest_joined">Sort: Oldest Paid First</option>
        </select>

        <button className="btn pri" style={{ height: '36px', padding: '0 0.9rem', margin: 0, fontSize: '0.86rem' }}>
          Search
        </button>

        <button
          type="button"
          className="link"
          style={{ fontSize: '0.85rem', padding: '0 0.4rem' }}
          onClick={() => {
            setQ('')
            setSp({ tab: activeTab, days: '14' })
          }}
        >
          Reset
        </button>
      </form>

      {/* Customer Table */}
      {loading && !data ? (
        <p className="muted">Loading paid customers follow-up list…</p>
      ) : !data || data.items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <p style={{ fontSize: '1.1rem', fontWeight: 700, color: '#334155', margin: '0 0 0.4rem' }}>
            No Paid customers found in {currentTabObj.label}
          </p>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            Try switching to "All Paid Customers" or adjusting the days filter above.
          </p>
        </div>
      ) : (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Business / City</th>
                  <th>Customer / Phone</th>
                  <th>Plan &amp; Status</th>
                  <th>Active Since</th>
                  <th>App Usage &amp; Last Active</th>
                  <th>Last Follow-up &amp; Feedback</th>
                  <th>Next Follow-up</th>
                  <th>Staff</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => {
                  const waNumber = (c.phone || '').replace(/\D/g, '')
                  const joinedDays = daysAgo(c.joined_date, data.today)
                  const activeDaysAgo = daysAgo(c.last_activity, data.today)
                  const isLowActivity = activeDaysAgo !== null && activeDaysAgo > daysNum
                  const due = c.next_followup_date ? followupDueText(c.next_followup_date, meta?.today || data.today) : null
                  const lastContactDays = daysAgo(c.last_contact_date, data.today)
                  const stage = getCustomerStage(c, data.today)

                  return (
                    <tr key={c.id} style={{ borderLeft: `4px solid ${stage.stripe}` }}>
                      <td>
                        <Link to={'/customers/' + c.id} state={linkState} style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                          {c.business_name || c.customer_name || c.distinct_id || '(no business name)'}
                        </Link>
                        {c.city && <small style={{ display: 'block', color: 'var(--muted)' }}>📍 {c.city}</small>}
                      </td>

                      <td>
                        <div style={{ fontWeight: 500 }}>{c.customer_name || '—'}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px' }}>
                          <a href={'tel:' + c.phone} style={{ fontWeight: 600, color: '#0369a1' }}>
                            {c.phone}
                          </a>
                          {waNumber && (
                            <a
                              href={`https://wa.me/${waNumber}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="wa-link"
                              title="Chat on WhatsApp"
                              style={{
                                background: '#dcfce7',
                                color: '#15803d',
                                padding: '0.1rem 0.4rem',
                                borderRadius: '4px',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                textDecoration: 'none'
                              }}
                            >
                              💬 WA
                            </a>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          <span
                            className="badge"
                            style={{ background: stage.bg, color: stage.color, border: `1px solid ${stage.border}`, fontWeight: 700 }}
                          >
                            {stage.label}
                          </span>
                        </div>
                        {c.plan_name && (
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.75rem', marginTop: '3px' }}>
                            {c.plan_name}
                          </small>
                        )}
                      </td>

                      <td>
                        <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{dmy(c.joined_date)}</div>
                        {joinedDays !== null && (
                          <span className="badge s4" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                            {joinedDays}d active
                          </span>
                        )}
                      </td>

                      <td>
                        <span className="badge usage">⚡ {c.usage_count || 0} uses</span>
                        {c.last_activity ? (
                          <div style={{ marginTop: '3px' }}>
                            <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.74rem' }}>
                              {dt(c.last_activity)}
                            </small>
                            {activeDaysAgo !== null && (
                              <span
                                className={'badge ' + (isLowActivity ? 'status-expired' : 's4')}
                                style={{ fontSize: '0.7rem', marginTop: '2px' }}
                              >
                                {activeDaysAgo === 0 ? 'Active Today' : `${activeDaysAgo}d ago`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.74rem', marginTop: '2px' }}>
                            No activity logged
                          </small>
                        )}
                      </td>

                      <td style={{ maxWidth: '250px', whiteSpace: 'normal', fontSize: '0.82rem' }}>
                        {c.last_contact_date ? (
                          <div style={{ marginBottom: '2px' }}>
                            <span style={{ fontWeight: 700, color: lastContactDays !== null && lastContactDays <= 7 ? '#059669' : '#334155' }}>
                              {dmy(c.last_contact_date)}
                            </span>
                            {lastContactDays !== null && (
                              <small style={{ color: 'var(--muted)', marginLeft: '4px' }}>
                                ({lastContactDays === 0 ? 'Today' : `${lastContactDays}d ago`})
                              </small>
                            )}
                            {c.followup_count > 0 && (
                              <small style={{ color: '#6366f1', fontWeight: 600, marginLeft: '4px' }}>
                                · {c.followup_count} call{c.followup_count > 1 ? 's' : ''}
                              </small>
                            )}
                          </div>
                        ) : (
                          <span className="badge s3" style={{ fontSize: '0.72rem', marginBottom: '3px' }}>
                            Never Contacted
                          </span>
                        )}
                        {c.feedback ? (
                          <div style={{ color: '#334155', lineHeight: 1.3 }}>💬 {c.feedback}</div>
                        ) : (
                          <span className="muted" style={{ fontSize: '0.75rem' }}>No feedback yet</span>
                        )}
                      </td>

                      <td>
                        <div style={{ marginBottom: '3px' }}>
                          <span className={'badge ' + (c.status === 'Converted to Paid' ? 'status-paid' : c.status === 'Closed' ? 'status-closed' : 's1')}>
                            {c.status}
                          </span>
                        </div>
                        {c.next_followup_date && (
                          <div>
                            <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{dmy(c.next_followup_date)}</div>
                            {due && (
                              <span className={'badge ' + (due.kind === 'bad' ? 'status-expired' : due.kind === 'warn' ? 's3' : 's4')} style={{ fontSize: '0.7rem' }}>
                                {due.text}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td>{c.staff || '—'}</td>

                      <td style={{ textAlign: 'center' }}>
                        <Link
                          to={'/customers/' + c.id}
                          state={linkState}
                          className="btn pri"
                          style={{ padding: '0.35rem 0.8rem', fontSize: '0.82rem', fontWeight: 700, whiteSpace: 'nowrap', margin: 0 }}
                          title="Open Paid customer to log follow-up call & feedback"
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
            <button className="btn alt" disabled={data.page <= 1} onClick={() => setParam('page', String(data.page - 1))}>
              ← Previous
            </button>
            <span className="muted">
              Page {data.page} of {data.pages} ({data.total} Paid customer{data.total === 1 ? '' : 's'})
            </span>
            <button className="btn alt" disabled={data.page >= data.pages} onClick={() => setParam('page', String(data.page + 1))}>
              Next →
            </button>
          </div>
        </>
      )}
    </>
  )
}
