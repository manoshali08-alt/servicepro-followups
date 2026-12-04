import React, { useEffect, useState, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, dmy, dt, followupDueText, expiryDueText, getCustomerStage, localIsoDate, makeReturnState } from '../api.js'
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

export default function InstallsReport() {
  const { meta, user } = useApp()
  const location = useLocation()
  const restored = location.state?.restore

  // Main View: 'analytics' (Executive Dashboard) or 'list' (Customer Table View)
  const [view, setView] = useState(restored?.view || 'analytics')

  // Cohort sub-tab for list view
  const [activeTab, setActiveTab] = useState(restored?.activeTab || 'all') // 'all' | 'contacted' | 'pending' | 'overdue' | 'expired' | 'converted' | 'closed'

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
  const [search, setSearch] = useState(restored?.search || '')

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState(location.state?.flash || '')

  useEffect(() => {
    if (location.state?.flash) setFlash(location.state.flash)
  }, [location.state])

  const linkState = makeReturnState(location, 'Installs Report', {
    view, activeTab, datePreset, startDate, endDate, selectedUser, search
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
    } else if (preset === 'last_month') {
      const startOfLast = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const endOfLast = new Date(today.getFullYear(), today.getMonth(), 0)
      setStartDate(fmt(startOfLast))
      setEndDate(fmt(endOfLast))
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
    if (!startDate && !endDate) p.set('all_time', '1')
    if (selectedUser && selectedUser !== 'all') p.set('user_id', selectedUser)
    if (activeTab && activeTab !== 'all') p.set('tab', activeTab)
    if (search.trim()) p.set('q', search.trim())
    p.set('limit', '500')

    api(`/installs-report?${p.toString()}`)
      .then((res) => {
        setData(res)
        setErr('')
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadReport()
  }, [startDate, endDate, selectedUser, activeTab])

  // Export URLs
  const exportUrl = (format) => {
    const p = new URLSearchParams()
    if (startDate) p.set('start_date', startDate)
    if (endDate) p.set('end_date', endDate)
    if (!startDate && !endDate) p.set('all_time', '1')
    if (selectedUser && selectedUser !== 'all') p.set('user_id', selectedUser)
    if (activeTab && activeTab !== 'all') p.set('tab', activeTab)
    if (search.trim()) p.set('q', search.trim())
    p.set('format', format)
    return `/api/installs-report/export?${p.toString()}`
  }

  const kpis = data?.kpis || {
    total_installs: 0,
    contacted_installs: 0,
    contacted_rate: 0,
    pending_followups: 0,
    overdue_followups: 0,
    converted_to_paid: 0,
    conversion_rate: 0,
    closed_count: 0,
    expired_installs: 0,
    expired_rate: 0,
    expired_contacted: 0,
    expired_contact_rate: 0,
    expired_converted: 0,
    uncontacted_installs: 0,
    feedback_count: 0
  }

  const staffOptions = meta?.staff || []

  // Status colors
  const statusColors = {
    Contacted: '#2563eb',
    Closed: '#64748b',
    'Follow-up Needed': '#f59e0b',
    'Converted to Paid': '#10b981',
    Expired: '#dc2626',
    'Not Contacted': '#94a3b8',
    New: '#94a3b8'
  }

  const statusItems = (data?.status_breakdown || []).map((s) => ({
    name: s.status,
    count: s.count,
    percent: s.percent,
    color: statusColors[s.status] || '#6366f1'
  }))

  // Expiry Health breakdown items for Donut 2
  const expiryHealthItems = [
    { name: 'Converted to Paid', count: kpis.converted_to_paid, color: '#10b981' },
    { name: 'Active / In Trial', count: Math.max(0, kpis.total_installs - kpis.expired_installs - kpis.converted_to_paid), color: '#3b82f6' },
    { name: 'Expired Trial', count: kpis.expired_installs, color: '#ef4444' }
  ].filter((it) => it.count > 0)

  const sentimentItems = (data?.feedback_analysis?.sentiment_breakdown || [
    { name: 'Positive', count: 0, percent: 0, color: '#10b981', icon: '😊' },
    { name: 'Neutral', count: 0, percent: 0, color: '#3b82f6', icon: '😐' },
    { name: 'Concerns', count: 0, percent: 0, color: '#f59e0b', icon: '🤔' },
    { name: 'Negative', count: 0, percent: 0, color: '#ef4444', icon: '😞' }
  ]).map((s) => ({
    name: s.name,
    count: s.count,
    percent: s.percent,
    color: s.color
  }))

  const dailyVolume = data?.daily_volume || []
  const maxDailyInstalls = Math.max(...dailyVolume.map((v) => v.installs), 1)

  // Filter items in memory by search query if user is typing
  const displayedItems = useMemo(() => {
    if (!data?.items) return []
    const q = search.toLowerCase().trim()
    if (!q) return data.items
    return data.items.filter((r) =>
      (r.business_name || '').toLowerCase().includes(q) ||
      (r.customer_name || '').toLowerCase().includes(q) ||
      (r.phone || '').includes(q) ||
      (r.city || '').toLowerCase().includes(q) ||
      (r.status || '').toLowerCase().includes(q) ||
      (r.staff || '').toLowerCase().includes(q) ||
      (r.feedback || '').toLowerCase().includes(q)
    )
  }, [data?.items, search])

  const tabs = [
    { id: 'all', label: '📦 All Installs', count: kpis.total_installs, color: '#2563eb' },
    { id: 'contacted', label: '📞 Contacted', count: kpis.contacted_installs, color: '#0d9488' },
    { id: 'pending', label: '⏰ Pending Callback', count: kpis.pending_followups, color: '#f59e0b' },
    { id: 'overdue', label: '🚨 Overdue Follow-ups', count: kpis.overdue_followups, color: '#dc2626' },
    { id: 'expired', label: '⌛ Expired Installs', count: kpis.expired_installs, color: '#7c3aed' },
    { id: 'converted', label: '💰 Converted to Paid', count: kpis.converted_to_paid, color: '#059669' },
    { id: 'closed', label: '🔒 Closed', count: kpis.closed_count, color: '#64748b' }
  ]

  return (
    <div style={{ width: '100%', boxSizing: 'border-box' }}>

      {/* COMPACT TOP NAVIGATION & FILTER BAR */}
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
            📊 Installs &amp; Conversion Dashboard
          </button>
          <button
            type="button"
            className={'btn ' + (view === 'list' ? 'pri' : 'alt')}
            style={{ margin: 0, padding: '0.25rem 0.65rem', fontSize: '0.78rem', fontWeight: 700, height: '28px' }}
            onClick={() => setView('list')}
          >
            📋 Installed Customers Follow-up List
          </button>
        </div>

        {/* Date presets */}
        <div style={{ display: 'flex', gap: '0.2rem', alignItems: 'center' }}>
          {[
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['7days', '7 Days'],
            ['month', 'This Month'],
            ['last_month', 'Last Month'],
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

        {/* Search */}
        <input
          type="search"
          placeholder="Search name, phone, city..."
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

        {/* Export buttons */}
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
      {loading && <p className="muted" style={{ margin: '0.5rem 0', fontSize: '0.85rem' }}>Loading installs report &amp; feedback analytics…</p>}

      {/* ========================================================= */}
      {/* VIEW 1: EXECUTIVE ANALYTICS DASHBOARD (SINGLE-SCREEN FIT) */}
      {/* ========================================================= */}
      {!loading && view === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>

          {/* 1. TOP HEADER BANNER (EMERALD / CYAN / NAVY GRADIENT) */}
          <div
            style={{
              background: 'linear-gradient(135deg, #064e3b 0%, #047857 40%, #0e7490 75%, #1e3a8a 100%)',
              borderRadius: '10px',
              padding: '0.45rem 1rem',
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              boxShadow: '0 4px 12px -2px rgba(6, 78, 59, 0.3)',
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
                📥
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                  App Installs &amp; <span style={{ color: '#facc15' }}>Conversion Analytics Report</span>
                </span>
                <span
                  style={{
                    background: 'rgba(16, 185, 129, 0.45)',
                    padding: '0.1rem 0.6rem',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    border: '1px solid rgba(255, 255, 255, 0.3)'
                  }}
                >
                  Cohort : {data?.metadata?.reporting_period || 'Selected Period'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.78rem' }}>
              <span style={{ color: '#d1fae5', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>🎯 Contact Rate: <b>{kpis.contacted_rate}%</b> • Paid Conversion: <b>{kpis.conversion_rate}%</b></span>
              </span>
              <span style={{ color: '#a7f3d0' }}>
                Report Date : <b>{data?.metadata?.report_date || meta?.today || 'Today'}</b>
              </span>
            </div>
          </div>

          {/* 2. TOP METRICS STRIP (7 KPI CARDS ROW) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '0.45rem'
            }}
          >
            {/* Total Installs */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #2563eb' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Total Installs (Signups)
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#1e3a8a', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.total_installs}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#2563eb', fontWeight: 600 }}>📦 New Signups</div>
            </div>

            {/* Contacted Installs */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #0d9488' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Contacted Installs
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#0f766e', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.contacted_installs}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#0d9488', fontWeight: 600 }}>
                {kpis.contacted_rate}% Contact Rate
              </div>
            </div>

            {/* Follow-up Pending */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #f59e0b' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Follow-up Pending
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#b45309', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.pending_followups}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#f59e0b', fontWeight: 600 }}>⏰ Scheduled Callbacks</div>
            </div>

            {/* Overdue Follow-ups */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #dc2626' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Follow-up Overdue
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#dc2626', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.overdue_followups}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#dc2626', fontWeight: 600 }}>🚨 Immediate Attention</div>
            </div>

            {/* Expired Installs */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #7c3aed' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Expired Installs
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#6d28d9', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.expired_installs}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#7c3aed', fontWeight: 600 }}>
                {kpis.expired_rate}% of Installs
              </div>
            </div>

            {/* Converted to Paid */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #059669', background: '#ecfdf5' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#065f46', minHeight: '26px', lineHeight: 1.15 }}>
                Converted to Paid
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#047857', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.converted_to_paid}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#047857', fontWeight: 700 }}>
                🎉 {kpis.conversion_rate}% Conversion
              </div>
            </div>

            {/* Closed Accounts */}
            <div className="card" style={{ padding: '0.35rem 0.5rem', margin: 0, textAlign: 'center', borderTop: '3px solid #64748b' }}>
              <div style={{ fontSize: '0.66rem', fontWeight: 700, color: 'var(--muted)', minHeight: '26px', lineHeight: 1.15 }}>
                Closed Accounts
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#334155', margin: '0.1rem 0', lineHeight: 1 }}>
                {kpis.closed_count}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 600 }}>🔒 Closed Deals</div>
            </div>
          </div>

          {/* 3. ROW 2: STATUS DONUT, HEALTH DONUT, AND ACTION PRIORITY ALERTS */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>

            {/* Card A: Install Cohort Current Status */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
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
                  👥 Install Cohort Status
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <DonutChart
                  items={statusItems}
                  totalCount={kpis.total_installs}
                  centerLabel="Installs"
                  size={95}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: '120px' }}>
                  {statusItems.map((s) => (
                    <div key={s.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: s.color }} />
                        <span style={{ fontWeight: 600, color: '#334155' }}>{s.name}</span>
                      </span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>
                        {s.count} <span style={{ color: 'var(--muted)', fontSize: '0.65rem' }}>({s.percent}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Card B: Trial & Expiry Health */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #0d9488 0%, #059669 100%)',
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
                  ⚡ Subscription &amp; Expiry Health
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <DonutChart
                  items={expiryHealthItems}
                  totalCount={kpis.total_installs}
                  centerLabel="Accounts"
                  size={95}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1, minWidth: '120px' }}>
                  <div style={{ padding: '0.2rem 0.5rem', background: '#ecfdf5', borderLeft: '3px solid #10b981', borderRadius: '4px', display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                    <span style={{ fontWeight: 600, color: '#065f46' }}>Converted to Paid</span>
                    <b style={{ color: '#047857' }}>{kpis.converted_to_paid}</b>
                  </div>
                  <div style={{ padding: '0.2rem 0.5rem', background: '#eff6ff', borderLeft: '3px solid #3b82f6', borderRadius: '4px', display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                    <span style={{ fontWeight: 600, color: '#1e40af' }}>Active / In Trial</span>
                    <b style={{ color: '#1d4ed8' }}>{Math.max(0, kpis.total_installs - kpis.expired_installs - kpis.converted_to_paid)}</b>
                  </div>
                  <div style={{ padding: '0.2rem 0.5rem', background: '#fef2f2', borderLeft: '3px solid #ef4444', borderRadius: '4px', display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                    <span style={{ fontWeight: 600, color: '#991b1b' }}>Expired Installs</span>
                    <b style={{ color: '#dc2626' }}>{kpis.expired_installs}</b>
                  </div>
                </div>
              </div>
            </div>

            {/* Card C: Action Priority Alerts */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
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
                  🚨 Action Priorities (Today)
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {/* Overdue alert */}
                <div
                  style={{
                    background: '#fef2f2',
                    borderLeft: '4px solid #ef4444',
                    borderRadius: '6px',
                    padding: '0.35rem 0.65rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '1.2rem' }}>⏰</span>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#991b1b', lineHeight: 1.1 }}>
                        Overdue Callbacks
                      </div>
                      <small style={{ color: '#b91c1c', fontSize: '0.62rem' }}>Past scheduled date</small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#dc2626' }}>
                    {kpis.overdue_followups}
                  </div>
                </div>

                {/* Uncontacted installs */}
                <div
                  style={{
                    background: '#fffbeb',
                    borderLeft: '4px solid #f59e0b',
                    borderRadius: '6px',
                    padding: '0.35rem 0.65rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '1.2rem' }}>📞</span>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#92400e', lineHeight: 1.1 }}>
                        Uncontacted Installs
                      </div>
                      <small style={{ color: '#b45309', fontSize: '0.62rem' }}>Need first intro call</small>
                    </div>
                  </div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#b45309' }}>
                    {kpis.uncontacted_installs}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. ROW 3: DAILY INSTALL VOLUME, FUNNEL, AND EXPIRED WIN-BACK */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr 1.2fr', gap: '0.45rem' }}>

            {/* Col 1: Daily Install & Contact Volume */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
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
                  📊 Daily Install Volume &amp; Contact Progress
                </span>
              </div>

              {dailyVolume.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.75rem' }}>No daily installs in this period.</p>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '68px', paddingBottom: '16px', position: 'relative' }}>
                  {dailyVolume.map((item, idx) => {
                    const barHeight = Math.max(8, Math.round((item.installs / maxDailyInstalls) * 44))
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
                        <span style={{ fontSize: '8.5px', fontWeight: 800, color: '#0284c7', marginBottom: '1px' }}>
                          {item.installs}
                        </span>
                        <div
                          style={{
                            width: '100%',
                            maxWidth: '20px',
                            height: `${barHeight}px`,
                            background: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
                            borderRadius: '3px 3px 0 0',
                            boxShadow: '0 1px 3px rgba(2, 132, 199, 0.25)'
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

            {/* Col 2: Installs Conversion Funnel */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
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
                  📈 Installs Conversion Funnel
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {/* Total Installs Step */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.2rem 0.5rem', background: '#eff6ff', borderRadius: '4px', fontSize: '0.72rem' }}>
                  <span style={{ fontWeight: 600, color: '#1e40af' }}>1. Total Installs</span>
                  <b style={{ color: '#1e3a8a' }}>{kpis.total_installs} (100%)</b>
                </div>
                {/* Contacted Step */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.2rem 0.5rem', background: '#f0fdfa', borderRadius: '4px', fontSize: '0.72rem' }}>
                  <span style={{ fontWeight: 600, color: '#0f766e' }}>2. Contacted &amp; Engaged</span>
                  <b style={{ color: '#0f766e' }}>{kpis.contacted_installs} ({kpis.contacted_rate}%)</b>
                </div>
                {/* Converted to Paid Step */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.2rem 0.5rem', background: '#ecfdf5', borderRadius: '4px', fontSize: '0.72rem', border: '1px solid #a7f3d0' }}>
                  <span style={{ fontWeight: 700, color: '#065f46' }}>3. Converted to Paid</span>
                  <b style={{ color: '#047857' }}>{kpis.converted_to_paid} ({kpis.conversion_rate}%)</b>
                </div>
              </div>
            </div>

            {/* Col 3: Expired Installs Win-Back Analysis */}
            <div className="card" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>
              <div style={{ marginBottom: '0.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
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
                  ⌛ Expired Installs Win-Back ({kpis.expired_installs})
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                <div style={{ background: '#f5f3ff', padding: '0.35rem', borderRadius: '6px', textAlign: 'center', border: '1px solid #ede9fe' }}>
                  <small style={{ fontSize: '0.62rem', color: '#6d28d9', fontWeight: 700, display: 'block' }}>📞 Followed Up</small>
                  <b style={{ fontSize: '1.2rem', color: '#5b21b6', lineHeight: 1 }}>{kpis.expired_contacted}</b>
                  <small style={{ fontSize: '0.6rem', color: '#7c3aed', display: 'block' }}>({kpis.expired_contact_rate}%)</small>
                </div>

                <div style={{ background: '#ecfdf5', padding: '0.35rem', borderRadius: '6px', textAlign: 'center', border: '1px solid #d1fae5' }}>
                  <small style={{ fontSize: '0.62rem', color: '#047857', fontWeight: 700, display: 'block' }}>🎉 Won Back (Paid)</small>
                  <b style={{ fontSize: '1.2rem', color: '#065f46', lineHeight: 1 }}>{kpis.expired_converted}</b>
                  <small style={{ fontSize: '0.6rem', color: '#059669', display: 'block' }}>Converted</small>
                </div>
              </div>
            </div>
          </div>

          {/* 5. ROW 4: CUSTOMER FEEDBACK ANALYSIS (INSTALLED COHORT) */}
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
                ⭐ Installed Customers Feedback Analysis
              </span>
            </div>

            {/* Grid of 4 Feedback sub-cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>

              {/* Sub-card 1: Sentiment Donut Chart */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.4rem', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <DonutChart
                  items={sentimentItems}
                  totalCount={data?.feedback_analysis?.total_feedbacks ?? 0}
                  centerLabel="Feedbacks"
                  size={85}
                />

                <div style={{ marginTop: '0.35rem', width: '100%', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                  {data?.feedback_analysis?.sentiment_breakdown?.map((s) => (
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
                  <span>💬 Top Feedback Themes</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {(data?.feedback_analysis?.top_themes || []).slice(0, 5).map((t, idx) => {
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
                  {(data?.feedback_analysis?.word_cloud || []).slice(0, 8).map((tag, idx) => (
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

                {data?.feedback_analysis?.close_reasons?.length > 0 && (
                  <div style={{ marginTop: '0.4rem', paddingTop: '0.3rem', borderTop: '1px dashed #e2e8f0' }}>
                    <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.2rem' }}>
                      🔒 Close Reason Keywords:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                      {data.feedback_analysis.close_reasons.slice(0, 6).map((cr, i) => (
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
                    🏆 Top Feedback
                  </span>
                  <span style={{ color: '#16a34a', fontSize: '0.9rem' }}>✅</span>
                </div>

                <div style={{ margin: '0.35rem 0' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#78350f', fontStyle: 'italic', lineHeight: 1.25 }}>
                    “{data?.feedback_analysis?.most_common_quote || 'Software looks good and easy to use.'}”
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
                    (Mentioned by {data?.feedback_analysis?.most_common_count || 0} Customers)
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
                {(data?.key_takeaways || []).slice(0, 5).map((t, idx) => (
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
                  🚀 Action Plan for Installs
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {(data?.action_plan || []).slice(0, 4).map((act, idx) => {
                  const icons = ['🚨', '📞', '⌛', '💰']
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

            {/* Col 3: Overall Conversion Summary */}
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
                    background: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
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
                  📈 Installs Conversion Summary
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', height: 'calc(100% - 32px)' }}>
                {/* Contact Rate */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>📞 Contact Rate</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0d9488', lineHeight: 1.1 }}>
                    {kpis.contacted_rate}%
                  </b>
                </div>

                {/* Paid Conversion */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>💰 Paid Conversion</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#059669', lineHeight: 1.1 }}>
                    {kpis.conversion_rate}%
                  </b>
                </div>

                {/* Overdue */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>🚨 Overdue Follow-ups</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#dc2626', lineHeight: 1.1 }}>
                    {kpis.overdue_followups}
                  </b>
                </div>

                {/* Expired Installs */}
                <div style={{ background: '#ffffff', padding: '0.35rem', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                  <small style={{ color: 'var(--muted)', fontSize: '0.62rem', fontWeight: 700, display: 'block' }}>⌛ Expired Installs</small>
                  <b style={{ fontSize: '1.25rem', fontWeight: 900, color: '#7c3aed', lineHeight: 1.1 }}>
                    {kpis.expired_installs}
                  </b>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: INSTALLED CUSTOMERS FOLLOW-UP LIST TABLE          */}
      {/* ========================================================= */}
      {!loading && view === 'list' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>

          <div
            style={{
              background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)',
              border: '1px solid #7dd3fc',
              borderLeft: '5px solid #0284c7',
              borderRadius: '10px',
              padding: '0.55rem 0.9rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}
          >
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0c4a6e' }}>
              📥 New Install Customers — Track onboarding calls, trial progress &amp; conversions for recent signups
            </span>
            <span style={{ background: '#0284c7', color: '#fff', padding: '0.15rem 0.6rem', borderRadius: '999px', fontSize: '0.73rem', fontWeight: 700 }}>
              Install Cohort ({displayedItems.length})
            </span>
          </div>

          {/* Sub-Tabs Pills */}
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {tabs.map((tb) => {
              const isAct = tb.id === activeTab
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.4rem 0.85rem',
                    borderRadius: '8px',
                    border: isAct ? `2px solid ${tb.color}` : '1px solid #cbd5e1',
                    background: isAct ? '#ffffff' : '#f8fafc',
                    color: isAct ? tb.color : '#475569',
                    fontWeight: isAct ? 800 : 600,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    boxShadow: isAct ? '0 2px 4px rgba(0,0,0,0.08)' : 'none'
                  }}
                >
                  <span>{tb.label}</span>
                  <span
                    style={{
                      background: isAct ? tb.color : '#e2e8f0',
                      color: isAct ? '#ffffff' : '#334155',
                      padding: '0.05rem 0.45rem',
                      borderRadius: '999px',
                      fontSize: '0.72rem',
                      fontWeight: 700
                    }}
                  >
                    {tb.count}
                  </span>
                </button>
              )
            })}
          </div>

          {displayedItems.length === 0 ? (
            <div className="card" style={{ padding: '2.5rem', textAlign: 'center' }}>
              <p style={{ fontSize: '1.1rem', fontWeight: 700, color: '#334155', margin: '0 0 0.5rem 0' }}>
                No customer installs found in this group.
              </p>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Try selecting "All Installs" or adjusting the date range preset above.
              </p>
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer / Business</th>
                    <th>Phone / WhatsApp</th>
                    <th>Install / Signup Date</th>
                    <th>Subscription / Plan</th>
                    <th>Expiry / End Date</th>
                    <th>Customer Status</th>
                    <th>Next Follow-up</th>
                    <th>Feedback / Discussion</th>
                    <th>Staff</th>
                    <th style={{ textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedItems.map((c) => {
                    const waNumber = (c.phone || '').replace(/\D/g, '')
                    const expInfo = expiryDueText(c.trial_end_date, meta?.today)
                    const stage = getCustomerStage(c, meta?.today)
                    return (
                      <tr key={c.id} style={{ borderLeft: `4px solid ${stage.stripe}` }}>
                        <td>
                          <Link to={'/customers/' + c.id} state={linkState} style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1d4ed8' }}>
                            {c.business_name || c.customer_name || 'Customer #' + c.id}
                          </Link>
                          {c.customer_name && c.business_name && (
                            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>👤 {c.customer_name}</div>
                          )}
                          {c.city && <small style={{ color: 'var(--muted)', display: 'block' }}>📍 {c.city}</small>}
                        </td>

                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <a href={'tel:' + c.phone} style={{ fontWeight: 700, color: '#0369a1' }}>
                              {c.phone}
                            </a>
                            {waNumber && (
                              <a
                                href={`https://wa.me/${waNumber}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Chat on WhatsApp"
                                style={{
                                  background: '#dcfce7',
                                  color: '#15803d',
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '4px',
                                  fontSize: '0.72rem',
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
                          <span style={{ fontWeight: 600 }}>{dmy(c.install_date)}</span>
                          <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>
                            ⚡ {c.usage_count || 1} uses
                          </small>
                        </td>

                        <td>
                          <span
                            className="badge"
                            style={{ background: stage.bg, color: stage.color, border: `1px solid ${stage.border}`, fontWeight: 700 }}
                          >
                            {stage.label}
                          </span>
                          <div style={{ marginTop: '3px', display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span
                              className={
                                'badge ' +
                                (c.subscription_type === 'Paid'
                                  ? 'status-paid'
                                  : c.subscription_type === 'Trial'
                                  ? 's4'
                                  : 's1')
                              }
                              style={{ fontSize: '0.72rem' }}
                            >
                              {c.subscription_type || 'Trial'}
                            </span>
                            {c.plan_name && <small style={{ color: 'var(--muted)', fontSize: '0.72rem' }}>{c.plan_name}</small>}
                          </div>
                        </td>

                        <td>
                          {c.trial_end_date ? (
                            <div>
                              <div>{dmy(c.trial_end_date)}</div>
                              {expInfo && (
                                <span
                                  className={
                                    'badge ' +
                                    (expInfo.kind === 'bad' ? 'status-expired' : expInfo.kind === 'warn' ? 's3' : 's4')
                                  }
                                  style={{ fontSize: '0.72rem', marginTop: '2px' }}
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
                              (c.status === 'Converted to Paid'
                                ? 'status-paid'
                                : c.status === 'Closed'
                                ? 'status-closed'
                                : c.status === 'Expired'
                                ? 'status-expired'
                                : 's' + (meta?.statuses ? meta.statuses.indexOf(c.status) : 0))
                            }
                          >
                            {c.status}
                          </span>
                        </td>

                        <td>
                          {c.next_followup_date ? (
                            <div>
                              <div style={{ fontWeight: 600, color: '#b45309' }}>{dmy(c.next_followup_date)}</div>
                              {(() => {
                                const due = followupDueText(c.next_followup_date, meta?.today)
                                if (!due) return null
                                return (
                                  <span
                                    className={'badge ' + (due.kind === 'bad' ? 'status-expired' : due.kind === 'warn' ? 's3' : 's4')}
                                    style={{ fontSize: '0.7rem', marginTop: '2px' }}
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

                        <td style={{ maxWidth: '240px', whiteSpace: 'normal', fontSize: '0.8rem' }}>
                          {c.feedback || <span className="muted">—</span>}
                        </td>

                        <td>{c.staff || '—'}</td>

                        <td style={{ textAlign: 'center' }}>
                          <Link
                            to={'/customers/' + c.id}
                            state={linkState}
                            className="btn pri"
                            style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem', fontWeight: 700, margin: 0, whiteSpace: 'nowrap' }}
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
      )}
    </div>
  )
}
