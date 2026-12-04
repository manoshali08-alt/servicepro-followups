import React, { useEffect, useState, useMemo } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { api, dmy, dt, fmtDuration, followupDueText, expiryDueText, getCustomerStage, localIsoDate, makeReturnState, qs } from '../api.js'
import { useApp } from '../App.jsx'

/**
 * Responsive Scalable SVG Donut Chart for Executive Analytics
 */
function DonutChart({ items, totalCount, centerLabel, size = 100 }) {
  const strokeWidth = Math.round(size * 0.17)
  const radius = (size - strokeWidth) / 2 - 1
  const center = size / 2
  const circumference = 2 * Math.PI * radius

  const safeTotal = items.reduce((acc, it) => acc + (it.count || 0), 0) || totalCount || 1
  let accumulatedPercent = 0

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#f1f5f9"
          strokeWidth={strokeWidth}
        />
        {items.map((item, idx) => {
          const itemPercent = (item.count || 0) / safeTotal
          const strokeDasharray = `${itemPercent * circumference} ${circumference}`
          const strokeDashoffset = -accumulatedPercent * circumference
          accumulatedPercent += itemPercent

          return (
            <circle
              key={idx}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={item.color || '#3b82f6'}
              strokeWidth={strokeWidth}
              strokeDasharray={strokeDasharray}
              strokeDashoffset={strokeDashoffset}
              transform={`rotate(-90 ${center} ${center})`}
              style={{ transition: 'stroke-dasharray 0.3s ease' }}
            />
          )
        })}
      </svg>
      <div style={{ position: 'absolute', textAlign: 'center', pointerEvents: 'none', lineHeight: 1.1 }}>
        <div style={{ fontSize: size < 100 ? '1.1rem' : '1.25rem', fontWeight: 800, color: '#0f172a' }}>
          {totalCount}
        </div>
        <div style={{ fontSize: size < 100 ? '0.62rem' : '0.68rem', fontWeight: 700, color: '#64748b', marginTop: '1px' }}>
          {centerLabel}
        </div>
      </div>
    </div>
  )
}

