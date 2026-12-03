import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import {
  CheckCircleIcon,
  CpuIcon,
  DatabaseIcon,
  GlobeIcon,
  LayersIcon,
  LayoutGridIcon,
  PlusIcon,
  RefreshIcon,
  ServerIcon
} from '../components/Icons'
import './AdminDashboard.css'

const API_URL = ''

const getToken = () => localStorage.getItem('token')

const getHeaders = () => ({
  Authorization: `Bearer ${getToken()}`
})

function Dashboard() {
  const navigate = useNavigate()

  const [user, setUser] = useState(null)
  const [masterData, setMasterData] = useState([])
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)
  const [message, setMessage] = useState('')

  const [category, setCategory] = useState('region')
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [cpu, setCpu] = useState('')
  const [ram, setRam] = useState('')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [showAddForm, setShowAddForm] = useState(false)

  // LOAD ADMIN PROFILE
  const getProfile = useCallback(async () => {
    if (!getToken()) {
      navigate('/', { replace: true })
      return false
    }

    try {
      const response = await fetch(
        `${API_URL}/api/auth/profile`,
        { headers: getHeaders() }
      )

      const data = await response.json()

      if (response.ok && data.user?.role === 'admin') {
        setUser(data.user)
        return true
      }

      localStorage.removeItem('token')
      navigate('/', { replace: true })
      return false
    } catch (error) {
      console.error(error)
      setMessage('Unable to load admin profile')
      return false
    }
  }, [navigate])

  // LOAD MASTER DATA
  const getMasterData = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_URL}/api/master-data`,
        { headers: getHeaders() }
      )

      const data = await response.json()

      if (response.ok) {
        setMasterData(
          Array.isArray(data.masterData) ? data.masterData : []
        )
      } else {
        setMessage(data.message || 'Unable to load master data')
      }
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
    }
  }, [])

  // INITIAL LOAD
  useEffect(() => {
    const loadDashboard = async () => {
      const valid = await getProfile()

      if (valid) {
        await getMasterData()
      }

      setLoading(false)
    }

    loadDashboard()
  }, [getMasterData, getProfile])

  // ADD MASTER DATA
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (processing) return

    setMessage('')

    const newMasterData = {
      category,
      name: name.trim(),
      value: value.trim()
    }

    if (category === 'instanceType') {
      newMasterData.cpu = Number(cpu)
      newMasterData.ram = Number(ram)
    }

    setProcessing(true)

    try {
      const response = await fetch(
        `${API_URL}/api/master-data`,
        {
          method: 'POST',
          headers: {
            ...getHeaders(),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(newMasterData)
        }
      )

      const data = await response.json()

      if (response.ok) {
        setMessage('Master data created successfully')
        setName('')
        setValue('')
        setCpu('')
        setRam('')
        await getMasterData()
      } else {
        setMessage(data.message || 'Unable to create master data')
      }
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
    } finally {
      setProcessing(false)
    }
  }

  // ENABLE / DISABLE
  const handleToggleStatus = async (item) => {
    if (processing) return

    setProcessing(true)
    setMessage('')

    try {
      const response = await fetch(
        `${API_URL}/api/master-data/${item._id}`,
        {
          method: 'PUT',
          headers: {
            ...getHeaders(),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            isActive: !item.isActive
          })
        }
      )

      const data = await response.json()

      if (response.ok) {
        setMessage(
          `Master data ${
            item.isActive ? 'disabled' : 'enabled'
          } successfully`
        )
        await getMasterData()
      } else {
        setMessage(data.message || 'Unable to update master data')
      }
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
    } finally {
      setProcessing(false)
    }
  }

  // DELETE MASTER DATA
  const handleDelete = async (id) => {
    if (processing) return

    const confirmed = window.confirm(
      'Are you sure you want to permanently delete this master data record?'
    )

    if (!confirmed) return

    setProcessing(true)
    setMessage('')

    try {
      const response = await fetch(
        `${API_URL}/api/master-data/${id}`,
        {
          method: 'DELETE',
          headers: getHeaders()
        }
      )

      const data = await response.json()

      if (response.ok) {
        setMessage('Master data deleted successfully')
        await getMasterData()
      } else {
        setMessage(data.message || 'Unable to delete master data')
      }
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
    } finally {
      setProcessing(false)
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('token')
    navigate('/', { replace: true })
  }

  // STATISTICS
  const totalRecords = masterData.length
  const activeRecords = masterData.filter((item) => item.isActive).length
  const regions = masterData.filter((item) => item.category === 'region').length
  const servicesCount = masterData.filter((item) => item.category === 'service').length
  const instanceTypes = masterData.filter((item) => item.category === 'instanceType').length
  const storageTypes = masterData.filter((item) => item.category === 'storageType').length

  const categoryLabels = {
    region: 'AWS Region',
    service: 'AWS Service',
    instanceType: 'Instance Type',
    storageType: 'Storage Type'
  }

  // SEARCH AND FILTER
  const filteredData = masterData.filter((item) => {
    const query = search.toLowerCase().trim()

    const matchesSearch =
      (item.name || '').toLowerCase().includes(query) ||
      (item.value || '').toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query)

    const matchesCategory =
      categoryFilter === 'All' || item.category === categoryFilter

    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Active' && item.isActive) ||
      (statusFilter === 'Disabled' && !item.isActive)

    return matchesSearch && matchesCategory && matchesStatus
  })

  const navSections = [
    {
      label: 'Catalog Overview',
      items: [
        {
          id: 'all',
          label: 'All Master Data',
          icon: <LayoutGridIcon size={16} />,
          active: categoryFilter === 'All',
          badge: totalRecords,
          onClick: () => setCategoryFilter('All')
        }
      ]
    },
    {
      label: 'Categories',
      items: [
        {
          id: 'region',
          label: 'AWS Regions',
          icon: <GlobeIcon size={16} />,
          active: categoryFilter === 'region',
          badge: regions,
          onClick: () => setCategoryFilter('region')
        },
        {
          id: 'service',
          label: 'AWS Services',
          icon: <ServerIcon size={16} />,
          active: categoryFilter === 'service',
          badge: servicesCount,
          onClick: () => setCategoryFilter('service')
        },
        {
          id: 'instanceType',
          label: 'Instance Types',
          icon: <CpuIcon size={16} />,
          active: categoryFilter === 'instanceType',
          badge: instanceTypes,
          onClick: () => setCategoryFilter('instanceType')
        },
        {
          id: 'storageType',
          label: 'Storage Types',
          icon: <DatabaseIcon size={16} />,
          active: categoryFilter === 'storageType',
          badge: storageTypes,
          onClick: () => setCategoryFilter('storageType')
        }
      ]
    }
  ]

  if (loading) {
    return (
      <div className="cloudops-loader-shell">
        <div className="cloudops-loader-spinner" />
        <div className="cloudops-loader-text">
          Loading Admin Console...
        </div>
      </div>
    )
  }

  const activeTitle =
    categoryFilter === 'All'
      ? 'Master Data Catalog'
      : categoryLabels[categoryFilter] || 'Master Data Catalog'

  return (
    <AppShell
      workspaceName="Admin Console"
      workspaceTag="ADMIN"
      pageTitle={activeTitle}
      user={user}
      navSections={navSections}
      onLogout={handleLogout}
      logoutDisabled={processing}
      headerActions={
        <>
          <button
            type="button"
            className="admin-topbar-secondary"
            onClick={getMasterData}
            disabled={processing}
          >
            <RefreshIcon size={14} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            className="admin-topbar-primary"
            onClick={() => setShowAddForm((prev) => !prev)}
          >
            <PlusIcon size={14} />
            <span>{showAddForm ? 'Close Form' : 'New Record'}</span>
          </button>
        </>
      }
    >
      <div className="admin-view">
        {/* HEADER */}
        <section className="admin-welcome">
          <div>
            <h1>{activeTitle}</h1>
            <p>
              Manage cloud regions, compute instance catalogs, and resource
              availability for BOM requests.
            </p>
          </div>
        </section>

        {/* COMPACT KPI STRIP WITH LIVE MICRO-BARS */}
        <section className="admin-stats">
          <div className="admin-stat-card glow-indigo">
            <div className="admin-stat-top">
              <span>Total Entries</span>
              <span className="admin-stat-icon indigo">
                <LayersIcon size={16} />
              </span>
            </div>
            <div className="admin-stat-val-row">
              <strong>{totalRecords}</strong>
              <span className="admin-stat-chip">Catalog</span>
            </div>
            <div className="kpi-micro-bar">
              <div className="kpi-micro-fill indigo" style={{ width: totalRecords ? '100%' : '0%' }} />
            </div>
          </div>

          <div className="admin-stat-card glow-emerald">
            <div className="admin-stat-top">
              <span>Active &amp; Live</span>
              <span className="admin-stat-icon emerald">
                <CheckCircleIcon size={16} />
              </span>
            </div>
            <div className="admin-stat-val-row">
              <strong>{activeRecords}</strong>
              <span className="admin-stat-chip emerald">
                {totalRecords ? `${Math.round((activeRecords / totalRecords) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill emerald"
                style={{ width: totalRecords ? `${(activeRecords / totalRecords) * 100}%` : '0%' }}
              />
            </div>
          </div>

          <div className="admin-stat-card glow-amber">
            <div className="admin-stat-top">
              <span>AWS Regions</span>
              <span className="admin-stat-icon amber">
                <GlobeIcon size={16} />
              </span>
            </div>
            <div className="admin-stat-val-row">
              <strong>{regions}</strong>
              <span className="admin-stat-chip">Global</span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill amber"
                style={{ width: totalRecords ? `${(regions / totalRecords) * 100}%` : '0%' }}
              />
            </div>
          </div>

          <div className="admin-stat-card glow-violet">
            <div className="admin-stat-top">
              <span>Instance Types</span>
              <span className="admin-stat-icon violet">
                <CpuIcon size={16} />
              </span>
            </div>
            <div className="admin-stat-val-row">
              <strong>{instanceTypes}</strong>
              <span className="admin-stat-chip">Compute</span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill violet"
                style={{ width: totalRecords ? `${(instanceTypes / totalRecords) * 100}%` : '0%' }}
              />
            </div>
          </div>
        </section>

        {/* CATALOG DISTRIBUTION TELEMETRY BAR */}
        {totalRecords > 0 && (
          <div className="telemetry-bar-card">
            <div className="telemetry-bar-top">
              <span className="telemetry-bar-label">Catalog Composition</span>
              <div className="telemetry-legend">
                <span className="telemetry-legend-item">
                  <span className="telemetry-dot amber" /> Regions <strong>{regions}</strong>
                </span>
                <span className="telemetry-legend-item">
                  <span className="telemetry-dot indigo" /> Services <strong>{servicesCount}</strong>
                </span>
                <span className="telemetry-legend-item">
                  <span className="telemetry-dot violet" /> Instances <strong>{instanceTypes}</strong>
                </span>
                <span className="telemetry-legend-item">
                  <span className="telemetry-dot cyan" /> Storage <strong>{storageTypes}</strong>
                </span>
              </div>
            </div>
            <div className="telemetry-track">
              {regions > 0 && <div className="telemetry-seg amber" style={{ width: `${(regions / totalRecords) * 100}%` }} />}
              {servicesCount > 0 && <div className="telemetry-seg indigo" style={{ width: `${(servicesCount / totalRecords) * 100}%` }} />}
              {instanceTypes > 0 && <div className="telemetry-seg violet" style={{ width: `${(instanceTypes / totalRecords) * 100}%` }} />}
              {storageTypes > 0 && <div className="telemetry-seg cyan" style={{ width: `${(storageTypes / totalRecords) * 100}%` }} />}
            </div>
          </div>
        )}

        {message && (
          <div className="admin-message" role="status">
            {message}
          </div>
        )}

        {/* COLLAPSIBLE / QUICK ADD MASTER DATA PANEL */}
        {showAddForm && (
          <section className="admin-panel admin-add-panel">
            <div className="admin-panel-header">
              <div>
                <span className="admin-section-label">NEW CATALOG ENTRY</span>
                <h2>Add Master Data</h2>
                <p>
                  Configure AWS options selectable by users during BOM creation.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label htmlFor="category">Category</label>
                  <select
                    id="category"
                    value={category}
                    disabled={processing}
                    onChange={(e) => {
                      setCategory(e.target.value)
                      setCpu('')
                      setRam('')
                    }}
                  >
                    <option value="region">AWS Region</option>
                    <option value="service">AWS Service</option>
                    <option value="instanceType">Instance Type</option>
                    <option value="storageType">Storage Type</option>
                  </select>
                </div>

                <div className="admin-field">
                  <label htmlFor="name">Display Name</label>
                  <input
                    id="name"
                    type="text"
                    placeholder={
                      category === 'region'
                        ? 'Example: Mumbai'
                        : category === 'instanceType'
                          ? 'Example: t3.medium'
                          : 'Enter display name'
                    }
                    value={name}
                    disabled={processing}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="admin-field">
                  <label htmlFor="value">Configuration Value</label>
                  <input
                    id="value"
                    type="text"
                    placeholder={
                      category === 'region'
                        ? 'Example: ap-south-1'
                        : category === 'instanceType'
                          ? 'Example: t3.medium'
                          : 'Enter configuration value'
                    }
                    value={value}
                    disabled={processing}
                    onChange={(e) => setValue(e.target.value)}
                    required
                  />
                </div>

                {category === 'instanceType' && (
                  <>
                    <div className="admin-field">
                      <label htmlFor="cpu">CPU (vCPU)</label>
                      <input
                        id="cpu"
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Example: 2"
                        value={cpu}
                        disabled={processing}
                        onChange={(e) => setCpu(e.target.value)}
                        required
                      />
                    </div>

                    <div className="admin-field">
                      <label htmlFor="ram">RAM (GB)</label>
                      <input
                        id="ram"
                        type="number"
                        min="1"
                        step="any"
                        placeholder="Example: 4"
                        value={ram}
                        disabled={processing}
                        onChange={(e) => setRam(e.target.value)}
                        required
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="admin-form-foot">
                <button
                  className="admin-add-btn"
                  type="submit"
                  disabled={processing}
                >
                  {!processing && <PlusIcon size={14} />}
                  <span>{processing ? 'Saving...' : 'Create Record'}</span>
                </button>
              </div>
            </form>
          </section>
        )}

        {/* MASTER DATA TABLE */}
        <section className="admin-panel">
          <div className="admin-table-header">
            <div>
              <h2>Master Data Records</h2>
              <p>
                Showing {filteredData.length} of {masterData.length} configured
                entries
              </p>
            </div>

            <div className="admin-filters">
              <input
                type="search"
                placeholder="Search name, value, category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="All">All Categories</option>
                <option value="region">AWS Region</option>
                <option value="service">AWS Service</option>
                <option value="instanceType">Instance Type</option>
                <option value="storageType">Storage Type</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
              >
                <option value="All">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Disabled">Disabled</option>
              </select>
            </div>
          </div>

          {filteredData.length > 0 ? (
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Name</th>
                    <th>Value</th>
                    <th>vCPU</th>
                    <th>Memory</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredData.map((item) => (
                    <tr key={item._id}>
                      <td>
                        <span className={`admin-category cat-${item.category}`}>
                          {categoryLabels[item.category] || item.category}
                        </span>
                      </td>

                      <td className="admin-strong">{item.name}</td>

                      <td className="admin-value">
                        <code>{item.value}</code>
                      </td>

                      <td className="admin-num">
                        {item.cpu == null ? '—' : `${item.cpu} vCPU`}
                      </td>

                      <td className="admin-num">
                        {item.ram == null ? '—' : `${item.ram} GB`}
                      </td>

                      <td>
                        <span
                          className={
                            item.isActive
                              ? 'admin-status active'
                              : 'admin-status disabled'
                          }
                        >
                          {item.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>

                      <td>
                        <div className="admin-actions">
                          <button
                            type="button"
                            className="admin-toggle"
                            disabled={processing}
                            onClick={() => handleToggleStatus(item)}
                          >
                            {item.isActive ? 'Disable' : 'Enable'}
                          </button>

                          <button
                            type="button"
                            className="admin-delete"
                            disabled={processing}
                            onClick={() => handleDelete(item._id)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-empty">
              <div className="admin-empty-icon">
                <LayersIcon size={22} />
              </div>

              <h3>
                {masterData.length === 0
                  ? 'No master data records yet'
                  : 'No matching records'}
              </h3>

              <p>
                {masterData.length === 0
                  ? 'Click "New Record" in the top bar to add your first infrastructure option.'
                  : 'Try adjusting your search or category filter.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}

export default Dashboard
