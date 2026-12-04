import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { api, setCsrf } from './api.js'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Customers from './pages/Customers.jsx'
import Customer from './pages/Customer.jsx'
import Expiries from './pages/Expiries.jsx'
import PaidFollowups from './pages/PaidFollowups.jsx'
import InstallsReport from './pages/InstallsReport.jsx'
import ImportPage from './pages/Import.jsx'
import ImportResult from './pages/ImportResult.jsx'
import Report from './pages/Report.jsx'
import CallReports from './pages/CallReports.jsx'
import Team from './pages/Team.jsx'
import WhatsApp from './pages/WhatsApp.jsx'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

export default function App() {
  const [user, setUser] = useState(undefined)
  const [meta, setMeta] = useState(null)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const isFollowupRoute = ['/installs-report', '/expiries', '/paid-followups'].some((p) =>
    location.pathname.startsWith(p)
  )
  const [followupOpen, setFollowupOpen] = useState(true)

  const load = useCallback(async () => {
    try {
      const r = await api('/auth/me')
      setCsrf(r.csrf)
      setMeta(await api('/meta'))
      setUser(r.user)
    } catch { setUser(null) }
  }, [])

  useEffect(() => {
    load()
    const h = () => setUser(null)
    window.addEventListener('unauth', h)
    return () => window.removeEventListener('unauth', h)
  }, [load])

  const logout = async () => { try { await api('/auth/logout', { method: 'POST' }) } finally { setUser(null) } }
  const closeMobile = () => setMobileOpen(false)

  if (user === undefined) return <p className="muted pad">Loading…</p>
  if (!user) return <Login onLogin={load} />
  return (
    <Ctx.Provider value={{ user, meta, reloadMeta: load }}>
      <div className={'app-shell' + (collapsed ? ' is-collapsed' : '')}>
        {/* Mobile top header */}
        <div className="mobile-topbar">
          <button type="button" className="btn alt" style={{ padding: '0.3rem 0.6rem', margin: 0 }} onClick={() => setMobileOpen((o) => !o)}>
            ☰
          </button>
          <span className="brand">ServicePro Follow-ups</span>
          <span className="muted" style={{ fontSize: '0.82rem', marginLeft: 'auto' }}>{user.name}</span>
        </div>

        {mobileOpen && <div className="sidebar-backdrop" onClick={closeMobile} />}

        <aside className={'sidebar' + (mobileOpen ? ' open' : '')}>
          <div className="sidebar-top">
            {!collapsed && <span className="brand">ServicePro Follow-ups</span>}
            <button
              type="button"
              className="sidebar-toggle"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? '▶' : '◀'}
            </button>
          </div>

          <nav className="sidebar-nav" onClick={(e) => { if (e.target.closest('a')) closeMobile() }}>
            {!collapsed && <div className="nav-section">Overview</div>}
            <NavLink to="/" end title="Dashboard">
              <span className="nav-ico">📊</span>
              {!collapsed && <span>Dashboard</span>}
            </NavLink>
            <NavLink to="/customers" title="All Customers">
              <span className="nav-ico">👥</span>
              {!collapsed && <span>All Customers</span>}
            </NavLink>

            {!collapsed ? (
              <div className="nav-group">
                <button
                  type="button"
                  className={'nav-group-btn' + (isFollowupRoute ? ' has-active' : '')}
                  onClick={() => setFollowupOpen((o) => !o)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span className="nav-ico">📞</span>
                    <span>Followup</span>
                  </span>
                  <span className="nav-caret">{followupOpen ? '▾' : '▸'}</span>
                </button>
                {followupOpen && (
                  <div className="nav-submenu">
                    <NavLink to="/installs-report" className="nav-installs" title="New Installs">
                      <span className="nav-ico">📥</span>
                      <span>New Installs</span>
                    </NavLink>
                    <NavLink to="/expiries" className="nav-trial" title="Trial Expiries">
                      <span className="nav-ico">⏳</span>
                      <span>Trial Expiries</span>
                    </NavLink>
                    <NavLink to="/paid-followups" className="nav-paid" title="Paid & Paid Expiries">
                      <span className="nav-ico">💎</span>
                      <span>Paid &amp; Paid Expiries</span>
                    </NavLink>
                  </div>
                )}
              </div>
            ) : (
              <>
                <NavLink to="/installs-report" className="nav-installs" title="Followup: New Installs">
                  <span className="nav-ico">📥</span>
                </NavLink>
                <NavLink to="/expiries" className="nav-trial" title="Followup: Trial Expiries">
                  <span className="nav-ico">⏳</span>
                </NavLink>
                <NavLink to="/paid-followups" className="nav-paid" title="Followup: Paid & Paid Expiries">
                  <span className="nav-ico">💎</span>
                </NavLink>
              </>
            )}

            {!collapsed && <div className="nav-section">Reports &amp; Tools</div>}
            <NavLink to="/call-reports" title="Call Reports">
              <span className="nav-ico">📞</span>
              {!collapsed && <span>Call Reports</span>}
            </NavLink>
            <NavLink to="/report" title="Feedback report">
              <span className="nav-ico">⭐</span>
              {!collapsed && <span>Feedback report</span>}
            </NavLink>
            <NavLink to="/import" title="Import">
              <span className="nav-ico">📤</span>
              {!collapsed && <span>Import</span>}
            </NavLink>
            <NavLink to="/whatsapp" title="WhatsApp">
              <span className="nav-ico">💬</span>
              {!collapsed && <span>WhatsApp</span>}
            </NavLink>
            {user.role === 'admin' && (
              <NavLink to="/team" title="Team">
                <span className="nav-ico">🛡️</span>
                {!collapsed && <span>Team</span>}
              </NavLink>
            )}
          </nav>

          <div className="sidebar-footer">
            {!collapsed && (
              <div className="sidebar-user">
                <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>👤 {user.name}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--muted)', textTransform: 'capitalize' }}>{user.role}</div>
              </div>
            )}
            <button type="button" className="btn alt" onClick={logout} style={{ width: '100%', padding: '0.4rem 0.6rem', fontSize: '0.82rem', margin: 0 }} title="Log out">
              {collapsed ? '🚪' : 'Log out'}
            </button>
          </div>
        </aside>

        <main className="app-main">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/customers/new" element={<Customer />} />
            <Route path="/customers/:id" element={<Customer />} />
            <Route path="/expiries" element={<Expiries />} />
            <Route path="/paid-followups" element={<PaidFollowups />} />
            <Route path="/installs-report" element={<InstallsReport />} />
            <Route path="/call-reports" element={<CallReports />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/imports/:id" element={<ImportResult />} />
            <Route path="/report" element={<Report />} />
            <Route path="/whatsapp" element={<WhatsApp />} />
            <Route path="/team" element={user.role === 'admin' ? <Team /> : <Navigate to="/" />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </main>
      </div>
    </Ctx.Provider>
  )
}
