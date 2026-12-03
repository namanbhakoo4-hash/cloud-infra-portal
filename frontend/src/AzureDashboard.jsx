import { useNavigate } from 'react-router-dom'
import AppShell from './components/AppShell'
import {
  ArrowLeftIcon,
  AzureBrandIcon,
  GlobeIcon,
  LayoutGridIcon,
  NetworkIcon,
  RouteIcon,
  ServerIcon
} from './components/Icons'

function AzureDashboard() {
  const navigate = useNavigate()

  const navSections = [
    {
      label: 'Cloud Workspaces',
      items: [
        {
          id: 'azure-overview',
          label: 'Azure Preview',
          icon: <LayoutGridIcon size={16} />,
          active: true,
          onClick: () => {}
        },
        {
          id: 'switch-aws',
          label: 'AWS Console',
          icon: <ServerIcon size={16} />,
          active: false,
          onClick: () => navigate('/user-dashboard')
        },
        {
          id: 'providers',
          label: 'All Providers',
          icon: <GlobeIcon size={16} />,
          active: false,
          onClick: () => navigate('/cloud-provider')
        }
      ]
    }
  ]

  return (
    <AppShell
      workspaceName="Azure Preview"
      workspaceTag="AZURE"
      pageTitle="Infrastructure Roadmap"
      navSections={navSections}
      onLogout={() => {
        localStorage.removeItem('token')
        navigate('/', { replace: true })
      }}
      headerActions={
        <button
          type="button"
          onClick={() => navigate('/cloud-provider')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 34,
            padding: '0 12px',
            borderRadius: 8,
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          <ArrowLeftIcon size={14} />
          <span>Providers</span>
        </button>
      }
    >
      <div
        style={{
          maxWidth: 840,
          margin: '24px auto',
          padding: '40px 34px',
          borderRadius: 16,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--specular-top), var(--shadow-md)',
          textAlign: 'center'
        }}
      >
        <div
          style={{
            width: 58,
            height: 58,
            margin: '0 auto 18px',
            borderRadius: 14,
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            color: '#38bdf8',
            display: 'grid',
            placeItems: 'center'
          }}
        >
          <AzureBrandIcon size={30} />
        </div>

        <h1 style={{ margin: '0 0 10px', fontSize: 28, letterSpacing: '-0.03em' }}>
          Azure Infrastructure Dashboard
        </h1>

        <p style={{ margin: '0 auto 30px', maxWidth: 520, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.65 }}>
          This workspace is ready for the Azure BOM workflow. Azure submission
          and Terraform generation are not implemented yet.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 14,
            textAlign: 'left',
            marginBottom: 28
          }}
        >
          {[
            [<NetworkIcon key="vnet" size={17} />, 'Virtual Networks', 'VNet CIDR planning & subnet tiers'],
            [<ServerIcon key="vm" size={17} />, 'Virtual Machines', 'Compute SKU sizing & managed disks'],
            [<RouteIcon key="tf" size={17} />, 'azurerm Terraform', 'Automated plan & validation pipeline']
          ].map(([icon, title, desc]) => (
            <div
              key={title}
              style={{
                padding: 16,
                borderRadius: 12,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-hairline)'
              }}
            >
              <div style={{ color: '#38bdf8', marginBottom: 9 }}>{icon}</div>
              <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--text-primary)' }}>{title}</strong>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{desc}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => navigate('/cloud-provider')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            height: 40,
            padding: '0 18px',
            borderRadius: 9,
            border: 'none',
            background: 'var(--cta-bg)',
            color: 'var(--cta-text)',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: 'var(--cta-shadow)'
          }}
        >
          <ArrowLeftIcon size={14} />
          <span>Back to Cloud Selection</span>
        </button>
      </div>
    </AppShell>
  )
}

export default AzureDashboard
