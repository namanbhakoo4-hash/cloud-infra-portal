import { useNavigate } from 'react-router-dom'
import {
  ArrowRightIcon,
  AwsBrandIcon,
  AzureBrandIcon,
  CloudLogoIcon,
  LogOutIcon
} from '../components/Icons'
import './CloudProviderSelection.css'

function CloudProviderSelection() {
  const navigate = useNavigate()

  return (
    <main className="provider-page">
      <header className="provider-header">
        <div className="provider-brand">
          <span className="provider-brand-icon">
            <CloudLogoIcon size={18} />
          </span>
          <span className="provider-brand-name">Cloud Infra Portal</span>
        </div>

        <button
          className="provider-logout"
          onClick={() => {
            localStorage.removeItem('token')
            navigate('/', { replace: true })
          }}
        >
          <LogOutIcon size={14} />
          <span>Sign out</span>
        </button>
      </header>

      <section className="provider-content">
        <div className="provider-eyebrow">CLOUD INFRASTRUCTURE MANAGEMENT</div>

        <h1>Select a cloud provider</h1>

        <p className="provider-description">
          Choose the cloud platform for which you want to configure and submit
          infrastructure requirements.
        </p>

        <div className="provider-grid">
          <button
            className="provider-card"
            onClick={() => navigate('/user-dashboard')}
          >
            <div className="provider-card-top">
              <span className="provider-icon aws">
                <AwsBrandIcon size={24} />
              </span>
              <span className="provider-status-pill active">Available</span>
            </div>

            <span className="provider-card-title">Amazon Web Services</span>
            <span className="provider-card-description">
              Configure AWS VPCs, subnets, route tables, and EC2 workloads and
              submit BOMs for approval.
            </span>

            <div className="provider-tags" aria-hidden="true">
              <span>VPC</span>
              <span>EC2</span>
              <span>Route Tables</span>
              <span>BOM Export</span>
            </div>

            <span className="provider-card-action">
              <span>Open AWS Workspace</span>
              <ArrowRightIcon size={15} className="provider-arrow" />
            </span>
          </button>

          <button
            className="provider-card"
            onClick={() => navigate('/azure-dashboard')}
          >
            <div className="provider-card-top">
              <span className="provider-icon azure">
                <AzureBrandIcon size={24} />
              </span>
              <span className="provider-status-pill preview">Preview</span>
            </div>

            <span className="provider-card-title">Microsoft Azure</span>
            <span className="provider-card-description">
              Explore the upcoming Azure infrastructure workspace for Virtual
              Networks and compute provisioning.
            </span>

            <div className="provider-tags" aria-hidden="true">
              <span>Virtual Networks</span>
              <span>Virtual Machines</span>
              <span>BOM Workflow</span>
            </div>

            <span className="provider-card-action">
              <span>Open Azure Preview</span>
              <ArrowRightIcon size={15} className="provider-arrow" />
            </span>
          </button>
        </div>

        <p className="provider-footer">
          You can switch between cloud providers at any time from your workspace
          sidebar.
        </p>
      </section>
    </main>
  )
}

export default CloudProviderSelection
