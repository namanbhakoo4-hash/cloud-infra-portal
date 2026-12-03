import { useEffect, useState } from 'react'
import {
  ChevronRightIcon,
  CloudLogoIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  SunIcon,
  XIcon
} from './Icons'
import './AppShell.css'

export default function AppShell({
  workspaceName = 'Workspace',
  workspaceTag = 'AWS',
  pageTitle = 'Overview',
  user,
  navSections = [],
  headerActions = null,
  onLogout,
  logoutDisabled = false,
  children
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('cloudops-enterprise-theme')
    return saved === 'dark' ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('cloudops-enterprise-theme', theme)
  }, [theme])

  const initial = user?.name?.charAt(0)?.toUpperCase() || workspaceName.charAt(0).toUpperCase()

  return (
    <div className="shell-root">
      {sidebarOpen && (
        <div
          className="shell-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* CLEAN ENTERPRISE SIDEBAR */}
      <aside className={`shell-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="shell-sidebar-top">
          <div className="shell-brand">
            <div className="shell-brand-mark">
              <CloudLogoIcon size={18} />
            </div>
            <div className="shell-brand-copy">
              <span className="shell-brand-name">Cloud Infra Portal</span>
            </div>
          </div>

          <button
            type="button"
            className="shell-mobile-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* WORKSPACE CONTEXT */}
        <div className="shell-workspace-card">
          <div className="shell-workspace-row">
            <span className="shell-workspace-title">{workspaceName}</span>
            <span className="shell-workspace-pill">{workspaceTag}</span>
          </div>
        </div>

        {/* NAVIGATION */}
        <nav className="shell-nav" aria-label="Workspace navigation">
          {navSections.map((section) => (
            <div className="shell-nav-group" key={section.label}>
              <div className="shell-nav-label">{section.label}</div>
              <div className="shell-nav-items">
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`shell-nav-item ${item.active ? 'is-active' : ''}`}
                    onClick={() => {
                      item.onClick?.()
                      setSidebarOpen(false)
                    }}
                  >
                    <span className="shell-nav-icon">{item.icon}</span>
                    <span className="shell-nav-text">{item.label}</span>
                    {item.badge != null && item.badge !== '' && (
                      <span className={`shell-nav-badge ${item.badgeTone || ''}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* SIDEBAR FOOTER */}
        <div className="shell-sidebar-footer">
          <div className="shell-theme-segmented" role="group" aria-label="Appearance">
            <button
              type="button"
              className={theme === 'light' ? 'is-active' : ''}
              onClick={() => setTheme('light')}
            >
              <SunIcon size={13} />
              <span>Light</span>
            </button>
            <button
              type="button"
              className={theme === 'dark' ? 'is-active' : ''}
              onClick={() => setTheme('dark')}
            >
              <MoonIcon size={13} />
              <span>Dark</span>
            </button>
          </div>

          <div className="shell-user-card">
            <div className="shell-user-avatar" title={user?.name || workspaceName}>
              {initial}
            </div>
            <div className="shell-user-meta">
              <strong>{user?.name || workspaceName}</strong>
              <span>{user?.email || workspaceName}</span>
            </div>
            {onLogout && (
              <button
                type="button"
                className="shell-logout-icon-btn"
                onClick={onLogout}
                disabled={logoutDisabled}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOutIcon size={15} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* MAIN WORKSPACE COLUMN */}
      <div className="shell-content-column">
        <header className="shell-topbar">
          <div className="shell-topbar-left">
            <button
              type="button"
              className="shell-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <MenuIcon size={18} />
            </button>

            <div className="shell-breadcrumb">
              <span className="shell-crumb-muted">Cloud Infra Portal</span>
              <ChevronRightIcon size={13} className="shell-crumb-sep" />
              <span className="shell-crumb-muted">{workspaceName}</span>
              <ChevronRightIcon size={13} className="shell-crumb-sep" />
              <span className="shell-crumb-current">{pageTitle}</span>
            </div>
          </div>

          <div className="shell-topbar-right">
            {headerActions}
          </div>
        </header>

        <main className="shell-main">
          {children}
        </main>
      </div>
    </div>
  )
}
