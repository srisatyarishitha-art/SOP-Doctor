import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, register } from '../api.js'
import logo from '../assets/proven_tech.png'

export default function AuthPage() {
  const [tab, setTab]     = useState('login')
  const [form, setForm]   = useState({ username:'', email:'', password:'' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const navigate = useNavigate()

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      const fn   = tab === 'login' ? login : register
      const data = tab === 'login'
        ? { username: form.username, password: form.password }
        : { username: form.username, email: form.email, password: form.password }
      const res  = await fn(data)
      localStorage.setItem('token', res.data.token)
      localStorage.setItem('user',  JSON.stringify(res.data.user))
      navigate('/')
    } catch (err) {
      setError(err.response?.data?.detail || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="center fade-in">
      <div style={{ width: '100%', maxWidth: 440 }}>

        {/* Brand */}
        <div style={{ textAlign:'center', marginBottom:'2.5rem' }}>
          <img src={logo} alt="Proven Tech Logo" style={{ height: '80px', objectFit: 'contain', marginBottom: '0.4rem' }} />
          <p>AI-Powered Standard Operating Procedure Builder</p>
        </div>

        <div className="card fade-up">
          {/* Tabs */}
          <div style={{ display:'flex', gap:'0.5rem', marginBottom:'1.8rem', background:'rgba(255,255,255,0.08)', padding:'0.3rem', borderRadius:'12px' }}>
            {['login','register'].map(t => (
              <button key={t} onClick={() => { setTab(t); setError('') }}
                style={{
                  flex:1, padding:'0.6rem', border:'none', borderRadius:'9px', cursor:'pointer',
                  fontFamily:'inherit', fontWeight:600, fontSize:'0.88rem', transition:'all 0.2s',
                  background: tab===t ? 'var(--accent)' : 'transparent',
                  color: tab===t ? '#1e293b' : 'rgba(255,255,255,0.6)',
                }}
              >
                {t === 'login' ? '🔑 Login' : '✨ Register'}
              </button>
            ))}
          </div>

          <form onSubmit={submit}>
            {error && <div className="alert alert-error">{error}</div>}

            <div className="input-group">
              <label>USERNAME</label>
              <input className="input" placeholder="Enter username" value={form.username} onChange={set('username')} required />
            </div>

            {tab === 'register' && (
              <div className="input-group fade-up">
                <label>EMAIL</label>
                <input className="input" type="email" placeholder="Enter email" value={form.email} onChange={set('email')} required />
              </div>
            )}

            <div className="input-group">
              <label>PASSWORD</label>
              <div style={{ position: 'relative' }}>
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter password"
                  value={form.password}
                  onChange={set('password')}
                  required
                  style={{ paddingRight: '2.5rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                  }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.822 7.822L21 21m-2.228-2.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button className="btn btn-primary btn-lg" type="submit" disabled={loading}
              style={{ width:'100%', marginTop:'0.5rem' }}>

              {loading ? <span className="spinner" /> : tab === 'login' ? '🔑 Sign In' : '🚀 Create Account'}
            </button>
          </form>

          <div className="divider" style={{ marginTop:'1.5rem' }}>
            {tab === 'login' ? "Don't have an account?" : 'Already have an account?'}
          </div>
          <button className="btn btn-outline" style={{ width:'100%' }}
            onClick={() => { setTab(tab==='login'?'register':'login'); setError('') }}>
            {tab === 'login' ? 'Create Account' : 'Sign In'}
          </button>
        </div>
      </div>
    </div>
  )
}
