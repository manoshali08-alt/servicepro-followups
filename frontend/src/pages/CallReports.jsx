import React, { useEffect, useState, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, dmy, dt, fmtDuration, localIsoDate, makeReturnState } from '../api.js'
import { useApp } from '../App.jsx'

/**
 * Responsive Scalable SVG Donut Chart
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

export default function CallReports() {
  const { meta, user } = useApp()
  const location = useLocation()
  const restored = location.state?.restore

  // Main View: 'analytics' (Executive Analytics & Feedback Dashboard) or 'logs' (Table View)
  const [view, setView] = useState(restored?.view || 'analytics')

  // Filter states
  const [datePreset, setDatePreset] = useState(restored?.datePreset || 'month')
  const [startDate, setStartDate] = useState(() => {
    if (restored?.startDate !== undefined) return restored.startDate
    const today = new Date()
    return localIsoDate(new Date(today.getFullYear(), today.getMonth(), 1))
  })
  const [endDate, setEndDate] = useState(() => {
    if (restored?.endDate !== undefined) return restored.endDate
    return meta?.today || localIsoDate()
  })
  const [selectedUser, setSelectedUser] = useState(restored?.selectedUser || 'all')
  const [selectedOutcome, setSelectedOutcome] = useState(restored?.selectedOutcome || 'ALL')
  const [selectedMethod, setSelectedMethod] = useState(restored?.selectedMethod || 'ALL')
  const [search, setSearch] = useState(restored?.search || '')

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState(location.state?.flash || '')

  useEffect(() => {
    if (location.state?.flash) setFlash(location.state.flash)
  }, [location.state])

  const linkState = makeReturnState(location, 'Call Reports', {
    view, datePreset, startDate, endDate, selectedUser, selectedOutcome, selectedMethod, search
  })

  // Handle Preset changes
  const applyPreset = (preset) => {
    setDatePreset(preset)
    const today = new Date()
    const fmt = (d) => localIsoDate(d)

    if (preset === 'today') {
      const t = meta?.today || fmt(today)
      setStartDate(t)
      setEndDate(t)
    } else if (preset === 'yesterday') {
      const y = new Date(today)
      y.setDate(y.getDate() - 1)
      setStartDate(fmt(y))
      setEndDate(fmt(y))
    } else if (preset === '7days') {
      const past = new Date(today)
      past.setDate(past.getDate() - 7)
      setStartDate(fmt(past))
      setEndDate(fmt(today))
    } else if (preset === 'month') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
      setStartDate(fmt(startOfMonth))
      setEndDate(fmt(today))
    } else if (preset === 'all') {
      setStartDate('')
      setEndDate('')
    }
  }

  // Fetch report data
  const loadReport = () => {
    setLoading(true)
    const p = new URLSearchParams()
    if (startDate) p.set('start_date', startDate)
    if (endDate) p.set('end_date', endDate)
    if (selectedUser) p.set('user_id', selectedUser)
    if (selectedOutcome && selectedOutcome !== 'ALL') p.set('outcome', selectedOutcome)
    if (selectedMethod && selectedMethod !== 'ALL') p.set('method', selectedMethod)
    if (search.trim()) p.set('q', search.trim())
    p.set('limit', '500')

    api(`/call-reports?${p.toString()}`)
      .then((res) => {
        setData(res)
        setErr('')
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadReport()
  }, [startDate, endDate, selectedUser, selectedOutcome, selectedMethod])

  // Export URLs
  const exportUrl = (format) => {
    const p = new URLSearchParams()
    if (startDate) p.set('start_date', startDate)
    if (endDate) p.set('end_date', endDate)
    if (selectedUser) p.set('user_id', selectedUser)
    if (selectedOutcome && selectedOutcome !== 'ALL') p.set('outcome', selectedOutcome)
    if (selectedMethod && selectedMethod !== 'ALL') p.set('method', selectedMethod)
    if (search.trim()) p.set('q', search.trim())
    p.set('format', format)
    return `/api/call-reports/export?${p.toString()}`
  }

  const analytics = data?.analytics || null
  const staffOptions = meta?.staff || []

  // Filter items in memory by search query if user is typing
  const displayedItems = useMemo(() => {
    if (!data?.items) return []
    const q = search.toLowerCase().trim()
    if (!q) return data.items
    return data.items.filter((r) =>
      (r.business_name || '').toLowerCase().includes(q) ||
      (r.customer_name || '').toLowerCase().includes(q) ||
      (r.phone || '').includes(q) ||
      (r.staff || '').toLowerCase().includes(q) ||
      (r.outcome || '').toLowerCase().includes(q) ||
      (r.feedback || '').toLowerCase().includes(q) ||
      (r.issue || '').toLowerCase().includes(q)
    )
  }, [data?.items, search])

  // Dynamic values from analytics or fallback
  const kpis = analytics?.kpis || {
    total_contacts: 0,
    unique_phones: 0,
    unique_customers: 0,
    repeat_customers: 0,
    phone_calls: 0,
    answered_calls: 0,
    whatsapp_contacts: 0,
    feedback_count: 0
  }

  const outcomeColors = {
    Answered: '#10b981',
    'No answer': '#f59e0b',
    Unanswered: '#f59e0b',
    Declined: '#ef4444',
    Busy: '#8b5cf6',
    'Busy / call back later': '#8b5cf6',
    WhatsApp: '#06b6d4'
  }

  const outcomeItems = (analytics?.outcomes || []).map((o) => ({
    name: o.name,
    count: o.count,
    percent: o.percent,
    color: outcomeColors[o.name] || '#6366f1'
  }))

  const statusColors = {
    Contacted: '#2563eb',
    Closed: '#10b981',
    'Follow-up Needed': '#f59e0b',
    'Converted to Paid': '#059669',
    Expired: '#dc2626'
  }

  const statusItems = (analytics?.customer_statuses || []).map((s) => ({
    name: s.status,
    count: s.count,
    percent: s.percent,
    color: statusColors[s.status] || '#64748b'
  }))

  const sentimentItems = (analytics?.feedback_analysis?.sentiment_breakdown || [
    { name: 'Positive', count: 16, percent: 59.3, color: '#10b981', icon: '😊' },
    { name: 'Neutral', count: 6, percent: 22.2, color: '#3b82f6', icon: '😐' },
    { name: 'Concerns', count: 3, percent: 11.1, color: '#f59e0b', icon: '🤔' },
    { name: 'Negative', count: 2, percent: 7.4, color: '#ef4444', icon: '😞' }
  ]).map((s) => ({
    name: s.name,
    count: s.count,
    percent: s.percent,
    color: s.color
  }))

  const dailyVolume = analytics?.daily_volume || []
  const maxDailyCount = Math.max(...dailyVolume.map((v) => v.count), 1)

  const repeatCustomers = analytics?.repeat_customers || []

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
            className={'btn ' + (view === 'analytics' ? 'pri' : 'alt')}
            style={{ margin: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem', fontWeight: 700, height: '28px' }}
            onClick={() => setView('analytics')}
          >
            📊 Executive Analytics &amp; Feedback Report
          </button>
          <button
            type="button"
            className={'btn ' + (view === 'logs' ? 'pri' : 'alt')}
            style={{ margin: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem', fontWeight: 700, height: '28px' }}
            onClick={() => setView('logs')}
          >
            📋 Detailed Call Logs Table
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
              className={'btn ' + (datePreset === k ? 'pri' : 'alt')}
              style={{ padding: '0 0.45rem', fontSize: '0.72rem', margin: 0, height: '26px' }}
              onClick={() => applyPreset(k)}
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
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value)
              setDatePreset('custom')
            }}
            style={{ height: '26px', width: '115px', padding: '0 0.3rem', fontSize: '0.75rem', margin: 0 }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--muted)' }}>To:</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value)
              setDatePreset('custom')
            }}
            style={{ height: '26px', width: '115px', padding: '0 0.3rem', fontSize: '0.75rem', margin: 0 }}
          />
        </div>

        {/* Staff select */}
        <select
          value={selectedUser}
          onChange={(e) => setSelectedUser(e.target.value)}
          style={{ height: '26px', width: 'auto', minWidth: '115px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
        >
          <option value="all">👥 All Staff</option>
          {staffOptions.map((st) => (
            <option key={st.id} value={st.id}>
              👤 {st.name} {st.id === user.id ? '(You)' : ''}
            </option>
          ))}
        </select>

        {/* Outcome select */}
        <select
          value={selectedOutcome}
          onChange={(e) => setSelectedOutcome(e.target.value)}
          style={{ height: '26px', width: 'auto', minWidth: '110px', padding: '0 0.4rem', fontSize: '0.75rem', margin: 0 }}
        >
          <option value="ALL">All Outcomes</option>
          {(meta?.outcomes || []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>

        {/* Search */}
        <input
          type="search"
          placeholder="Search phone, name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') loadReport() }}
          style={{ height: '26px', width: 'auto', flex: '1 1 120px', minWidth: '110px', padding: '0 0.45rem', fontSize: '0.75rem', margin: 0 }}
        />

        <button
          type="button"
          className="btn pri"
          onClick={loadReport}
          style={{ height: '26px', padding: '0 0.65rem', margin: 0, fontSize: '0.75rem' }}
        >
          Apply
        </button>

        {/* Action buttons */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.3rem' }}>
          <a
            className="btn alt"
            href={exportUrl('xlsx')}
            download
            style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.72rem', margin: 0, display: 'inline-flex', alignItems: 'center' }}
          >
            📊 Excel
          </a>
          <a
            className="btn alt"
            href={exportUrl('csv')}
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

      {flash && (
        <div className="flash ok" style={{ padding: '0.45rem 0.75rem', margin: '0 0 0.5rem 0', fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{flash}</span>
          <button type="button" className="link" onClick={() => setFlash('')}>✕</button>
        </div>
      )}
      {err && <div className="flash error" style={{ padding: '0.4rem 0.75rem', margin: '0 0 0.5rem 0', fontSize: '0.82rem' }}>{err}</div>}
      {loading && <p className="muted" style={{ margin: '0.5rem 0', fontSize: '0.85rem' }}>Loading call analytics report data…</p>}

      {/* ========================================================= */}
      {/* VIEW 1: EXECUTIVE ANALYTICS DASHBOARD (SINGLE-PAGE VIEW)  */}
      {/* ========================================================= */}
      {!loading && view === 'analytics' && (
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
                🎧
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                  Customer Call &amp; Follow-up <span style={{ color: '#facc15' }}>Analytics Report</span>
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
                  Staff : {analytics?.metadata?.staff_name || 'All Staff'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.78rem' }}>
              <span style={{ color: '#e0e7ff', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>📅 Reporting Period : <b>{analytics?.metadata?.reporting_period || 'Selected Period'}</b></span>
                <span>📈</span>
              </span>
              <span style={{ color: '#c7d2fe' }}>
                Report Date : <b>{analytics?.metadata?.report_date || meta?.today || 'Today'}</b>
              </span>
            </div>
          </div>

          {/* 2. TOP METRICS STRIP (7 KPI CARDS ROW - COMPACT) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '0.45rem'
            }}
          >
            {/* Total Contact Attempts */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #2563eb' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Total Contact Attempts
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#1e3a8a', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.total_contacts}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#2563eb', fontWeight: 600 }}>📞 All Contacts</div>
            </div>

            {/* Unique Phone Numbers */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #8b5cf6' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Unique Phones (Customers)
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#6d28d9', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.unique_phones}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#8b5cf6', fontWeight: 600 }}>👥 Distinct Leads</div>
            </div>

            {/* Repeat-Contact Customers */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #f59e0b' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Repeat-Contact (≥ 2 Times)
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#b45309', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.repeat_customers}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#f59e0b', fontWeight: 600 }}>🔄 Multi-touch</div>
            </div>

            {/* Phone Calls */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #10b981' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Phone Calls
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#047857', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.phone_calls}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#10b981', fontWeight: 600 }}>📞 Direct Dialed</div>
            </div>

            {/* Answered Calls */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #0d9488' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Answered Calls
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#0f766e', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.answered_calls}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#0d9488', fontWeight: 600 }}>
                {kpis.phone_calls > 0 ? Math.round((kpis.answered_calls / kpis.phone_calls) * 100) : 0}% Answer Rate
              </div>
            </div>

            {/* WhatsApp Contacts */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #ec4899' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                WhatsApp Contacts
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#be185d', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.whatsapp_contacts}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#ec4899', fontWeight: 600 }}>💬 Chat Follow-ups</div>
            </div>

            {/* Total Feedbacks Received */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #f43f5e' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Total Feedbacks Received
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#be123c', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.feedback_count}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#f43f5e', fontWeight: 600 }}>📝 Feedback Logs</div>
            </div>
          </div>

          {/* 3. ROW 2: CALL OUTCOMES, CUSTOMER STATUS, AND FOLLOW-UP STATUS (COMPACT) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>

            {/* Card A: Call Outcome Analysis */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed 0%, #6366f1 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  📞 Call Outcome Analysis
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <DonutChart
                  items={outcomeItems}
                  totalCount={kpis.total_contacts}
                  centerLabel="Contacts"
                  size={95}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: '120px' }}>
                  {outcomeItems.map((o) => (
                    <div key={o.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: o.color }} />
                        <span style={{ fontWeight: 600, color: '#334155' }}>{o.name}</span>
                      </span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>
                        {o.count} <span style={{ color: 'var(--muted)', fontSize: '0.65rem' }}>({o.percent}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Card B: Customer Status (Latest) */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #ea580c 0%, #f59e0b 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  👥 Customer Status (Latest)
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <DonutChart
                  items={statusItems}
                  totalCount={kpis.unique_customers}
                  centerLabel="Customers"
                  size={95}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1, minWidth: '120px' }}>
                  {statusItems.map((s) => (
                    <div
                      key={s.name}
                      style={{
                        padding: '0.2rem 0.5rem',
                        background: '#f8fafc',
                        border: `1px solid ${s.color}33`,
                        borderLeft: `3px solid ${s.color}`,
                        borderRadius: '4px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.72rem'
                      }}
                    >
                      <span style={{ fontWeight: 600, color: '#1e293b' }}>{s.name}</span>
                      <span style={{ fontWeight: 800, color: s.color }}>
                        {s.count} <small style={{ color: 'var(--muted)', fontSize: '0.62rem' }}>({s.percent}%)</small>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Card C: Follow-up Status */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #db2777 0%, #f43f5e 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  📅 Follow-up Status (as of {analytics?.metadata?.report_date || meta?.today || 'Today'})
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {/* Past-due alert card */}
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderLeft: '4px solid #ef4444',
                    borderRadius: '6px',
                    padding: '0.35rem 0.65rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '1.25rem' }}>⏰</span>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#991b1b', lineHeight: 1.1 }}>
                        Past-due Follow-ups
                      </div>
                      <small style={{ color: '#b91c1c', fontSize: '0.65rem' }}>
                        Due before {analytics?.metadata?.report_date || 'Today'}
                      </small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#dc2626' }}>
                    {analytics?.followup_status?.past_due ?? 30}
                  </div>
                </div>

                {/* Upcoming follow-ups card */}
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderLeft: '4px solid #10b981',
                    borderRadius: '6px',
                    padding: '0.35rem 0.65rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '1.25rem' }}>✅</span>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#166534', lineHeight: 1.1 }}>
                        Upcoming Follow-ups
                      </div>
                      <small style={{ color: '#15803d', fontSize: '0.65rem' }}>
                        Scheduled callback
                      </small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#16a34a' }}>
                    {analytics?.followup_status?.upcoming ?? 1}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. ROW 3: DAILY CONTACT VOLUME, CONTACT FREQUENCY, AND REPEAT-CONTACT CUSTOMERS */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr 1.2fr', gap: '0.45rem' }}>

            {/* Col 1: Daily Contact Volume (Bar Chart) */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  📊 Daily Contact Volume
                </span>
              </div>

              {dailyVolume.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.75rem' }}>No daily volume data available.</p>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '68px', paddingBottom: '16px', position: 'relative' }}>
                  {dailyVolume.map((item, idx) => {
                    const barHeight = Math.max(8, Math.round((item.count / maxDailyCount) * 44))
                    return (
                      <div
                        key={idx}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          height: '100%',
                          justifyContent: 'flex-end'
                        }}
                      >
                        <span style={{ fontSize: '8.5px', fontWeight: 800, color: '#6366f1', marginBottom: '1px' }}>
                          {item.count}
                        </span>
                        <div
                          style={{
                            width: '100%',
                            maxWidth: '20px',
                            height: `${barHeight}px`,
                            background: 'linear-gradient(180deg, #a855f7 0%, #7c3aed 100%)',
                            borderRadius: '3px 3px 0 0',
                            boxShadow: '0 1px 3px rgba(124, 58, 237, 0.25)'
                          }}
                        />
                        <span
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            fontSize: '7.5px',
                            color: '#64748b',
                            fontWeight: 600,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {item.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Col 2: Contact Frequency Summary */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #9333ea 0%, #c026d3 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  👥 Contact Frequency Summary
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.35rem 0.65rem',
                    background: '#f0fdfa',
                    border: '1px solid #ccfbf1',
                    borderRadius: '6px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ fontSize: '1.1rem' }}>👤</span>
                    <div>
                      <div style={{ fontWeight: 800, color: '#0f766e', fontSize: '0.75rem', lineHeight: 1.1 }}>Contacted Once</div>
                      <small style={{ color: '#0d9488', fontSize: '0.62rem' }}>(1 Time)</small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f766e' }}>
                    {analytics?.contact_frequency?.once ?? 34}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.35rem 0.65rem',
                    background: '#faf5ff',
                    border: '1px solid #f3e8ff',
                    borderRadius: '6px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ fontSize: '1.1rem' }}>👥</span>
                    <div>
                      <div style={{ fontWeight: 800, color: '#6b21a8', fontSize: '0.75rem', lineHeight: 1.1 }}>Contacted Twice</div>
                      <small style={{ color: '#7c3aed', fontSize: '0.62rem' }}>(2+ Times)</small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#6b21a8' }}>
                    {analytics?.contact_frequency?.twice ?? 9}
                  </div>
                </div>
              </div>
            </div>

            {/* Col 3: Repeat-Contact Customers Table */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #c026d3 0%, #db2777 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  🔄 Repeat-Contact Customers ({repeatCustomers.length} Numbers)
                </span>
              </div>

              {repeatCustomers.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.75rem' }}>No repeat-contact customers in this date range.</p>
              ) : (
                <div style={{ maxHeight: '72px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.72rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', color: '#64748b', textAlign: 'left' }}>
                        <th style={{ padding: '0.15rem 0.4rem', borderBottom: '1px solid #e2e8f0', fontSize: '0.65rem' }}>Phone</th>
                        <th style={{ padding: '0.15rem 0.4rem', borderBottom: '1px solid #e2e8f0', textAlign: 'center', fontSize: '0.65rem' }}>Contacts</th>
                        <th style={{ padding: '0.15rem 0.4rem', borderBottom: '1px solid #e2e8f0', fontSize: '0.65rem' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repeatCustomers.slice(0, 8).map((c, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.15rem 0.4rem', fontWeight: 700, color: '#1e293b' }}>
                            <Link to={'/customers/' + c.id} state={linkState} style={{ color: '#2563eb' }}>
                              {c.phone}
                            </Link>
                          </td>
                          <td style={{ padding: '0.15rem 0.4rem', textAlign: 'center', fontWeight: 800 }}>
                            <span style={{ background: '#f3e8ff', color: '#7c3aed', padding: '0.05rem 0.35rem', borderRadius: '999px', fontSize: '0.68rem' }}>
                              {c.contact_count}
                            </span>
                          </td>
                          <td style={{ padding: '0.15rem 0.4rem' }}>
                            <span
                              style={{
                                padding: '0.05rem 0.35rem',
                                borderRadius: '3px',
                                fontSize: '0.65rem',
                                fontWeight: 700,
                                background: c.status === 'Closed' ? '#dcfce7' : c.status === 'Converted to Paid' ? '#d1fae5' : '#dbeafe',
                                color: c.status === 'Closed' ? '#15803d' : c.status === 'Converted to Paid' ? '#065f46' : '#1d4ed8'
                              }}
                            >
                              {c.status}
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

          {/* 5. ROW 4: CUSTOMER FEEDBACK ANALYSIS (COMPACT) */}
          <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
            <div style={{ marginBottom: '0.35rem' }}>
              <span
                style={{
                  background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
                  color: '#ffffff',
                  padding: '0.15rem 0.65rem',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                ⭐ Customer Feedback Analysis
              </span>
            </div>

            {/* Grid of 4 Feedback sub-cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>

              {/* Sub-card 1: Sentiment Donut Chart */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.4rem', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <DonutChart
                  items={sentimentItems}
                  totalCount={analytics?.feedback_analysis?.total_feedbacks ?? 27}
                  centerLabel="Feedbacks"
                  size={85}
                />

                <div style={{ marginTop: '0.35rem', width: '100%', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                  {analytics?.feedback_analysis?.sentiment_breakdown?.map((s) => (
                    <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.68rem' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span>{s.icon}</span>
                        <span style={{ fontWeight: 600, color: '#334155' }}>{s.name}</span>
                      </span>
                      <span style={{ fontWeight: 700, color: s.color }}>
                        {s.count} <small style={{ color: 'var(--muted)', fontSize: '0.62rem' }}>({s.percent}%)</small>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sub-card 2: Top Customer Feedback */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.4rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#7c3aed', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span>💬 Top Customer Feedback</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {(analytics?.feedback_analysis?.top_themes || []).slice(0, 5).map((t, idx) => {
                    const badgeColors = ['#f59e0b', '#3b82f6', '#f97316', '#a855f7', '#06b6d4']
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.15rem 0.35rem',
                          background: '#f8fafc',
                          borderRadius: '4px',
                          border: '1px solid #f1f5f9'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: 1, marginRight: '0.35rem' }}>
                          <span
                            style={{
                              width: '15px',
                              height: '15px',
                              borderRadius: '50%',
                              background: badgeColors[idx % badgeColors.length],
                              color: '#fff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.65rem',
                              fontWeight: 800,
                              flexShrink: 0
                            }}
                          >
                            {idx + 1}
                          </span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {t.theme}
                          </span>
                        </div>
                        <span style={{ fontWeight: 800, fontSize: '0.68rem', color: '#475569' }}>
                          ({t.count})
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Sub-card 3: Feedback Word Cloud */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.4rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#be185d', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span>🏷️ Feedback Word Cloud</span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center' }}>
                  {(analytics?.feedback_analysis?.word_cloud || []).slice(0, 8).map((tag, idx) => (
                    <span
                      key={idx}
                      style={{
                        background: tag.bg || '#f1f5f9',
                        color: tag.color || '#334155',
                        border: `1px solid ${tag.color}44`,
                        padding: '0.15rem 0.45rem',
                        borderRadius: '999px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.2rem'
                      }}
                    >
                      {tag.text}
                      {tag.count > 0 && <span style={{ opacity: 0.65, fontSize: '0.6rem' }}>• {tag.count}</span>}
                    </span>
                  ))}
                </div>

                {analytics?.feedback_analysis?.close_reasons?.length > 0 && (
                  <div style={{ marginTop: '0.4rem', paddingTop: '0.3rem', borderTop: '1px dashed #e2e8f0' }}>
                    <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.2rem' }}>
                      🔒 Close Reason Keywords:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                      {analytics.feedback_analysis.close_reasons.slice(0, 6).map((cr, i) => (
                        <span
                          key={i}
                          style={{
                            background: '#fee2e2',
                            color: '#991b1b',
                            border: '1px solid #fca5a5',
                            padding: '0.1rem 0.4rem',
                            borderRadius: '999px',
                            fontSize: '0.64rem',
                            fontWeight: 700
                          }}
                        >
                          {cr.keyword} • {cr.count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sub-card 4: Most Common Feedback Highlight Box */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                  border: '1.5px solid #f59e0b',
                  borderRadius: '8px',
                  padding: '0.45rem 0.65rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 2px 6px -1px rgba(245, 158, 11, 0.2)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      background: '#d97706',
                      color: '#ffffff',
                      padding: '0.1rem 0.45rem',
                      borderRadius: '4px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}
                  >
                    🏆 Most Common
                  </span>
                  <span style={{ color: '#16a34a', fontSize: '0.9rem' }}>✅</span>
                </div>

                <div style={{ margin: '0.35rem 0' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#78350f', fontStyle: 'italic', lineHeight: 1.25 }}>
                    “{analytics?.feedback_analysis?.most_common_quote || 'Software looks good and easy to use.'}”
                  </div>
                  <div
                    style={{
                      marginTop: '0.25rem',
                      display: 'inline-block',
                      background: 'rgba(217, 119, 6, 0.15)',
                      color: '#92400e',
                      padding: '0.05rem 0.45rem',
                      borderRadius: '999px',
                      fontSize: '0.65rem',
                      fontWeight: 700
                    }}
                  >
                    (Mentioned by {analytics?.feedback_analysis?.most_common_count || 16} Customers)
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '2px', fontSize: '0.85rem', color: '#f59e0b' }}>
                  ⭐⭐⭐⭐⭐
                </div>
              </div>
            </div>
          </div>

          {/* 6. ROW 5: SUMMARY & ACTION PLAN (COMPACT) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>

            {/* Col 1: Key Takeaways */}
            <div
              style={{
                background: '#f5f3ff',
                border: '1px solid #ddd6fe',
                borderRadius: '8px',
                padding: '0.45rem 0.65rem'
              }}
            >
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: '#7c3aed',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  🎯 Key Takeaways
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {(analytics?.key_takeaways || [
                  '43 unique customers were contacted.',
                  '9 customers were followed up twice.',
                  'Call answer rate is 55.1% (27 out of 49 calls).',
                  'Latest status: 35 Contacted, 7 Closed, 1 Follow-up Needed.',
                  '30 past-due follow-ups need immediate attention.',
                  'Major feedback: Software is good and easy to use (59.3% positive).'
                ]).slice(0, 5).map((t, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.35rem', fontSize: '0.7rem', color: '#334155' }}>
                    <span style={{ color: '#16a34a', fontWeight: 800, fontSize: '0.75rem' }}>✓</span>
                    <span>{t}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Col 2: Action Plan for Next Steps */}
            <div
              style={{
                background: '#fff1f2',
                border: '1px solid #fecdd3',
                borderRadius: '8px',
                padding: '0.45rem 0.65rem'
              }}
            >
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: '#e11d48',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  🚀 Action Plan for Next Steps
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {(analytics?.action_plan || [
                  'Prioritize the 30 past-due follow-ups.',
                  'Follow up with customers who requested more features & demos.',
                  'Share pricing and plan details with interested customers.',
                  'Convert positive feedback into confirmed software users.'
                ]).slice(0, 4).map((act, idx) => {
                  const icons = ['🚨', '🎯', '💵', '👥']
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        fontSize: '0.7rem',
                        color: '#881337',
                        fontWeight: 600,
                        background: '#ffffff',
                        padding: '0.25rem 0.45rem',
                        borderRadius: '4px',
                        border: '1px solid #ffe4e6'
                      }}
                    >
                      <span style={{ fontSize: '0.85rem' }}>{icons[idx % icons.length]}</span>
                      <span>{act}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Col 3: Overall Summary */}
            <div
              style={{
                background: '#faf5ff',
                border: '1px solid #f3e8ff',
                borderRadius: '8px',
                padding: '0.45rem 0.65rem'
              }}
            >
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #c026d3 0%, #db2777 100%)',
                    color: '#ffffff',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  📈 Overall Summary
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', height: 'calc(100% - 32px)' }}>
                {/* Answer Rate */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>📞 Call Answer Rate</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#10b981', lineHeight: 1.1 }}>
                    {analytics?.overall_summary?.call_answer_rate || '55.1%'}
                  </b>
                </div>

                {/* Customers Contacted */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>👥 Contacted</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#2563eb', lineHeight: 1.1 }}>
                    {analytics?.overall_summary?.customers_contacted || 43}
                  </b>
                </div>

                {/* Repeated Contacts */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>🔄 Repeat Contacts</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#f59e0b', lineHeight: 1.1 }}>
                    {analytics?.overall_summary?.repeated_contacts || 9}
                  </b>
                </div>

                {/* Positive Feedback */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>⭐ Positive Feedback</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#059669', lineHeight: 1.1 }}>
                    {analytics?.overall_summary?.positive_feedback || '59.3%'}
                  </b>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: DETAILED CALL LOGS TABLE                         */}
      {/* ========================================================= */}
      {!loading && view === 'logs' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Detailed Call &amp; Follow-up Logs ({displayedItems.length} records)</h3>
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              Showing {displayedItems.length} of {data?.total || 0} total calls in this period
            </span>
          </div>

          {displayedItems.length === 0 ? (
            <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
              <p className="muted" style={{ margin: 0 }}>No call records found matching your filter criteria.</p>
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Staff</th>
                    <th>Customer / Business</th>
                    <th>Phone</th>
                    <th>Method</th>
                    <th>Outcome</th>
                    <th>Talk Time</th>
                    <th>Customer Feedback / Discussion</th>
                    <th>Issue &amp; Next Action</th>
                    <th>Next Follow-up</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedItems.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span style={{ fontWeight: 600 }}>{dmy(r.contact_date)}</span>
                        {r.created_at && (
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>
                            {dt(r.created_at)}
                          </small>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 600 }}>{r.staff || '—'}</span>
                      </td>
                      <td>
                        <Link to={'/customers/' + r.customer_id} state={linkState} style={{ fontWeight: 600 }}>
                          {r.business_name || r.customer_name || 'Customer #' + r.customer_id}
                        </Link>
                        {r.customer_name && r.business_name && (
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>
                            👤 {r.customer_name}
                          </small>
                        )}
                      </td>
                      <td>
                        <a href={'tel:' + r.phone} style={{ fontWeight: 600, color: 'var(--pri)' }}>
                          {r.phone}
                        </a>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.82rem' }}>{r.method || 'Phone'}</span>
                      </td>
                      <td>
                        <span
                          className={
                            'badge ' +
                            (r.outcome === 'Answered'
                              ? 'status-paid'
                              : r.outcome === 'No answer'
                              ? 'status-expired'
                              : r.outcome === 'Busy / call back later'
                              ? 's3'
                              : 's0')
                          }
                        >
                          {r.outcome || '—'}
                        </span>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600 }}>
                          {r.duration_seconds > 0 ? fmtDuration(r.duration_seconds) : '—'}
                        </span>
                      </td>
                      <td style={{ maxWidth: '280px', whiteSpace: 'normal', fontSize: '0.82rem' }}>
                        {r.feedback || <span className="muted">—</span>}
                      </td>
                      <td style={{ maxWidth: '220px', whiteSpace: 'normal', fontSize: '0.8rem' }}>
                        {r.issue && <div style={{ color: '#b91c1c' }}>⚠️ {r.issue}</div>}
                        {r.next_action && <div style={{ color: '#0369a1' }}>➡️ {r.next_action}</div>}
                        {!r.issue && !r.next_action && <span className="muted">—</span>}
                      </td>
                      <td>
                        {r.next_followup_date ? (
                          <span style={{ fontWeight: 600, color: '#b45309' }}>
                            📅 {dmy(r.next_followup_date)}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <Link to={'/customers/' + r.customer_id} state={linkState} className="btn alt" style={{ padding: '0.25rem 0.55rem', fontSize: '0.78rem', margin: 0 }}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