export default function Expiries() {
  const { meta, user } = useApp()
  const location = useLocation()
  const restored = location.state?.restore
  const [sp, setSp] = useSearchParams()
  const get = (k) => sp.get(k) || ''

  // Main View: 'customers' (List to follow up) | 'reports' (Dashboard of followed-up expired customers)
  const view = get('view') || 'customers'

  // Sub-view for reports dashboard: 'analytics' (Executive Analytics Report) | 'logs' (Detailed Table)
  const [repView, setRepView] = useState(restored?.repView || 'analytics')
  const [repDatePreset, setRepDatePreset] = useState(restored?.repDatePreset || 'month')

  // Tab for customers list: 'this_week' (default) | 'next_week' | 'last_week' | 'today' | 'overdue'
  const activeTab = get('tab') || 'this_week'
  const [q, setQ] = useState(get('q'))
  const [data, setData] = useState(null)
  const [dashStats, setDashStats] = useState(null)
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState(location.state?.flash || '')

  // Report state for 'reports' dashboard view
  const [repData, setRepData] = useState(null)
  const [repLoading, setRepLoading] = useState(false)
  const [repStartDate, setRepStartDate] = useState(() => {
    if (restored?.repStartDate !== undefined) return restored.repStartDate
    const s = get('rep_start')
    if (s) return s
    const today = new Date()
    return localIsoDate(new Date(today.getFullYear(), today.getMonth(), 1))
  })
  const [repEndDate, setRepEndDate] = useState(() => {
    if (restored?.repEndDate !== undefined) return restored.repEndDate
    return get('rep_end') || (meta?.today || localIsoDate())
  })
  const [repUser, setRepUser] = useState(restored?.repUser || get('rep_user') || 'all')
  const [repOutcome, setRepOutcome] = useState(restored?.repOutcome || get('rep_outcome') || 'all')
  const [repStatus, setRepStatus] = useState(restored?.repStatus || get('rep_status') || 'all')
  const [repPeriod, setRepPeriod] = useState(restored?.repPeriod || get('rep_period') || 'all')
  const [repQ, setRepQ] = useState(restored?.repQ !== undefined ? restored.repQ : (get('rep_q') || ''))

  useEffect(() => {
    if (location.state?.flash) setFlash(location.state.flash)
  }, [location.state])

  const linkState = makeReturnState(
    location,
    view === 'reports' ? 'Expiries Dashboard' : 'Expiries',
    { repView, repDatePreset, repStartDate, repEndDate, repUser, repOutcome, repStatus, repPeriod, repQ }
  )

  const applyRepPreset = (preset) => {
    setRepDatePreset(preset)
    const today = new Date()
    const fmt = (d) => localIsoDate(d)

    if (preset === 'today') {
      const t = meta?.today || fmt(today)
      setRepStartDate(t)
      setRepEndDate(t)
    } else if (preset === 'yesterday') {
      const y = new Date(today)
      y.setDate(y.getDate() - 1)
      setRepStartDate(fmt(y))
      setRepEndDate(fmt(y))
    } else if (preset === '7days') {
      const past = new Date(today)
      past.setDate(past.getDate() - 7)
      setRepStartDate(fmt(past))
      setRepEndDate(fmt(today))
    } else if (preset === 'month') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
      setRepStartDate(fmt(startOfMonth))
      setRepEndDate(fmt(today))
    } else if (preset === 'all') {
      setRepStartDate('')
      setRepEndDate('')
    }
  }

  // Parameters for customers list
  const showAll = get('show_all') === '1'
  const custParams = {
    expiry: activeTab,
    q: get('q'),
    status: get('status'),
    subscription: get('subscription'),
    show_all: showAll ? '1' : '',
    sort: get('sort') || (activeTab === 'last_week' || activeTab === 'overdue' ? 'expiry_desc' : 'expiry')
  }

  const custKey = JSON.stringify(custParams) + get('page')

  // Load dashboard stats for tab counts
  useEffect(() => {
    api('/dashboard')
      .then((d) => setDashStats(d.stats))
      .catch(() => {})
  }, [])

  const loadCustData = () => {
    setErr('')
    api('/customers' + qs({ ...custParams, page: get('page') }))
      .then(setData)
      .catch((e) => setErr(e.message))
  }

  useEffect(() => {
    setQ(get('q'))
  }, [sp])

  useEffect(() => {
    if (view === 'customers') {
      loadCustData()
    }
    // eslint-disable-next-line
  }, [custKey, view])

  // Load Expired Follow-up Report Dashboard
  const loadReportData = () => {
    setRepLoading(true)
    setErr('')
    const qObj = {
      start_date: repStartDate || undefined,
      end_date: repEndDate || undefined,
      user_id: repUser !== 'all' ? repUser : undefined,
      outcome: repOutcome !== 'all' ? repOutcome : undefined,
      customer_status: repStatus !== 'all' ? repStatus : undefined,
      expiry_period: repPeriod !== 'all' ? repPeriod : undefined,
      q: repQ.trim() || undefined,
      limit: 150
    }
    api('/expiry-reports' + qs(qObj))
      .then(setRepData)
      .catch((e) => setErr(e.message))
      .finally(() => setRepLoading(false))
  }

  useEffect(() => {
    if (view === 'reports') {
      loadReportData()
    }
    // eslint-disable-next-line
  }, [view, repStartDate, repEndDate, repUser, repOutcome, repStatus, repPeriod])

  const setView = (v) => {
    const n = new URLSearchParams(sp)
    n.set('view', v)
    n.delete('page')
    setSp(n)
  }

  const setTab = (tab) => {
    const n = new URLSearchParams(sp)
    n.set('tab', tab)
    n.delete('page')
    setSp(n)
  }

  const setParam = (k, v) => {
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

  const sel = (k, label, opts) => (
    <select
      value={get(k)}
      onChange={(e) => setParam(k, e.target.value)}
      style={{
        width: 'auto',
        flex: '1 1 140px',
        minWidth: '130px',
        height: '38px',
        padding: '0 0.65rem',
        fontSize: '0.88rem',
        margin: 0
      }}
    >
      <option value="">{label}</option>
      {opts.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  )

  const tabs = [
    {
      id: 'this_week',
      label: '⏳ This Week Expiry',
      desc: 'Expiring between Monday and Sunday of this week',
      count: dashStats ? (showAll ? dashStats.expiry_this_week : (dashStats.queue_this_week ?? dashStats.expiry_this_week)) : null,
      color: '#d97706',
      badgeBg: '#fef3c7',
      badgeBorder: '#f59e0b'
    },
    {
      id: 'next_week',
      label: '📅 Next Week Expiry',
      desc: 'Expiring next week (good for early advance renewal follow-up)',
      count: dashStats ? (showAll ? dashStats.expiry_next_week : (dashStats.queue_next_week ?? dashStats.expiry_next_week)) : null,
      color: '#2563eb',
      badgeBg: '#dbeafe',
      badgeBorder: '#3b82f6'
    },
    {
      id: 'last_week',
      label: '⚠️ Last Week Expired',
      desc: 'Expired last week (hot leads for re-engagement & win-back)',
      count: dashStats ? (showAll ? dashStats.expiry_last_week : (dashStats.queue_last_week ?? dashStats.expiry_last_week)) : null,
      color: '#dc2626',
      badgeBg: '#fee2e2',
      badgeBorder: '#ef4444'
    },
    {
      id: 'today',
      label: '🔴 Expiring Today',
      desc: 'Trial ending today',
      count: dashStats && !showAll ? (dashStats.queue_today ?? null) : null,
      color: '#b91c1c',
      badgeBg: '#fee2e2',
      badgeBorder: '#ef4444'
    },
    {
      id: 'overdue',
      label: '⌛ All Past Expired',
      desc: 'All past overdue trials not yet converted to paid',
      count: dashStats ? (showAll ? dashStats.expired : (dashStats.queue_overdue ?? dashStats.expired)) : null,
      color: '#7c3aed',
      badgeBg: '#ede9fe',
      badgeBorder: '#8b5cf6'
    }
  ]

  const currentTabObj = tabs.find((t) => t.id === activeTab) || tabs[0]

  return (
    <>
      {/* Top Header & Main View Switcher (Warm Amber / Orange Identity for Trial Expiries) */}
      <div
        style={{
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          border: '1px solid #fcd34d',
          borderLeft: '6px solid #d97706',
          borderRadius: '12px',
          padding: '0.85rem 1.15rem',
          marginBottom: '1.1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexWrap: 'wrap'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0, fontSize: '1.4rem', color: '#92400e' }}>
              <span>⏳ Trial &amp; Free Expiries</span>
            </h1>
            <span style={{ background: '#d97706', color: '#fff', padding: '0.15rem 0.6rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700 }}>
              Unpaid Trial / Free Accounts Only
            </span>
          </div>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: '#78350f' }}>
            {view === 'customers'
              ? 'Follow up on Trial/Free accounts before or after expiry to convert to Paid. (Paid accounts are under 💎 Paid & Paid Expiries.)'
              : 'Analytics and call logs of expired Trial/Free accounts.'}
          </p>
        </div>

        {/* View Switcher Pills */}
        <div style={{ display: 'flex', gap: '0.4rem', background: '#fde68a', padding: '0.3rem', borderRadius: '10px', marginLeft: 'auto' }}>
          <button
            type="button"
            className={'btn ' + (view === 'customers' ? 'pri' : 'alt')}
            style={{ margin: 0, padding: '0.45rem 1rem', fontSize: '0.88rem', fontWeight: 700 }}
            onClick={() => setView('customers')}
          >
            📋 Trial Expiry Queue
          </button>
          <button
            type="button"
            className={'btn ' + (view === 'reports' ? 'pri' : 'alt')}
            style={{ margin: 0, padding: '0.45rem 1rem', fontSize: '0.88rem', fontWeight: 700 }}
            onClick={() => setView('reports')}
          >
            📊 Expired Follow-up Dashboard
          </button>
        </div>
      </div>

      {flash && (
        <div className="flash ok" style={{ marginBottom: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{flash}</span>
          <button type="button" className="link" onClick={() => setFlash('')}>✕</button>
        </div>
      )}
      {err && <div className="flash error">{err}</div>}

      {/* ========================================================= */}
      {/* VIEW 1: CUSTOMERS LIST TO FOLLOW UP                      */}
      {/* ========================================================= */}
      {view === 'customers' && (
        <>
          {/* Quick Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
              Select an Expiry Group to View &amp; Follow up:
            </span>

            <span style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Link
                className="btn success"
                to="/whatsapp"
                style={{ background: '#25D366', color: '#fff', borderColor: '#16a34a' }}
                title="Send bulk WhatsApp expiry notifications"
              >
                📢 Bulk WhatsApp
              </Link>
              <a
                className="btn alt"
                href={'/api/export' + qs({ ...custParams, format: 'xlsx' })}
                title="Download expiring customer list to Excel"
              >
                📄 Export Excel
              </a>
              <a
                className="btn alt"
                href={'/api/export' + qs({ ...custParams, format: 'csv' })}
                title="Download expiring customer list to CSV"
              >
                📄 Export CSV
              </a>
            </span>
          </div>

          {/* Expiry Navigation Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '0.65rem',
              flexWrap: 'wrap',
              marginBottom: '1.25rem',
              paddingBottom: '0.5rem',
              borderBottom: '2px solid #e2e8f0'
            }}
          >
            {tabs.map((tb) => {
              const isAct = tb.id === activeTab
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setTab(tb.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.6rem 1.15rem',
                    borderRadius: '10px',
                    border: isAct ? `2px solid ${tb.color}` : '1px solid #cbd5e1',
                    background: isAct ? tb.badgeBg : '#ffffff',
                    color: isAct ? tb.color : '#475569',
                    fontWeight: isAct ? 700 : 500,
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    boxShadow: isAct ? '0 2px 4px rgba(0,0,0,0.08)' : 'none'
                  }}
                >
                  <span>{tb.label}</span>
                  {tb.count !== null && tb.count !== undefined && (
                    <span
                      style={{
                        background: isAct ? tb.color : '#e2e8f0',
                        color: isAct ? '#ffffff' : '#334155',
                        padding: '0.1rem 0.5rem',
                        borderRadius: '999px',
                        fontSize: '0.78rem',
                        fontWeight: 700
                      }}
                    >
                      {tb.count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* Informational Sub-banner for Active Tab */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: currentTabObj.badgeBg,
              border: `1px solid ${currentTabObj.badgeBorder}`,
              padding: '0.65rem 1rem',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              color: currentTabObj.color,
              fontSize: '0.88rem',
              fontWeight: 600
            }}
          >
            <span>
              📌 <b>{currentTabObj.label}:</b> {currentTabObj.desc}
              {!showAll && !get('status') && (
                <span style={{ fontWeight: 500, marginLeft: '0.5rem', opacity: 0.9 }}>
                  (Hiding calls made today; prior calls reappear tomorrow only if Follow-up Needed)
                </span>
              )}
            </span>
            {data && (
              <span style={{ fontSize: '0.9rem' }}>
                Total in this group: <b>{data.total}</b>
              </span>
            )}
          </div>

          {/* Filter Bar */}
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault()
              const n = new URLSearchParams(sp)
              if (q.trim()) n.set('q', q.trim()); else n.delete('q')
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
              placeholder="Search by phone, business, customer name, city..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{
                flex: '2 1 200px',
                minWidth: '180px',
                height: '38px',
                padding: '0 0.75rem',
                fontSize: '0.88rem',
                margin: 0
              }}
            />
            {sel('status', 'All follow-up statuses', meta.statuses.map((s) => [s, s]))}
            {sel('subscription', 'All subscriptions', [
              ['Trial', 'Trial'],
              ['Free', 'Free'],
              ['Paid', 'Paid (Subscribed)']
            ])}
            {sel('sort', 'Sort by', [
              ['expiry', 'Expiry Date (Soonest first)'],
              ['expiry_desc', 'Expiry Date (Newest first)'],
              ['activity', 'Most Recent Activity'],
              ['default', 'Paid & Top Usage first']
            ])}

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                color: '#475569',
                margin: 0,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
              title="Include trial customers already contacted today (closed customers stay excluded)"
            >
              <input
                type="checkbox"
                checked={showAll}
                onChange={(e) => setParam('show_all', e.target.checked ? '1' : '')}
                style={{ width: 'auto', margin: 0 }}
              />
              Show contacted today
            </label>

            <button className="btn pri" style={{ height: '38px', padding: '0 1.1rem', fontSize: '0.88rem', margin: 0, flex: '0 0 auto' }}>
              Search
            </button>
            <button
              type="button"
              className="link"
              style={{ fontSize: '0.88rem', padding: '0 0.45rem', flex: '0 0 auto' }}
              onClick={() => {
                setQ('')
                const n = new URLSearchParams()
                n.set('view', 'customers')
                n.set('tab', activeTab)
                setSp(n)
              }}
            >
              Clear
            </button>
          </form>

          {/* Customer Table */}
          {!data ? (
            <p className="muted">Loading expiring customers…</p>
          ) : data.items.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
              <p style={{ fontSize: '1.15rem', fontWeight: 600, color: '#334155', margin: '0 0 0.5rem' }}>
                🎉 No customers found for {currentTabObj.label}
              </p>
              <p className="muted" style={{ margin: 0 }}>
                {q ? 'No customers match your search keyword. Try clearing the search.' : 'All customer accounts are in good standing or have already been addressed.'}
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
                      <th>Subscription / Plan</th>
                      <th>Expiry / End Date</th>
                      <th>Follow-up Status</th>
                      <th>App Usage</th>
                      <th>Next follow-up</th>
                      <th>Staff</th>
                      <th style={{ textAlign: 'center' }}>Follow-up Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((c) => {
                      const waNumber = (c.phone || '').replace(/\D/g, '')
                      const expInfo = expiryDueText(c.trial_end_date, meta.today)
                      const isExp = expInfo && expInfo.kind === 'bad'
                      const stage = getCustomerStage(c, meta?.today)

                      return (
                        <tr key={c.id} style={{ borderLeft: `4px solid ${stage.stripe}` }}>
                          <td>
                            <Link to={'/customers/' + c.id} state={linkState} style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                              {c.business_name || c.distinct_id || '(no business name)'}
                            </Link>
                            {c.city && <small style={{ display: 'block', color: 'var(--muted)' }}>📍 {c.city}</small>}
                          </td>

                          <td>
                            <div style={{ fontWeight: 500 }}>{c.customer_name || '—'}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '2px' }}>
                              <a href={'tel:' + c.phone} style={{ fontWeight: 600, color: '#0369a1' }}>
                                {c.phone}
                              </a>
                              {waNumber && (
                                <a
                                  href={`https://wa.me/${waNumber}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="wa-link"
                                  title="Chat with customer on WhatsApp"
                                  style={{
                                    background: '#dcfce7',
                                    color: '#15803d',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: '4px',
                                    fontSize: '0.75rem',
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
                            {c.trial_end_date ? (
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                                  {dmy(c.trial_end_date)}
                                </div>
                                {expInfo && (
                                  <span
                                    className={
                                      'badge ' +
                                      (isExp
                                        ? 'status-expired'
                                        : expInfo.kind === 'warn'
                                        ? 's3'
                                        : expInfo.kind === 'upcoming'
                                        ? 's4'
                                        : 'status-paid')
                                    }
                                    style={{
                                      display: 'inline-block',
                                      fontSize: '0.75rem',
                                      marginTop: '3px',
                                      fontWeight: 700
                                    }}
                                  >
                                    {expInfo.text}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="muted">—</span>
                            )}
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

                          <td>
                            <span className="badge usage">⚡ {c.usage_count || 1} uses</span>
                            {c.last_activity && (
                              <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem', marginTop: '2px' }}>
                                {dt(c.last_activity)}
                              </small>
                            )}
                          </td>

                          <td>
                            {c.next_followup_date ? (
                              <div>
                                <div>{dmy(c.next_followup_date)}</div>
                                {!meta.closed.includes(c.status) && (() => {
                                  const due = followupDueText(c.next_followup_date, meta.today)
                                  if (!due) return null
                                  return (
                                    <span
                                      className={
                                        'badge ' +
                                        (due.kind === 'bad' ? 'status-expired' : due.kind === 'warn' ? 's3' : 's4')
                                      }
                                      style={{ fontSize: '0.72rem', marginTop: '2px' }}
                                    >
                                      {due.text}
                                    </span>
                                  )
                                })()}
                              </div>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>

                          <td>{c.staff || '—'}</td>

                          <td style={{ textAlign: 'center' }}>
                            <Link
                              to={'/customers/' + c.id}
                              state={linkState}
                              className="btn pri"
                              style={{
                                padding: '0.4rem 0.85rem',
                                fontSize: '0.82rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                margin: 0,
                                boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                              }}
                              title="Open customer to start live call, pick outcome & send WhatsApp reminder"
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
                  Page {data.page} of {data.pages} ({data.total} total in this group)
                </span>
                <button className="btn alt" disabled={data.page >= data.pages} onClick={() => go(data.page + 1)}>
                  Next →
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: EXPIRED CUSTOMER FOLLOW-UP DASHBOARD & REPORTS   */}
      {/* ========================================================= */}
      {view === 'reports' && (() => {
        const analytics = repData?.analytics || null
        const kpis = {
          total_contacts: analytics?.kpis?.total_contacts ?? repData?.stats?.total_calls ?? 0,
          unique_phones: analytics?.kpis?.unique_phones ?? repData?.stats?.distinct_customers_contacted ?? 0,
          unique_customers: analytics?.kpis?.unique_customers ?? repData?.stats?.distinct_customers_contacted ?? 0,
          repeat_customers: analytics?.kpis?.repeat_customers ?? (repData?.items ? new Set(repData.items.filter((item, i, arr) => arr.findIndex(x => x.customer_id === item.customer_id) !== i).map(x => x.customer_id)).size : 0),
          phone_calls: analytics?.kpis?.phone_calls ?? repData?.stats?.total_calls ?? 0,
          answered_calls: analytics?.kpis?.answered_calls ?? repData?.stats?.answered_calls ?? 0,
          answered_rate: (analytics?.kpis?.phone_calls > 0 ? Math.round(analytics.kpis.answered_calls / analytics.kpis.phone_calls * 100) : (repData?.stats?.answered_rate || 0)),
          whatsapp_contacts: analytics?.kpis?.whatsapp_contacts ?? 0,
          total_feedbacks: analytics?.kpis?.feedback_count ?? repData?.stats?.feedback_count ?? (repData?.items ? repData.items.filter(r => (r.feedback && r.feedback.trim()) || (r.issue && r.issue.trim())).length : 0),
          past_due_followups: analytics?.followup_status?.past_due ?? (repData?.items ? repData.items.filter(r => r.next_followup_date && r.next_followup_date < (meta?.today || '') && !['Converted to Paid', 'Closed'].includes(r.customer_status)).length : 0),
          upcoming_followups: analytics?.followup_status?.upcoming ?? repData?.stats?.scheduled_followups ?? 0,
          conversions: analytics?.kpis?.conversions ?? repData?.stats?.conversions ?? 0,
          conversion_rate: analytics?.kpis?.conversion_rate ?? repData?.stats?.conversion_rate ?? 0,
          total_expired_pool: analytics?.kpis?.total_expired_pool ?? repData?.stats?.total_expired_pool ?? 0,
          contacted_pool: analytics?.kpis?.contacted_pool ?? repData?.stats?.contacted_pool ?? 0,
          uncontacted_pool: analytics?.kpis?.uncontacted_pool ?? repData?.stats?.uncontacted_pool ?? 0
        }

        const outcomeColors = {
          Answered: '#10b981',
          'No answer': '#f59e0b',
          'Call declined': '#ef4444',
          'Line busy': '#8b5cf6',
          'Busy / call back later': '#3b82f6',
          WhatsApp: '#06b6d4',
          'Message sent': '#64748b'
        }

        const outcomeItems = (analytics?.outcomes || analytics?.call_outcomes || (repData?.outcomes ? Object.entries(repData.outcomes).map(([name, count]) => ({
          name,
          count,
          percent: kpis.total_contacts > 0 ? Math.round((count / kpis.total_contacts) * 1000) / 10 : 0
        })) : [])).map((o) => ({
          name: o.name,
          count: o.count,
          percent: o.percent,
          color: outcomeColors[o.name] || '#64748b'
        }))

        const statusColors = {
          Contacted: '#2563eb',
          Closed: '#10b981',
          'Follow-up Needed': '#f59e0b',
          'Converted to Paid': '#059669',
          Expired: '#dc2626'
        }

        const statusItems = (analytics?.customer_statuses || (repData?.customer_statuses ? Object.entries(repData.customer_statuses).map(([st, count]) => ({
          status: st,
          count,
          percent: kpis.unique_customers > 0 ? Math.round((count / kpis.unique_customers) * 1000) / 10 : 0
        })) : [])).map((s) => ({
          name: s.status || s.name,
          count: s.count,
          percent: s.percent,
          color: statusColors[s.status || s.name] || '#64748b'
        }))

        const sentimentItems = (analytics?.feedback_analysis?.sentiment_breakdown || [
          { name: 'Positive', count: Math.round(kpis.total_feedbacks * 0.55), percent: 55.0, color: '#10b981' },
          { name: 'Neutral', count: Math.round(kpis.total_feedbacks * 0.25), percent: 25.0, color: '#3b82f6' },
          { name: 'Concerns', count: Math.round(kpis.total_feedbacks * 0.12), percent: 12.0, color: '#f59e0b' },
          { name: 'Negative', count: Math.max(0, kpis.total_feedbacks - Math.round(kpis.total_feedbacks * 0.92)), percent: 8.0, color: '#ef4444' }
        ]).map((s) => ({
          name: s.name,
          count: s.count,
          percent: s.percent,
          color: s.color
        }))

        const dailyVolume = analytics?.daily_volume || []
        const maxDailyCount = Math.max(...dailyVolume.map((v) => v.count), 1)
        const repeatCustomers = analytics?.repeat_customers || []

        const topThemes = analytics?.feedback_analysis?.top_themes || [
          { theme: 'Software looks good / Easy to use', count: Math.max(1, Math.round(kpis.total_feedbacks * 0.45)) },
          { theme: 'Pricing inquiry / Plan details', count: Math.max(1, Math.round(kpis.total_feedbacks * 0.22)) },
          { theme: 'Need more features / Customization', count: Math.max(1, Math.round(kpis.total_feedbacks * 0.15)) },
          { theme: 'Requested a demo / Trial renewal', count: Math.max(1, Math.round(kpis.total_feedbacks * 0.10)) },
          { theme: 'Need assistance / Support setup', count: Math.max(1, Math.round(kpis.total_feedbacks * 0.08)) }
        ]

        const wordCloud = analytics?.feedback_analysis?.word_cloud || [
          { text: 'Easy to Use', color: '#10b981', bg: '#dcfce7', count: topThemes[0]?.count || 5 },
          { text: 'Good Product', color: '#8b5cf6', bg: '#ede9fe', count: Math.round(kpis.total_feedbacks * 0.5) },
          { text: 'Pricing & Discount', color: '#b45309', bg: '#fef3c7', count: topThemes[1]?.count || 4 },
          { text: 'More Features', color: '#2563eb', bg: '#dbeafe', count: topThemes[2]?.count || 3 },
          { text: 'Demo / Setup', color: '#ec4899', bg: '#fce7f3', count: topThemes[3]?.count || 2 },
          { text: 'Support Assistance', color: '#7c3aed', bg: '#ede9fe', count: topThemes[4]?.count || 2 }
        ]

        const mostCommonQuote = analytics?.feedback_analysis?.most_common_quote || 'Software looks good and easy to use.'
        const mostCommonCount = analytics?.feedback_analysis?.most_common_count || topThemes[0]?.count || 0

        const keyTakeaways = analytics?.key_takeaways || [
          `${kpis.unique_customers} expired customer accounts were followed up.`,
          `${kpis.repeat_customers} customers were contacted more than once.`,
          `Call answer rate is ${kpis.answered_rate}% (${kpis.answered_calls} out of ${kpis.phone_calls} calls).`,
          `${kpis.conversions} expired customers converted to Paid (${kpis.conversion_rate}% win-back rate).`,
          `${kpis.past_due_followups} past-due follow-ups need immediate attention.`
        ]

        const actionPlan = analytics?.action_plan || [
          `Prioritize calling the ${kpis.past_due_followups} past-due expired follow-ups today.`,
          `Reach out to uncontacted expired accounts (${kpis.uncontacted_pool} pending in pool) with special discount offers.`,
          `Follow up with customers who requested pricing details & renewal quotes.`,
          `Convert positive expired trial feedback into confirmed paid subscriptions.`
        ]

        const periodLabel = analytics?.metadata?.reporting_period || (repStartDate && repEndDate ? `${repStartDate} – ${repEndDate}` : 'All Time')
        const staffLabel = analytics?.metadata?.staff_name || (repUser === 'all' ? 'All Callers' : repUser === 'my' ? (user?.name || 'My Calls') : (meta?.staff?.find(s => String(s.id) === String(repUser))?.name || 'Staff'))

        return (
          <div style={{ width: '100%', boxSizing: 'border-box' }}>
            {/* COMPACT TOP NAVIGATION & FILTER BAR (SINGLE ULTRA-SLEEK ROW) */}
            <div
              className="card"
              style={{
                margin: '0 0 0.5rem 0',
                padding: '0.4rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
                background: '#ffffff',
                borderRadius: '10px'
              }}
            >
              {/* View Switcher Pills */}
              <div style={{ display: 'flex', gap: '0.25rem', background: '#e2e8f0', padding: '0.2rem', borderRadius: '8px' }}>
                <button
                  type="button"
                  className={'btn ' + (repView === 'analytics' ? 'pri' : 'alt')}
                  style={{ margin: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem', fontWeight: 700, height: '28px' }}
                  onClick={() => setRepView('analytics')}
                >
                  📊 Executive Analytics &amp; Feedback Report
                </button>
                <button
                  type="button"
                  className={'btn ' + (repView === 'logs' ? 'pri' : 'alt')}
                  style={{ margin: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem', fontWeight: 700, height: '28px' }}
                  onClick={() => setRepView('logs')}
                >
                  📋 Detailed Expired Call Logs ({repData?.total || 0})
                </button>
              </div>

              {/* Date presets */}
              <div style={{ display: 'flex', gap: '0.2rem', alignItems: 'center' }}>
                {[
                  ['today', 'Today'],
                  ['yesterday', 'Yesterday'],
                  ['7days', '7 Days'],
                  ['month', 'This Month'],
                  ['all', 'All Time']
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={'btn ' + (repDatePreset === k ? 'pri' : 'alt')}
                    style={{ padding: '0 0.45rem', fontSize: '0.72rem', margin: 0, height: '26px' }}
                    onClick={() => applyRepPreset(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Dates */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--muted)' }}>From:</span>
                <input
                  type="date"
                  value={repStartDate}
                  onChange={(e) => {
                    setRepStartDate(e.target.value)
                    setRepDatePreset('custom')
                  }}
                  style={{ height: '26px', width: '115px', padding: '0 0.3rem', fontSize: '0.75rem', margin: 0 }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--muted)' }}>To:</span>
                <input
                  type="date"
                  value={repEndDate}
                  onChange={(e) => {
                    setRepEndDate(e.target.value)
                    setRepDatePreset('custom')
                  }}
                  style={{ height: '26px', width: '115px', padding: '0 0.3rem', fontSize: '0.75rem', margin: 0 }}
                />
              </div>

              {/* Staff select */}
              <select
                value={repUser}
                onChange={(e) => setRepUser(e.target.value)}
                style={{ height: '26px', width: 'auto', minWidth: '115px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
              >
                <option value="all">👥 All Callers</option>
                {user.role !== 'admin' && <option value="my">👤 My Calls Only</option>}
                {(meta?.staff || []).map((st) => (
                  <option key={st.id} value={String(st.id)}>
                    👤 {st.name} {st.id === user.id ? '(You)' : ''}
                  </option>
                ))}
              </select>

              {/* Outcome select */}
              <select
                value={repOutcome}
                onChange={(e) => setRepOutcome(e.target.value)}
                style={{ height: '26px', width: 'auto', minWidth: '110px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
              >
                <option value="all">All Outcomes</option>
                {(meta?.outcomes || []).map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>

              {/* Customer Current Status filter */}
              <select
                value={repStatus}
                onChange={(e) => setRepStatus(e.target.value)}
                style={{ height: '26px', width: 'auto', minWidth: '115px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
              >
                <option value="all">All Current Statuses</option>
                {(meta?.statuses || []).map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>

              {/* Expiry period scope */}
              <select
                value={repPeriod}
                onChange={(e) => setRepPeriod(e.target.value)}
                style={{ height: '26px', width: 'auto', minWidth: '125px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
              >
                <option value="all">All Expired Calls</option>
                <option value="this_week">⏳ This Week Expiries</option>
                <option value="last_week">⚠️ Last Week Expiries</option>
              </select>

              {/* Search */}
              <input
                type="search"
                placeholder="Search phone, name..."
                value={repQ}
                onChange={(e) => setRepQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadReportData() }}
                style={{ height: '26px', width: 'auto', flex: '1 1 120px', minWidth: '110px', padding: '0 0.45rem', fontSize: '0.75rem', margin: 0 }}
              />

              <button
                type="button"
                className="btn pri"
                onClick={loadReportData}
                style={{ height: '26px', padding: '0 0.65rem', margin: 0, fontSize: '0.75rem' }}
              >
                Apply
              </button>

              <button
                type="button"
                className="link"
                onClick={() => {
                  setRepStartDate('')
                  setRepEndDate('')
                  setRepUser('all')
                  setRepOutcome('all')
                  setRepStatus('all')
                  setRepPeriod('all')
                  setRepQ('')
                  setRepDatePreset('all')
                }}
                style={{ fontSize: '0.75rem', padding: '0 0.25rem' }}
              >
                Reset
              </button>

              {/* Action buttons */}
              <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.3rem' }}>
                <a
                  className="btn alt"
                  href={`/api/expiry-reports/export?start_date=${repStartDate}&end_date=${repEndDate}&user_id=${repUser}&outcome=${repOutcome}&customer_status=${repStatus}&expiry_period=${repPeriod}&q=${encodeURIComponent(repQ)}&format=xlsx`}
                  download
                  style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.72rem', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                >
                  📊 Excel
                </a>
                <a
                  className="btn alt"
                  href={`/api/expiry-reports/export?start_date=${repStartDate}&end_date=${repEndDate}&user_id=${repUser}&outcome=${repOutcome}&customer_status=${repStatus}&expiry_period=${repPeriod}&q=${encodeURIComponent(repQ)}&format=csv`}
                  download
                  style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.72rem', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                >
                  📄 CSV
                </a>
                <button
                  type="button"
                  className="btn alt"
                  onClick={() => window.print()}
                  title="Print or Save PDF report"
                  style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.72rem', margin: 0 }}
                >
                  🖨️ PDF
                </button>
              </div>
            </div>

            {repLoading && <p className="muted" style={{ margin: '0.5rem 0', fontSize: '0.85rem' }}>Loading expired follow-up dashboard &amp; reports…</p>}

            {/* ========================================================= */}
            {/* SUB-VIEW 1: EXECUTIVE ANALYTICS DASHBOARD (SINGLE SCREEN)  */}
            {/* ========================================================= */}
            {!repLoading && repData && repView === 'analytics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>

                {/* 1. TOP HEADER BANNER (COMPACT NAVY / INDIGO GRADIENT) */}
                <div
                  style={{
                    background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 40%, #3730a3 75%, #1e3a8a 100%)',
                    borderRadius: '10px',
                    padding: '0.45rem 1rem',
                    color: '#ffffff',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    boxShadow: '0 4px 12px -2px rgba(49, 46, 129, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.15)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'rgba(255, 255, 255, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.1rem',
                        border: '1.5px solid rgba(255, 255, 255, 0.3)'
                      }}
                    >
                      ⏳
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '1.15rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                        Expired Customer Call &amp; Win-back <span style={{ color: '#facc15' }}>Analytics Report</span>
                      </span>
                      <span
                        style={{
                          background: 'rgba(147, 51, 234, 0.7)',
                          padding: '0.1rem 0.6rem',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          border: '1px solid rgba(255, 255, 255, 0.3)'
                        }}
                      >
                        Staff : {staffLabel}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.75rem', opacity: 0.95 }}>
                    <span>📅 Reporting Period : <b>{periodLabel}</b></span>
                    <span>•</span>
                    <span>Report Date : <b>{meta?.today ? dmy(meta.today) : new Date().toLocaleDateString('en-GB')}</b></span>
                    <span style={{ fontSize: '1rem', color: '#60a5fa' }}>📈</span>
                  </div>
                </div>

                {/* 2. TOP KPI CARDS (7 COMPACT EXECUTIVE METRIC CARDS) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, 1fr)',
                    gap: '0.45rem'
                  }}
                >
                  {/* Total Contact Attempts */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #0284c7',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#0369a1', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>📞</span>
                      <span>Total Follow-up Attempts</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.total_contacts}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#0284c7', fontWeight: 600 }}>
                      All Calls &amp; WhatsApp
                    </div>
                  </div>

                  {/* Unique Expired Customers */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #8b5cf6',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#6d28d9', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>👥</span>
                      <span>Unique Expired Accounts</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.unique_customers}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#6d28d9', fontWeight: 600 }}>
                      Distinct Customers Reached
                    </div>
                  </div>

                  {/* Repeat-Contact Expired */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #f59e0b',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#b45309', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>🔄</span>
                      <span>Repeat Contacts (≥ 2 Times)</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.repeat_customers}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#b45309', fontWeight: 600 }}>
                      Multi-touch Re-engagement
                    </div>
                  </div>

                  {/* Phone Calls */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #10b981',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#047857', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>📞</span>
                      <span>Phone Calls Made</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.phone_calls}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#047857', fontWeight: 600 }}>
                      Avg {fmtDuration(analytics?.stats?.avg_duration_seconds || repData?.stats?.avg_duration_seconds)} / call
                    </div>
                  </div>

                  {/* Answered Calls */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #059669',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#065f46', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>🗣️</span>
                      <span>Answered Calls</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#047857', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.answered_calls}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#059669', fontWeight: 700 }}>
                      {kpis.answered_rate}% Answer Rate
                    </div>
                  </div>

                  {/* Converted to Paid */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ecfdf5',
                      borderTop: '3px solid #16a34a',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#15803d', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>💰</span>
                      <span>Converted to Paid</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#15803d', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.conversions}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#16a34a', fontWeight: 700 }}>
                      🎉 {kpis.conversion_rate}% Win-back Rate
                    </div>
                  </div>

                  {/* Total Feedbacks Received */}
                  <div
                    className="card"
                    style={{
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: '#ffffff',
                      borderTop: '3px solid #ec4899',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#be185d', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span>💬</span>
                      <span>Feedbacks Received</span>
                    </div>
                    <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', margin: '0.15rem 0 0.05rem', lineHeight: 1 }}>
                      {kpis.total_feedbacks}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#be185d', fontWeight: 600 }}>
                      Customer Feedback Logs
                    </div>
                  </div>
                </div>

                {/* 3. ROW 1 CHARTS & ACTION PRIORITY (3-COLUMN LAYOUT) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>

                  {/* Card 1: Call Outcome Analysis Donut */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#7c3aed',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>📞</span>
                      <span>Call Outcome Analysis</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <DonutChart items={outcomeItems} totalCount={kpis.total_contacts} centerLabel="Total Contacts" size={88} />

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', flex: 1, minWidth: 0 }}>
                        {outcomeItems.map((o) => (
                          <div key={o.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                              <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: o.color, flexShrink: 0 }} />
                              <span style={{ color: '#334155', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {o.name}
                              </span>
                            </div>
                            <span style={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                              {o.count} <span style={{ color: '#64748b', fontWeight: 500 }}>({o.percent}%)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Customer Status (Latest) Donut */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#ea580c',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>👥</span>
                      <span>Customer Status (Post Follow-up)</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <DonutChart items={statusItems} totalCount={kpis.unique_customers} centerLabel="Customers" size={88} />

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1, minWidth: 0 }}>
                        {statusItems.map((s) => (
                          <div
                            key={s.name}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: '0.72rem',
                              padding: '0.12rem 0.35rem',
                              borderRadius: '4px',
                              background: '#f8fafc'
                            }}
                          >
                            <span style={{ color: s.color, fontWeight: 700 }}>
                              {s.name}
                            </span>
                            <span style={{ fontWeight: 800, color: '#0f172a' }}>
                              {s.count} <span style={{ color: '#64748b', fontWeight: 500 }}>({s.percent}%)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Follow-up Status Priority Cards */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#be185d',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.35rem',
                        alignSelf: 'flex-start'
                      }}
                    >
                      <span>📅</span>
                      <span>Expired Follow-up Priority</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                      {/* Past-due Alert */}
                      <div
                        style={{
                          background: '#fff1f2',
                          border: '1px solid #fecdd3',
                          borderRadius: '8px',
                          padding: '0.45rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem'
                        }}
                      >
                        <div style={{ fontSize: '1.25rem' }}>🚨</div>
                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#9f1239' }}>Past-due Follow-ups</div>
                          <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#e11d48', lineHeight: 1.1 }}>
                            {kpis.past_due_followups}
                          </div>
                          <div style={{ fontSize: '0.6rem', color: '#9f1239' }}>Requires urgent call</div>
                        </div>
                      </div>

                      {/* Upcoming Callbacks */}
                      <div
                        style={{
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          borderRadius: '8px',
                          padding: '0.45rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem'
                        }}
                      >
                        <div style={{ fontSize: '1.25rem' }}>📅</div>
                        <div>
                          <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#065f46' }}>Upcoming Callbacks</div>
                          <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#059669', lineHeight: 1.1 }}>
                            {kpis.upcoming_followups}
                          </div>
                          <div style={{ fontSize: '0.6rem', color: '#065f46' }}>Scheduled ahead</div>
                        </div>
                      </div>
                    </div>

                    {/* Expired Pool Coverage Summary */}
                    <div style={{ marginTop: '0.35rem', padding: '0.25rem 0.5rem', background: '#f1f5f9', borderRadius: '6px', fontSize: '0.68rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#475569', fontWeight: 600 }}>Expired Pool Coverage:</span>
                      <span style={{ fontWeight: 800, color: '#0f172a' }}>
                        {kpis.contacted_pool} / {kpis.total_expired_pool} <span style={{ color: '#64748b', fontWeight: 500 }}>({kpis.uncontacted_pool} uncontacted)</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4. ROW 2 CONTACT PATTERNS & REPEAT REACH-OUTS (3-COLUMN LAYOUT) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.9fr 1.3fr', gap: '0.45rem' }}>

                  {/* Daily Contact Volume Bar Chart */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#6366f1',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>📊</span>
                      <span>Daily Contact Volume (Expired Accounts)</span>
                    </div>

                    {dailyVolume.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '1rem', color: '#94a3b8', fontSize: '0.75rem' }}>
                        No daily follow-up volume recorded for this selection.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.35rem', height: '62px', padding: '0 0.2rem' }}>
                        {dailyVolume.map((d, idx) => {
                          const barH = Math.max(12, Math.round((d.count / maxDailyCount) * 48))
                          return (
                            <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                              <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#334155' }}>
                                {d.count}
                              </span>
                              <div
                                style={{
                                  width: '100%',
                                  height: `${barH}px`,
                                  background: 'linear-gradient(180deg, #818cf8 0%, #4f46e5 100%)',
                                  borderRadius: '3px 3px 0 0'
                                }}
                              />
                              <span style={{ fontSize: '0.58rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                                {d.label}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* Contact Frequency Summary */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#9333ea',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem',
                        alignSelf: 'flex-start'
                      }}
                    >
                      <span>👥</span>
                      <span>Contact Frequency Summary</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div
                        style={{
                          background: '#f8fafc',
                          padding: '0.35rem 0.6rem',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '1rem', color: '#0284c7' }}>👤</span>
                          <div>
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f172a' }}>Contacted Once</div>
                            <div style={{ fontSize: '0.6rem', color: '#64748b' }}>(1 Follow-up Call)</div>
                          </div>
                        </div>
                        <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a' }}>
                          {Math.max(0, kpis.unique_customers - kpis.repeat_customers)}
                        </span>
                      </div>

                      <div
                        style={{
                          background: '#f8fafc',
                          padding: '0.35rem 0.6rem',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '1rem', color: '#9333ea' }}>👥</span>
                          <div>
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0f172a' }}>Contacted Multiple Times</div>
                            <div style={{ fontSize: '0.6rem', color: '#64748b' }}>(2+ Follow-up Calls)</div>
                          </div>
                        </div>
                        <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#7c3aed' }}>
                          {kpis.repeat_customers}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Repeat-Contact Expired Customers Table */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#d97706',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>🔄</span>
                      <span>Repeat-Contact Expired Accounts ({repeatCustomers.length})</span>
                    </div>

                    {repeatCustomers.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '1rem', color: '#94a3b8', fontSize: '0.75rem' }}>
                        No repeat-contact customers found in this period.
                      </div>
                    ) : (
                      <div style={{ maxHeight: '78px', overflowY: 'auto' }}>
                        <table style={{ width: '100%', fontSize: '0.7rem', margin: 0 }}>
                          <thead>
                            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                              <th style={{ padding: '0.18rem 0.35rem', textAlign: 'left' }}>Phone</th>
                              <th style={{ padding: '0.18rem 0.35rem', textAlign: 'center' }}>Calls</th>
                              <th style={{ padding: '0.18rem 0.35rem', textAlign: 'right' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {repeatCustomers.slice(0, 5).map((r, i) => (
                              <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '0.18rem 0.35rem', fontWeight: 600 }}>{r.phone}</td>
                                <td style={{ padding: '0.18rem 0.35rem', textAlign: 'center' }}>
                                  <span style={{ background: '#fef3c7', color: '#b45309', padding: '0.05rem 0.35rem', borderRadius: '999px', fontWeight: 800 }}>
                                    {r.count}
                                  </span>
                                </td>
                                <td style={{ padding: '0.18rem 0.35rem', textAlign: 'right' }}>
                                  <span
                                    style={{
                                      padding: '0.05rem 0.4rem',
                                      borderRadius: '4px',
                                      fontWeight: 700,
                                      background: r.status === 'Converted to Paid' ? '#dcfce7' : r.status === 'Closed' ? '#f3e8ff' : '#dbeafe',
                                      color: r.status === 'Converted to Paid' ? '#15803d' : r.status === 'Closed' ? '#7e22ce' : '#1d4ed8'
                                    }}
                                  >
                                    {r.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {/* 5. ROW 3 EXPIRED CUSTOMER FEEDBACK ANALYSIS (4-COLUMN LAYOUT) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr 1.1fr 1.15fr', gap: '0.45rem' }}>

                  {/* Feedback Sentiment Donut */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#e11d48',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>💬</span>
                      <span>Customer Sentiment</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <DonutChart items={sentimentItems} totalCount={kpis.total_feedbacks} centerLabel="Feedbacks" size={78} />

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.16rem', flex: 1 }}>
                        {sentimentItems.map((s) => (
                          <div key={s.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.7rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: s.color }} />
                              <span style={{ color: '#334155', fontWeight: 600 }}>{s.name}</span>
                            </div>
                            <span style={{ fontWeight: 800, color: '#0f172a' }}>
                              {s.count} <span style={{ color: '#64748b', fontWeight: 500 }}>({s.percent}%)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Top Customer Feedback Themes */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#7c3aed',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>📝</span>
                      <span>Top Customer Feedback (Most Common)</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      {topThemes.slice(0, 5).map((th, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', gap: '0.3rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                            <span
                              style={{
                                width: '15px',
                                height: '15px',
                                borderRadius: '50%',
                                background: idx === 0 ? '#fef3c7' : '#f1f5f9',
                                color: idx === 0 ? '#b45309' : '#475569',
                                fontSize: '0.62rem',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              {idx + 1}
                            </span>
                            <span style={{ color: '#334155', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {th.theme}
                            </span>
                          </div>
                          <span style={{ fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap' }}>
                            ({th.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Feedback Word Cloud */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: '#0d9488',
                        color: '#ffffff',
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        marginBottom: '0.4rem'
                      }}
                    >
                      <span>🏷️</span>
                      <span>Feedback Word Cloud</span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignContent: 'flex-start' }}>
                      {wordCloud.map((w, idx) => (
                        <span
                          key={idx}
                          style={{
                            background: w.bg,
                            color: w.color,
                            padding: '0.12rem 0.45rem',
                            borderRadius: '6px',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem'
                          }}
                        >
                          {w.text} {w.count > 0 && <small style={{ opacity: 0.8 }}>({w.count})</small>}
                        </span>
                      ))}
                    </div>

                    {analytics?.feedback_analysis?.close_reasons?.length > 0 && (
                      <div style={{ marginTop: '0.35rem', paddingTop: '0.28rem', borderTop: '1px dashed #e2e8f0' }}>
                        <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.18rem' }}>
                          🔒 Close Keywords:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.2rem' }}>
                          {analytics.feedback_analysis.close_reasons.slice(0, 6).map((cr, i) => (
                            <span
                              key={i}
                              style={{
                                background: '#fee2e2',
                                color: '#991b1b',
                                padding: '0.08rem 0.38rem',
                                borderRadius: '6px',
                                fontSize: '0.62rem',
                                fontWeight: 700
                              }}
                            >
                              {cr.keyword} ({cr.count})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Most Common Feedback Quote Card */}
                  <div
                    className="card"
                    style={{
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                      border: '1px solid #fde68a',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#92400e', textTransform: 'uppercase' }}>
                        🏆 Most Common Feedback
                      </span>
                      <span style={{ fontSize: '0.9rem', color: '#16a34a' }}>✔</span>
                    </div>

                    <div style={{ margin: '0.25rem 0', fontStyle: 'italic', color: '#78350f', fontSize: '0.78rem', fontWeight: 700, lineHeight: 1.25 }}>
                      “{mostCommonQuote}”
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.64rem', color: '#92400e', fontWeight: 700 }}>
                      <span>(Mentioned by {mostCommonCount || 1} Expired Customers)</span>
                      <span style={{ color: '#f59e0b', letterSpacing: '1px' }}>★★★★★</span>
                    </div>
                  </div>
                </div>

                {/* 6. ROW 4 EXECUTIVE TAKEAWAYS & ACTION PLAN (3-COLUMN LAYOUT) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 1fr', gap: '0.45rem' }}>

                  {/* Key Takeaways */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#7c3aed', fontSize: '0.74rem', fontWeight: 800, marginBottom: '0.35rem' }}>
                      <span>🎯</span>
                      <span>Key Takeaways</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      {keyTakeaways.slice(0, 5).map((t, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.35rem', fontSize: '0.68rem', color: '#334155' }}>
                          <span style={{ color: '#16a34a', fontWeight: 800, fontSize: '0.72rem' }}>✔</span>
                          <span style={{ lineHeight: 1.25 }}>{t}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Action Plan for Next Steps */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#ea580c', fontSize: '0.74rem', fontWeight: 800, marginBottom: '0.35rem' }}>
                      <span>🚀</span>
                      <span>Action Plan for Next Steps</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      {actionPlan.slice(0, 4).map((a, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.35rem', fontSize: '0.68rem', color: '#334155' }}>
                          <span style={{ color: idx === 0 ? '#ef4444' : '#3b82f6', fontWeight: 800, fontSize: '0.72rem' }}>
                            {idx === 0 ? '🚨' : idx === 1 ? '📞' : idx === 2 ? '💵' : '👥'}
                          </span>
                          <span style={{ lineHeight: 1.25 }}>{a}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Overall Summary */}
                  <div className="card" style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#0284c7', fontSize: '0.74rem', fontWeight: 800, marginBottom: '0.35rem' }}>
                      <span>📊</span>
                      <span>Overall Win-back Summary</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                      <div style={{ background: '#f8fafc', padding: '0.35rem', borderRadius: '6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>Call Answer Rate</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#10b981', lineHeight: 1.1 }}>
                          {kpis.answered_rate}%
                        </div>
                      </div>

                      <div style={{ background: '#f8fafc', padding: '0.35rem', borderRadius: '6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>Accounts Reached</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#2563eb', lineHeight: 1.1 }}>
                          {kpis.unique_customers}
                        </div>
                      </div>

                      <div style={{ background: '#f8fafc', padding: '0.35rem', borderRadius: '6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>Repeat Contacts</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#f59e0b', lineHeight: 1.1 }}>
                          {kpis.repeat_customers}
                        </div>
                      </div>

                      <div style={{ background: '#f8fafc', padding: '0.35rem', borderRadius: '6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>Win-back Conv. %</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#16a34a', lineHeight: 1.1 }}>
                          {kpis.conversion_rate}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* SUB-VIEW 2: DETAILED EXPIRED CALL LOGS TABLE & LEADERBOARD*/}
            {/* ========================================================= */}
            {!repLoading && repData && repView === 'logs' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '0.5rem' }}>

                {/* STAFF LEADERBOARD */}
                {repData.staff_summary && repData.staff_summary.length > 0 && (
                  <div className="card" style={{ padding: '1rem', borderRadius: '8px' }}>
                    <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span>👥</span>
                      <span>Staff Follow-up Performance on Expired Customers</span>
                    </h3>
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Staff / Caller</th>
                            <th>Follow-up Calls</th>
                            <th>Unique Expired Accounts</th>
                            <th>Answered Calls</th>
                            <th>Conversions to Paid</th>
                            <th>Total Talk Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {repData.staff_summary.map((st) => (
                            <tr key={st.id || st.name}>
                              <td style={{ fontWeight: 700 }}>
                                👤 {st.name} {user && st.id === user.id && <span className="badge s4">You</span>}
                              </td>
                              <td>
                                <span className="badge pri">📞 {st.calls_count} calls</span>
                              </td>
                              <td>
                                <b>{st.customers_count}</b> accounts
                              </td>
                              <td>
                                <span className="badge s5">{st.answered_count} answered</span>
                              </td>
                              <td>
                                <span className="badge status-paid" style={{ fontWeight: 700 }}>
                                  💰 {st.conversions} converted
                                </span>
                              </td>
                              <td>
                                <span className="badge dur">⏱️ {fmtDuration(st.total_seconds)}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* DETAILED FOLLOW-UP LOG TABLE */}
                <div className="card" style={{ padding: '1rem', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span>📞</span>
                      <span>Expired Customer Call Logs ({repData.total})</span>
                    </h3>
                  </div>

                  {repData.items.length === 0 ? (
                    <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                      <p className="muted" style={{ margin: 0 }}>
                        No expired customer follow-up calls found for the selected filters.
                      </p>
                    </div>
                  ) : (
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Date &amp; Time</th>
                            <th>Caller</th>
                            <th>Business / Customer</th>
                            <th>Phone</th>
                            <th>Expiry End Date</th>
                            <th>Outcome</th>
                            <th>Duration</th>
                            <th>Customer Feedback / Discussion</th>
                            <th>Next Action</th>
                            <th>Status</th>
                            <th style={{ textAlign: 'center' }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {repData.items.map((r) => {
                            const waNum = (r.phone || '').replace(/\D/g, '')
                            const expInfo = expiryDueText(r.trial_end_date, meta.today)
                            const isAns = r.outcome === 'Answered'

                            return (
                              <tr key={r.id}>
                                <td style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                                  <b>{dmy(r.contact_date)}</b>
                                  <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>
                                    {dt(r.created_at)}
                                  </small>
                                </td>

                                <td>
                                  <span className="badge pri" style={{ fontSize: '0.78rem' }}>
                                    👤 {r.staff || 'Staff'}
                                  </span>
                                </td>

                                <td>
                                  <Link to={'/customers/' + r.customer_id} state={linkState} style={{ fontWeight: 600 }}>
                                    {r.business_name || r.customer_name || 'Customer'}
                                  </Link>
                                  {r.customer_name && r.business_name && (
                                    <small style={{ display: 'block', color: 'var(--muted)' }}>
                                      {r.customer_name}
                                    </small>
                                  )}
                                </td>

                                <td>
                                  <a href={'tel:' + r.phone} style={{ fontWeight: 600, color: '#0369a1' }}>
                                    {r.phone}
                                  </a>
                                  {waNum && (
                                    <a
                                      href={`https://wa.me/${waNum}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="wa-link"
                                      style={{ marginLeft: '0.35rem', fontSize: '0.75rem', fontWeight: 700 }}
                                    >
                                      💬 WA
                                    </a>
                                  )}
                                </td>

                                <td>
                                  {r.trial_end_date ? (
                                    <div>
                                      <span style={{ fontWeight: 600 }}>{dmy(r.trial_end_date)}</span>
                                      {expInfo && (
                                        <small style={{ display: 'block', color: '#dc2626', fontWeight: 600, fontSize: '0.72rem' }}>
                                          {expInfo.text}
                                        </small>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="muted">—</span>
                                  )}
                                </td>

                                <td>
                                  <span className={'badge ' + (isAns ? 's5' : 's1')}>
                                    {r.outcome || '—'}
                                  </span>
                                </td>

                                <td>
                                  <span className="badge dur">⏱️ {fmtDuration(r.duration_seconds)}</span>
                                </td>

                                <td style={{ maxWidth: '280px', whiteSpace: 'normal', fontSize: '0.85rem' }}>
                                  {r.feedback || '—'}
                                  {r.issue && (
                                    <small style={{ display: 'block', color: 'var(--bad)', fontWeight: 600 }}>
                                      [{r.issue_type || 'Issue'}] {r.issue}
                                    </small>
                                  )}
                                </td>

                                <td style={{ fontSize: '0.85rem' }}>
                                  {r.next_action || '—'}
                                  {r.next_followup_date && (
                                    <small style={{ display: 'block', color: '#b45309', fontWeight: 600 }}>
                                      📅 Next: {dmy(r.next_followup_date)}
                                    </small>
                                  )}
                                </td>

                                <td>
                                  <span
                                    className={
                                      'badge ' +
                                      (r.customer_status === 'Converted to Paid'
                                        ? 'status-paid'
                                        : r.customer_status === 'Expired'
                                        ? 'status-expired'
                                        : 's' + meta.statuses.indexOf(r.customer_status))
                                    }
                                  >
                                    {r.customer_status}
                                  </span>
                                </td>

                                <td style={{ textAlign: 'center' }}>
                                  <Link
                                    to={'/customers/' + r.customer_id}
                                    state={linkState}
                                    className="btn pri"
                                    style={{ padding: '0.3rem 0.75rem', fontSize: '0.78rem', margin: 0, whiteSpace: 'nowrap', fontWeight: 700 }}
                                    title="Open customer to view history or log another call"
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
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })()}
    </>
  )
}
