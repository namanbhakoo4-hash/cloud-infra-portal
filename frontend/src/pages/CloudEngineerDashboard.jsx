import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import {
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  LayersIcon,
  LayoutGridIcon,
  RefreshIcon,
  TerminalIcon,
  XIcon
} from '../components/Icons'
import './CloudEngineerDashboard.css'

const API_URL = ''

const getToken = () => localStorage.getItem('token')

const getHeaders = () => ({
  Authorization: `Bearer ${getToken()}`
})

function CloudEngineerDashboard() {
  const navigate = useNavigate()

  const [user, setUser] = useState(null)
  const [boms, setBoms] = useState([])
  const [selectedBom, setSelectedBom] = useState(null)
  const [engineerRemarks, setEngineerRemarks] = useState('')
  const [message, setMessage] = useState('')
  const [processing, setProcessing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  // Prevent duplicate review submissions
  const reviewInProgress = useRef(false)

  // GET PROFILE
  const getProfile = useCallback(async () => {
    const token = getToken()

    if (!token) {
      navigate('/', { replace: true })
      return false
    }

    try {
      const response = await fetch(`${API_URL}/api/auth/profile`, {
        headers: getHeaders()
      })

      const data = await response.json()

      if (response.ok && data.user?.role === 'cloud_engineer') {
        setUser(data.user)
        return true
      }

      localStorage.removeItem('token')
      navigate('/', { replace: true })
      return false
    } catch (error) {
      console.error(error)
      setMessage('Unable to load profile')
      return false
    }
  }, [navigate])

  // GET ALL BOMS
  const getBoms = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/bom/all`, {
        headers: getHeaders()
      })

      const data = await response.json()

      if (response.ok) {
        const bomList = Array.isArray(data) ? data : []
        setBoms(bomList)
        return bomList
      }

      setMessage(data.message || 'Unable to load BOM requests')
      return []
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
      return []
    }
  }, [])

  // DOWNLOAD BOM CSV
  const handleDownloadCsv = async (bom) => {
    try {
      setMessage(`Preparing CSV export for ${bom.ticketId || 'this BOM'}...`)

      const response = await fetch(
        `${API_URL}/api/bom/${bom._id}/export.csv`,
        {
          method: 'GET',
          headers: getHeaders()
        }
      )

      if (!response.ok) {
        let errorMessage = 'Unable to download BOM CSV'

        try {
          const data = await response.json()
          errorMessage = data.message || errorMessage
        } catch (error) {
          console.error('CSV export error response:', error)
        }

        throw new Error(errorMessage)
      }

      const csvBlob = await response.blob()
      const downloadUrl = window.URL.createObjectURL(csvBlob)
      const link = document.createElement('a')
      const safeTicketId = String(bom.ticketId || bom._id)
        .replace(/[^a-zA-Z0-9_-]/g, '_')

      link.href = downloadUrl
      link.download = `${safeTicketId}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(downloadUrl)

      setMessage(`CSV exported successfully for ${bom.ticketId || 'the selected BOM'}.`)
    } catch (error) {
      console.error('BOM CSV download error:', error)
      setMessage(error.message || 'Unable to download BOM CSV')
    }
  }

  // INITIAL LOAD
  useEffect(() => {
    const loadDashboard = async () => {
      const validProfile = await getProfile()

      if (validProfile) {
        await getBoms()
      }

      setLoading(false)
    }

    loadDashboard()
  }, [getBoms, getProfile])

  // VIEW BOM
  const handleViewBom = (bom) => {
    if (reviewInProgress.current) return

    setSelectedBom(bom)
    setEngineerRemarks(bom.engineerRemarks || '')
    setMessage('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }

  const handleCloseBom = () => {
    if (reviewInProgress.current) return

    setSelectedBom(null)
    setEngineerRemarks('')
    setMessage('')
  }

  // REVIEW BOM
  const handleReview = async (status) => {
    if (reviewInProgress.current) return

    if (!selectedBom) {
      setMessage('Please select a BOM first')
      return
    }

    if (selectedBom.status !== 'Pending Review') {
      setMessage('This BOM has already been reviewed')
      return
    }

    if (
      (status === 'Changes Requested' || status === 'Rejected') &&
      !engineerRemarks.trim()
    ) {
      setMessage(
        'Please enter remarks before requesting changes or rejecting the BOM'
      )
      return
    }

    reviewInProgress.current = true
    setProcessing(true)

    setMessage(
      status === 'Approved'
        ? 'Running Terraform automation. Please wait...'
        : 'Submitting review. Please wait...'
    )

    try {
      const response = await fetch(
        `${API_URL}/api/bom/${selectedBom._id}/review`,
        {
          method: 'PUT',
          headers: {
            ...getHeaders(),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            status,
            engineerRemarks
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        setMessage(data.message || 'Unable to review BOM')
        return
      }

      const updatedBoms = await getBoms()

      const updatedBom = updatedBoms.find(
        (bom) => bom._id === selectedBom._id
      )

      // Keep the reviewed request open
      setSelectedBom(updatedBom || data.bom || null)

      setMessage(data.message || `BOM ${status} successfully`)
    } catch (error) {
      console.error(error)
      setMessage(
        'Unable to connect to server. Check the BOM status before retrying.'
      )
    } finally {
      reviewInProgress.current = false
      setProcessing(false)
    }
  }

  // TERRAFORM STATUS
  const getTerraformStatus = (bom, field) => {
    if (!bom?.terraformExecution?.executedAt) {
      return 'Not Recorded'
    }

    return bom.terraformExecution[field] || 'Not Recorded'
  }

  const getTerraformStatusClass = (status) => {
    if (status === 'Success') return 'ce-status-approved'
    if (status === 'Failed') return 'ce-status-rejected'
    return 'ce-status-neutral'
  }

  const getBomStatusClass = (status) => {
    switch (status) {
      case 'Approved':
        return 'ce-status-approved'

      case 'Pending Review':
        return 'ce-status-pending'

      case 'Changes Requested':
        return 'ce-status-changes'

      case 'Rejected':
      case 'Plan Failed':
        return 'ce-status-rejected'

      default:
        return 'ce-status-neutral'
    }
  }

  const renderTerraformResults = (bom) => {
    const execution = bom.terraformExecution

    const steps = [
      { label: 'Terraform File Generation', field: 'generation' },
      { label: 'Terraform Init', field: 'init' },
      { label: 'Terraform Validate', field: 'validate' },
      { label: 'Simulated Plan', field: 'plan' }
    ]

    return (
      <div className="ce-terraform-panel">
        <div className="ce-tf-head">
          <div className="ce-tf-title">
            <span className="ce-tf-icon">
              <TerminalIcon size={15} />
            </span>
            <div>
              <h3>Terraform Pipeline</h3>
              <p>Automated IaC generation &amp; validation</p>
            </div>
          </div>

          <span className="ce-simulation-label">SIMULATED</span>
        </div>

        <div className="ce-terraform-steps">
          {steps.map((step, index) => {
            const status = getTerraformStatus(bom, step.field)

            return (
              <div className="ce-terraform-step" key={step.field}>
                <div className="ce-terraform-step-name">
                  <span className="ce-step-index">0{index + 1}</span>
                  <span>{step.label}</span>
                </div>

                <span
                  className={`ce-status ${getTerraformStatusClass(status)}`}
                >
                  {status}
                </span>
              </div>
            )
          })}
        </div>

        <div className="ce-terraform-meta">
          <p>
            <strong>Plan Type:</strong>{' '}
            <code>
              {execution?.executedAt
                ? execution.planType || 'SIMULATED'
                : 'Not Recorded'}
            </code>
          </p>

          {execution?.terraformFolder && (
            <p>
              <strong>Folder:</strong>{' '}
              <code className="ce-break-text">{execution.terraformFolder}</code>
            </p>
          )}

          {execution?.executedAt && (
            <p>
              <strong>Executed:</strong>{' '}
              <span>{new Date(execution.executedAt).toLocaleString()}</span>
            </p>
          )}
        </div>

        <div className="ce-info-note">
          This workflow generates Terraform files and records validation
          results. The plan is simulated — no live AWS resources have been
          deployed.
        </div>
      </div>
    )
  }

  const handleLogout = () => {
    if (reviewInProgress.current) return

    localStorage.removeItem('token')
    navigate('/', { replace: true })
  }

  // SUMMARY COUNTS
  const totalRequests = boms.length
  const pendingRequests = boms.filter((bom) => bom.status === 'Pending Review').length
  const approvedRequests = boms.filter((bom) => bom.status === 'Approved').length
  const changesRequested = boms.filter((bom) => bom.status === 'Changes Requested').length

  // SEARCH AND FILTER
  const filteredBoms = boms.filter((bom) => {
    const query = search.toLowerCase().trim()

    const matchesSearch =
      (bom.ticketId || '').toLowerCase().includes(query) ||
      (bom.projectName || '').toLowerCase().includes(query) ||
      (bom.createdBy?.name || '').toLowerCase().includes(query) ||
      (bom.region || '').toLowerCase().includes(query)

    const matchesStatus =
      statusFilter === 'All' || bom.status === statusFilter

    return matchesSearch && matchesStatus
  })

  const navSections = [
    {
      label: 'Review Desk',
      items: [
        {
          id: 'all',
          label: 'All BOM Requests',
          icon: <LayoutGridIcon size={16} />,
          active: statusFilter === 'All',
          badge: totalRequests,
          onClick: () => setStatusFilter('All')
        },
        {
          id: 'pending',
          label: 'Pending Review',
          icon: <ClockIcon size={16} />,
          active: statusFilter === 'Pending Review',
          badge: pendingRequests,
          badgeTone: pendingRequests > 0 ? 'warning' : '',
          onClick: () => setStatusFilter('Pending Review')
        },
        {
          id: 'approved',
          label: 'Approved & Terraform',
          icon: <CheckCircleIcon size={16} />,
          active: statusFilter === 'Approved',
          badge: approvedRequests,
          badgeTone: 'success',
          onClick: () => setStatusFilter('Approved')
        },
        {
          id: 'changes',
          label: 'Changes Requested',
          icon: <RefreshIcon size={16} />,
          active: statusFilter === 'Changes Requested',
          badge: changesRequested,
          badgeTone: changesRequested > 0 ? 'violet' : '',
          onClick: () => setStatusFilter('Changes Requested')
        }
      ]
    }
  ]

  if (loading) {
    return (
      <div className="cloudops-loader-shell">
        <div className="cloudops-loader-spinner" />
        <div className="cloudops-loader-text">
          Loading Cloud Engineer Console...
        </div>
      </div>
    )
  }

  const pageTitle = selectedBom
    ? `Inspecting ${selectedBom.ticketId || 'BOM'}`
    : statusFilter === 'All'
      ? 'All Requests'
      : statusFilter

  return (
    <AppShell
      workspaceName="Engineer Desk"
      workspaceTag="ENGINEER"
      pageTitle={pageTitle}
      user={user}
      navSections={navSections}
      onLogout={handleLogout}
      logoutDisabled={processing}
      headerActions={
        <button
          type="button"
          className="ce-topbar-refresh"
          onClick={getBoms}
          disabled={processing}
        >
          <RefreshIcon size={14} />
          <span>Sync Queue</span>
        </button>
      }
    >
      <div className="ce-view">
        {/* WELCOME */}
        <section className="ce-welcome">
          <div>
            <h1>Infrastructure Review Queue</h1>
            <p>
              Audit submitted AWS BOM requests, approve architectures, and
              inspect automated Terraform validations.
            </p>
          </div>
        </section>

        {/* COMPACT KPI STRIP WITH LIVE MICRO-BARS */}
        <div className="ce-stats-grid">
          <div className="ce-stat-card glow-indigo">
            <div className="ce-stat-top">
              <span>Total Requests</span>
              <span className="ce-stat-icon ce-icon-indigo">
                <LayersIcon size={16} />
              </span>
            </div>
            <div className="ce-stat-val-row">
              <div className="ce-stat-value">{totalRequests}</div>
              <span className="ce-stat-chip">All time</span>
            </div>
            <div className="kpi-micro-bar">
              <div className="kpi-micro-fill indigo" style={{ width: totalRequests ? '100%' : '0%' }} />
            </div>
          </div>

          <div className="ce-stat-card glow-amber">
            <div className="ce-stat-top">
              <span>Pending Review</span>
              <span className="ce-stat-icon ce-icon-amber">
                <ClockIcon size={16} />
              </span>
            </div>
            <div className="ce-stat-val-row">
              <div className="ce-stat-value">{pendingRequests}</div>
              <span className="ce-stat-chip amber">Action needed</span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill amber"
                style={{ width: totalRequests ? `${(pendingRequests / totalRequests) * 100}%` : '0%' }}
              />
            </div>
          </div>

          <div className="ce-stat-card glow-emerald">
            <div className="ce-stat-top">
              <span>Approved</span>
              <span className="ce-stat-icon ce-icon-emerald">
                <CheckCircleIcon size={16} />
              </span>
            </div>
            <div className="ce-stat-val-row">
              <div className="ce-stat-value">{approvedRequests}</div>
              <span className="ce-stat-chip emerald">
                {totalRequests ? `${Math.round((approvedRequests / totalRequests) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill emerald"
                style={{ width: totalRequests ? `${(approvedRequests / totalRequests) * 100}%` : '0%' }}
              />
            </div>
          </div>

          <div className="ce-stat-card glow-violet">
            <div className="ce-stat-top">
              <span>Changes Requested</span>
              <span className="ce-stat-icon ce-icon-violet">
                <RefreshIcon size={16} />
              </span>
            </div>
            <div className="ce-stat-val-row">
              <div className="ce-stat-value">{changesRequested}</div>
              <span className="ce-stat-chip">Revisions</span>
            </div>
            <div className="kpi-micro-bar">
              <div
                className="kpi-micro-fill violet"
                style={{ width: totalRequests ? `${(changesRequested / totalRequests) * 100}%` : '0%' }}
              />
            </div>
          </div>
        </div>

        {/* PIPELINE HEALTH DISTRIBUTION BAR */}
        {totalRequests > 0 && (() => {
          const rejectedCount = boms.filter(
            (b) => b.status === 'Rejected' || b.status === 'Plan Failed'
          ).length
          return (
            <div className="telemetry-bar-card">
              <div className="telemetry-bar-top">
                <span className="telemetry-bar-label">Approval Pipeline Health</span>
                <div className="telemetry-legend">
                  <span className="telemetry-legend-item">
                    <span className="telemetry-dot emerald" /> Approved <strong>{approvedRequests}</strong>
                  </span>
                  <span className="telemetry-legend-item">
                    <span className="telemetry-dot amber" /> Pending <strong>{pendingRequests}</strong>
                  </span>
                  <span className="telemetry-legend-item">
                    <span className="telemetry-dot violet" /> Changes <strong>{changesRequested}</strong>
                  </span>
                  {rejectedCount > 0 && (
                    <span className="telemetry-legend-item">
                      <span className="telemetry-dot rose" /> Rejected <strong>{rejectedCount}</strong>
                    </span>
                  )}
                </div>
              </div>
              <div className="telemetry-track">
                {approvedRequests > 0 && <div className="telemetry-seg emerald" style={{ width: `${(approvedRequests / totalRequests) * 100}%` }} />}
                {pendingRequests > 0 && <div className="telemetry-seg amber" style={{ width: `${(pendingRequests / totalRequests) * 100}%` }} />}
                {changesRequested > 0 && <div className="telemetry-seg violet" style={{ width: `${(changesRequested / totalRequests) * 100}%` }} />}
                {rejectedCount > 0 && <div className="telemetry-seg rose" style={{ width: `${(rejectedCount / totalRequests) * 100}%` }} />}
              </div>
            </div>
          )
        })()}

        {/* STATUS MESSAGE */}
        {message && (
          <div className="ce-message" role="status">
            {message}
          </div>
        )}

        {/* SELECTED BOM REVIEW WORKSPACE */}
        {selectedBom && (
          <section className="ce-panel ce-review-panel">
            <div className="ce-panel-heading">
              <div>
                <span className="ce-section-label">INFRASTRUCTURE AUDIT</span>
                <div className="ce-review-title-row">
                  <h2>
                    {selectedBom.status === 'Pending Review'
                      ? 'Review BOM Request'
                      : 'BOM Request Details'}
                  </h2>
                  <code className="ce-ticket-badge">
                    {selectedBom.ticketId || 'N/A'}
                  </code>
                  <span
                    className={`ce-status ${getBomStatusClass(selectedBom.status)}`}
                  >
                    {selectedBom.status}
                  </span>
                </div>
              </div>

              <button
                className="ce-close-btn"
                onClick={handleCloseBom}
                disabled={processing}
                aria-label="Close BOM details"
              >
                <XIcon size={15} />
              </button>
            </div>

            <div className="ce-review-split">
              {/* LEFT: DETAILS + RESOURCES + REVIEW ACTIONS */}
              <div className="ce-review-left">
                <div className="ce-detail-grid">
                  <div className="ce-detail-item">
                    <span>Requested By</span>
                    <strong>{selectedBom.createdBy?.name || 'Unknown User'}</strong>
                  </div>

                  <div className="ce-detail-item">
                    <span>Email</span>
                    <strong>{selectedBom.createdBy?.email || '—'}</strong>
                  </div>

                  <div className="ce-detail-item">
                    <span>Project</span>
                    <strong>{selectedBom.projectName}</strong>
                  </div>

                  <div className="ce-detail-item">
                    <span>Environment</span>
                    <strong>{selectedBom.environment}</strong>
                  </div>

                  <div className="ce-detail-item">
                    <span>AWS Region</span>
                    <strong className="ce-mono">{selectedBom.region}</strong>
                  </div>

                  <div className="ce-detail-item ce-detail-full">
                    <span>Business Justification</span>
                    <strong>{selectedBom.justification || '—'}</strong>
                  </div>
                </div>

                {/* RESOURCE TABLE */}
                <div className="ce-subsection-heading">
                  <h3>Resource Configuration</h3>
                  <span>{selectedBom.resources?.length || 0} resource(s)</span>
                </div>

                {selectedBom.resources?.length > 0 ? (
                  <div className="ce-table-wrapper">
                    <table className="ce-table">
                      <thead>
                        <tr>
                          <th>Service</th>
                          <th>Instance</th>
                          <th>vCPU</th>
                          <th>RAM</th>
                          <th>Storage</th>
                          <th>Qty</th>
                        </tr>
                      </thead>

                      <tbody>
                        {selectedBom.resources.map((resource, index) => (
                          <tr key={resource._id || index}>
                            <td className="ce-table-strong">{resource.service || '—'}</td>
                            <td>
                              {resource.instanceType ? (
                                <code className="ce-code-pill">{resource.instanceType}</code>
                              ) : '—'}
                            </td>
                            <td className="ce-num">
                              {resource.cpu == null ? '—' : `${resource.cpu}`}
                            </td>
                            <td className="ce-num">
                              {resource.ram == null ? '—' : `${resource.ram} GB`}
                            </td>
                            <td className="ce-num">
                              {resource.storage == null ? '—' : `${resource.storage} GB`}
                            </td>
                            <td className="ce-num">{resource.quantity ?? 1}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="ce-muted-copy">No resource information available.</p>
                )}

                {/* ENGINEER DECISION */}
                {selectedBom.status === 'Pending Review' ? (
                  <div className="ce-review-actions-section">
                    <div className="ce-form-field">
                      <label htmlFor="ce-remarks">Engineer Remarks</label>
                      <textarea
                        id="ce-remarks"
                        rows="3"
                        placeholder="Add review notes (required for rejection or change requests)..."
                        value={engineerRemarks}
                        disabled={processing}
                        onChange={(e) => setEngineerRemarks(e.target.value)}
                      />
                    </div>

                    <div className="ce-action-buttons">
                      <button
                        className="ce-approve-btn"
                        disabled={processing}
                        onClick={() => handleReview('Approved')}
                      >
                        {!processing && <CheckIcon size={14} />}
                        <span>{processing ? 'Running Terraform...' : 'Approve & Run Terraform'}</span>
                      </button>

                      <button
                        className="ce-changes-btn"
                        disabled={processing}
                        onClick={() => handleReview('Changes Requested')}
                      >
                        <RefreshIcon size={14} />
                        <span>Request Changes</span>
                      </button>

                      <button
                        className="ce-reject-btn"
                        disabled={processing}
                        onClick={() => handleReview('Rejected')}
                      >
                        <XIcon size={14} />
                        <span>Reject</span>
                      </button>

                      <button
                        className="ce-secondary-btn"
                        disabled={processing}
                        onClick={handleCloseBom}
                      >
                        Cancel
                      </button>
                    </div>

                    {processing && (
                      <div className="ce-processing-note">
                        Processing Terraform workflow. Please wait until the
                        operation finishes.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ce-reviewed-section">
                    <p>
                      <strong>Engineer Remarks:</strong>{' '}
                      {selectedBom.engineerRemarks || 'No remarks recorded.'}
                    </p>
                    <button
                      className="ce-secondary-btn"
                      onClick={handleCloseBom}
                    >
                      Close Inspector
                    </button>
                  </div>
                )}
              </div>

              {/* RIGHT: TERRAFORM PIPELINE TERMINAL */}
              {(selectedBom.status === 'Approved' ||
                selectedBom.terraformExecution?.executedAt) && (
                <div className="ce-review-right">
                  {renderTerraformResults(selectedBom)}
                </div>
              )}
            </div>
          </section>
        )}

        {/* BOM REQUESTS DATA GRID */}
        <section className="ce-panel">
          <div className="ce-panel-heading ce-history-heading">
            <div>
              <h2>BOM Requests</h2>
              <p>
                Showing {filteredBoms.length} of {boms.length} submitted
                infrastructure requests
              </p>
            </div>

            <div className="ce-table-filters">
              <input
                type="search"
                className="ce-search"
                placeholder="Search ticket, project, user..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <select
                className="ce-filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                <option value="Pending Review">Pending Review</option>
                <option value="Approved">Approved</option>
                <option value="Changes Requested">Changes Requested</option>
                <option value="Rejected">Rejected</option>
                <option value="Plan Failed">Plan Failed</option>
              </select>
            </div>
          </div>

          {filteredBoms.length > 0 ? (
            <div className="ce-table-wrapper">
              <table className="ce-table ce-requests-table">
                <thead>
                  <tr>
                    <th>Ticket ID</th>
                    <th>Requested By</th>
                    <th>Project</th>
                    <th>Environment</th>
                    <th>Region</th>
                    <th>Status</th>
                    <th>Terraform</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredBoms.map((bom) => (
                    <tr
                      key={bom._id}
                      className={selectedBom?._id === bom._id ? 'is-selected-row' : ''}
                    >
                      <td className="ce-ticket">
                        <code>{bom.ticketId || '—'}</code>
                      </td>

                      <td>{bom.createdBy?.name || 'Unknown User'}</td>

                      <td className="ce-table-strong">{bom.projectName}</td>

                      <td>
                        <span className="ce-env-pill">{bom.environment}</span>
                      </td>

                      <td className="ce-mono">{bom.region}</td>

                      <td>
                        <span
                          className={`ce-status ${getBomStatusClass(bom.status)}`}
                        >
                          {bom.status}
                        </span>
                      </td>

                      <td>
                        {bom.terraformExecution?.executedAt ? (
                          <span
                            className={`ce-status ${getTerraformStatusClass(
                              getTerraformStatus(bom, 'validate')
                            )}`}
                          >
                            {getTerraformStatus(bom, 'validate')}
                          </span>
                        ) : (
                          <span className="ce-not-started">Not Started</span>
                        )}
                      </td>

                      <td>
                        <div className="ce-table-actions">
                          <button
                            className="ce-view-btn"
                            disabled={processing}
                            onClick={() => handleViewBom(bom)}
                          >
                            {bom.status === 'Pending Review' ? 'Review' : 'Inspect'}
                          </button>

                          <button
                            className="ce-csv-btn"
                            onClick={() => handleDownloadCsv(bom)}
                            title="Download BOM CSV"
                          >
                            <DownloadIcon size={12} />
                            <span>CSV</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ce-empty-state">
              <div className="ce-empty-icon">
                <LayersIcon size={22} />
              </div>

              <h3>
                {boms.length === 0
                  ? 'No BOM requests yet'
                  : 'No matching requests'}
              </h3>

              <p>
                {boms.length === 0
                  ? 'Submitted infrastructure requests will appear here.'
                  : 'Try adjusting your search or status filter.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  )
}

export default CloudEngineerDashboard
