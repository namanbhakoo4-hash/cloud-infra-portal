import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import datacenterHero from '../assets/datacenter-hero.jpg'
import {
  AlertCircleIcon,
  CheckCircleIcon,
  CloudLogoIcon,
  EyeIcon,
  EyeOffIcon,
  LayersIcon,
  LockIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon
} from '../components/Icons'
import './Login.css'
import './Register.css'

function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const navigate = useNavigate()

  const handleRegister = async (e) => {
    e.preventDefault()
    setMessage('')
    setLoading(true)

    try {
      const response = await fetch(
        '/api/auth/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            name,
            email,
            password
          })
        }
      )

      const data = await response.json()

      if (response.ok) {
        navigate('/')
      } else {
        setMessage(data.message || 'Registration failed')
      }
    } catch (error) {
      console.error(error)
      setMessage('Unable to connect to server')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="corp-auth-page">
      {/* LEFT: PHOTOREALISTIC ENTERPRISE DATA CENTER HERO */}
      <section
        className="corp-auth-hero"
        style={{ backgroundImage: `url(${datacenterHero})` }}
      >
        <div className="corp-auth-scrim" aria-hidden="true" />

        <div className="corp-auth-hero-inner">
          <div className="corp-brand">
            <CloudLogoIcon size={30} className="corp-brand-svg" />
            <span>Cloud Infra Portal</span>
          </div>

          <div className="corp-hero-body">
            <div className="corp-hero-rule" aria-hidden="true" />

            <h1>
              Enterprise
              <br />
              Cloud Infrastructure
              <br />
              Management
            </h1>

            <p>
              Request, provision and govern cloud infrastructure across AWS,
              Azure and GCP from a single, secure portal.
            </p>
          </div>

          <div className="corp-pillars">
            <div className="corp-pillar">
              <LayersIcon size={20} className="corp-pillar-icon" />
              <span>Self-Service Provisioning</span>
            </div>

            <div className="corp-pillar">
              <ShieldCheckIcon size={20} className="corp-pillar-icon" />
              <span>Role-Based Access Control</span>
            </div>

            <div className="corp-pillar">
              <CheckCircleIcon size={20} className="corp-pillar-icon" />
              <span>Approval Workflows</span>
            </div>
          </div>
        </div>
      </section>

      {/* RIGHT: CRISP WHITE REGISTRATION PANEL */}
      <section className="corp-auth-panel">
        <svg
          className="corp-corner-waves"
          viewBox="0 0 320 220"
          fill="none"
          aria-hidden="true"
        >
          <path d="M40 0 C110 75 210 115 320 140" stroke="#CBD5E1" strokeWidth="1" opacity="0.45" />
          <path d="M85 0 C150 65 235 100 320 120" stroke="#CBD5E1" strokeWidth="1" opacity="0.4" />
          <path d="M130 0 C190 55 255 82 320 98" stroke="#CBD5E1" strokeWidth="1" opacity="0.35" />
          <path d="M175 0 C225 45 275 66 320 78" stroke="#CBD5E1" strokeWidth="1" opacity="0.3" />
          <path d="M220 0 C260 32 292 48 320 56" stroke="#CBD5E1" strokeWidth="1" opacity="0.25" />
        </svg>

        <div className="corp-form-wrapper">
          <div className="corp-mobile-brand">
            <CloudLogoIcon size={24} />
            <span>Cloud Infra Portal</span>
          </div>

          <div className="corp-form-header">
            <h2>Create Account</h2>
            <p>Get started with Cloud Infra Portal</p>
          </div>

          <form className="corp-form" onSubmit={handleRegister}>
            <div className="corp-field">
              <label htmlFor="register-name">Full Name</label>
              <div className="corp-input-wrap">
                <span className="corp-input-icon" aria-hidden="true">
                  <UserIcon size={16} />
                </span>
                <input
                  id="register-name"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            </div>

            <div className="corp-field">
              <label htmlFor="register-email">Email Address</label>
              <div className="corp-input-wrap">
                <span className="corp-input-icon" aria-hidden="true">
                  <MailIcon size={16} />
                </span>
                <input
                  id="register-email"
                  type="email"
                  placeholder="Enter your corporate email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="corp-field">
              <label htmlFor="register-password">Password</label>
              <div className="corp-input-wrap corp-password-wrap">
                <span className="corp-input-icon" aria-hidden="true">
                  <LockIcon size={16} />
                </span>
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Create your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="corp-eye-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                </button>
              </div>
            </div>

            {message && (
              <div className="corp-error" role="alert">
                <AlertCircleIcon size={15} />
                <span>{message}</span>
              </div>
            )}

            <button
              type="submit"
              className="corp-submit-btn"
              disabled={loading}
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="corp-switch-link">
            Already have an account?{' '}
            <button type="button" onClick={() => navigate('/')}>
              Sign In
            </button>
          </p>
        </div>
      </section>
    </div>
  )
}

export default Register
