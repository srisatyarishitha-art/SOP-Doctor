import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { 
  getSops, 
  deleteSop, 
  getAuditLogs, 
  approveUser, 
  getPendingUsers,
  logout as apiLogout,
  getEmployees,
  getEmployeeSummary,
  getEmployeeSops,
  getEmployeeInstructions,
  getEmployeeMedia,
  getEmployeeActivity
} from '../api.js'
import logo from '../assets/proven_tech.png'
import { formatStepDescription } from '../utils.jsx'

function Navbar({ onOpenEmployees, employeesCount }) {
  const navigate = useNavigate()
  const user = JSON.parse(localStorage.getItem('user') || '{}')
  const isAdmin = user.username === 'admin'
  async function logout() {
    try {
      await apiLogout()
    } catch (e) {
      console.error('Logout API call failed:', e)
    } finally {
      localStorage.removeItem('token'); localStorage.removeItem('user')
      navigate('/auth')
    }
  }
  return (
    <nav className="navbar">
      <div className="navbar-brand-container" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }} onClick={() => navigate('/')}>
        <img src={logo} alt="Proven Tech Logo" style={{ height: '36px', objectFit: 'contain' }} />
      </div>
      <div className="navbar-user">
        <span>👤 {user.username}</span>
        <button className="btn btn-outline btn-sm" onClick={logout}>Logout</button>
      </div>
    </nav>
  )
}

function SOPCard({ sop, onDelete, onClick }) {
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const pct = sop.total_steps ? Math.round((sop.steps_done / sop.total_steps) * 100) : 0

  async function handleDeleteConfirm(e) {
    e.stopPropagation()
    e.preventDefault()
    setDeleting(true)
    try { 
      await deleteSop(sop.id)
      onDelete(sop.id) 
    } catch (err) {
      console.error('Failed to delete SOP:', err)
      setDeleting(false)
      setShowConfirm(false)
    }
  }

  function toggleConfirm(e) {
    e.stopPropagation()
    e.preventDefault()
    setShowConfirm(prev => !prev)
  }

  return (
    <div className="card fade-up" onClick={onClick}
      style={{ cursor:'pointer', transition:'all 0.2s', position:'relative' }}
      onMouseEnter={e => e.currentTarget.style.borderColor='var(--accent)'}
      onMouseLeave={e => e.currentTarget.style.borderColor='rgba(255,255,255,0.12)'}
    >
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.8rem' }}>
        <span className={`badge ${sop.status==='complete' ? 'badge-green' : 'badge-orange'}`}>
          {sop.status==='complete' ? '✅ Complete' : '⏳ In Progress'}
        </span>
        {showConfirm ? (
          <div style={{ display:'flex', gap:'0.4rem', alignItems:'center' }}>
            <button className="btn btn-outline btn-sm" type="button" 
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); setShowConfirm(false); }}
              style={{ padding:'0.3rem 0.6rem', fontSize:'0.72rem', borderRadius:'6px' }}
            >
              Cancel
            </button>
            <button className="btn btn-danger btn-sm" type="button" 
              onClick={handleDeleteConfirm} disabled={deleting}
              style={{ padding:'0.3rem 0.6rem', fontSize:'0.72rem', borderRadius:'6px', background:'rgba(248,113,113,0.2)', color:'var(--danger)', border:'1px solid rgba(248,113,113,0.4)' }}
            >
              {deleting ? <span className="spinner" style={{width:10,height:10}} /> : 'Confirm'}
            </button>
          </div>
        ) : (
          <button className="btn btn-danger btn-icon btn-sm" type="button" onClick={toggleConfirm}
            title="Delete SOP">
            🗑️
          </button>
        )}
      </div>
      <h3 style={{ fontSize:'1.05rem', marginBottom:'0.5rem', color:'var(--text)' }}>{sop.title}</h3>
      <p style={{ fontSize:'0.82rem', marginBottom:'1rem' }}>
        {new Date(sop.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
      </p>
      <div style={{ marginBottom:'0.5rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.78rem', color:'var(--muted)', marginBottom:'0.3rem' }}>
          <span>🖼️ {sop.steps_done} / {sop.total_steps} images</span>
          <span>{pct}%</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width:`${pct}%` }} />
        </div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const [sops, setSops]       = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('sops')
  const [auditLogs, setAuditLogs] = useState([])
  const [loadingAudit, setLoadingAudit] = useState(false)
  const [pendingUsers, setPendingUsers] = useState([])
  const [loadingPending, setLoadingPending] = useState(false)
  const navigate = useNavigate()

  const user = JSON.parse(localStorage.getItem('user') || '{}')
  const isAdmin = user.username === 'admin'

  const loggedInEmployeesCount = new Set(
    auditLogs
      .filter(log => (log.action === 'USER_LOGIN' || log.action === 'LOGIN') && log.username && log.username !== 'admin')
      .map(log => log.username)
  ).size

  // Employee monitoring overlay state
  const [employees, setEmployees] = useState([])
  const [showEmployeesOverlay, setShowEmployeesOverlay] = useState(false)
  const [selectedEmpId, setSelectedEmpId] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [empSummary, setEmpSummary] = useState(null)
  const [empSops, setEmpSops] = useState([])
  const [empInstructions, setEmpInstructions] = useState([])
  const [empMedia, setEmpMedia] = useState([])
  const [empActivity, setEmpActivity] = useState([])
  const [detailsTab, setDetailsTab] = useState('activity') // 'activity' | 'sops' | 'instructions' | 'media'
  const [expandedSops, setExpandedSops] = useState({}) // { sopId: boolean }
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('All') // 'All' | 'Online' | 'Offline'
  const [lightboxUrl, setLightboxUrl] = useState(null)
  const [mediaFilter, setMediaFilter] = useState('all') // 'all' | 'image' | 'video'

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A'
    const d = new Date(dateStr)
    const day = String(d.getDate()).padStart(2, '0')
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    const month = months[d.getMonth()]
    const year = d.getFullYear()
    return `${day}-${month}-${year}`
  }

  const formatTime = (dateStr) => {
    if (!dateStr) return 'N/A'
    const d = new Date(dateStr)
    let hours = d.getHours()
    const minutes = String(d.getMinutes()).padStart(2, '0')
    const ampm = hours >= 12 ? 'PM' : 'AM'
    hours = hours % 12
    hours = hours ? hours : 12
    const hrStr = String(hours).padStart(2, '0')
    return `${hrStr}:${minutes} ${ampm}`
  }

  const formatDateTimeFull = (dateStr) => {
    if (!dateStr) return 'N/A'
    return `${formatDate(dateStr)} ${formatTime(dateStr)}`
  }

  const fetchEmployees = () => {
    if (isAdmin) {
      getEmployees()
        .then(r => setEmployees(r.data))
        .catch(err => console.error('Failed to fetch employees:', err))
    }
  }

  useEffect(() => {
    getSops().then(r => setSops(r.data)).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    fetchEmployees()
  }, [isAdmin])

  useEffect(() => {
    if (activeTab === 'audit' && isAdmin) {
      setLoadingAudit(true)
      getAuditLogs()
        .then(r => setAuditLogs(r.data))
        .catch(err => console.error('Failed to fetch audit logs:', err))
        .finally(() => setLoadingAudit(false))
    }
  }, [activeTab, isAdmin])

  useEffect(() => {
    if (activeTab === 'approvals' && isAdmin) {
      setLoadingPending(true)
      getPendingUsers()
        .then(r => setPendingUsers(r.data))
        .catch(err => console.error('Failed to fetch pending users:', err))
        .finally(() => setLoadingPending(false))
    }
  }, [activeTab, isAdmin])

  const [approving, setApproving] = useState({})
  async function handleApproveUser(userId, username) {
    setApproving(p => ({ ...p, [userId]: true }))
    try {
      await approveUser(userId)
      setAuditLogs(prev => prev.map(log => 
        log.user_id === userId ? { ...log, approved: true } : log
      ))
      setPendingUsers(prev => prev.filter(u => u.id !== userId))
      fetchEmployees() // Refresh employees count in navbar/modal
    } catch (err) {
      alert(`❌ Failed to approve user: ${err.response?.data?.detail || err.message}`)
    } finally {
      setApproving(p => ({ ...p, [userId]: false }))
    }
  }

  async function openDetails(userId) {
    setSelectedEmpId(userId)
    setDetailsLoading(true)
    setDetailsTab('activity')
    setExpandedSops({})
    setMediaFilter('all')
    setLightboxUrl(null)
    try {
      const [summaryRes, sopsRes, instructionsRes, mediaRes, activityRes] = await Promise.all([
        getEmployeeSummary(userId),
        getEmployeeSops(userId),
        getEmployeeInstructions(userId),
        getEmployeeMedia(userId),
        getEmployeeActivity(userId)
      ])
      setEmpSummary(summaryRes.data)
      setEmpSops(sopsRes.data)
      setEmpInstructions(instructionsRes.data)
      setEmpMedia(mediaRes.data)
      setEmpActivity(activityRes.data)
    } catch (err) {
      console.error('Failed to fetch employee details:', err)
      setSelectedEmpId(null)
    } finally {
      setDetailsLoading(false)
    }
  }

  function handleOpenEmployees() {
    setSearchTerm('')
    setStatusFilter('All')
    setSelectedEmpId(null)
    setMediaFilter('all')
    setLightboxUrl(null)
    setShowEmployeesOverlay(true)
    fetchEmployees()
  }

  function onSopDeleted(id) { setSops(s => s.filter(x => x.id !== id)) }

  function openSop(sop) {
    if (sop.status === 'complete') navigate(`/sop/${sop.id}`)
    else navigate(`/capture/${sop.id}`)
  }

  return (
    <>
      <Navbar onOpenEmployees={handleOpenEmployees} employeesCount={employees.length} />
      <div className="page container">
        {/* Admin Tabs */}
        {isAdmin && (
          <div style={{ display:'flex', gap:'0.5rem', marginBottom:'2rem', background:'rgba(0,0,0,0.04)', padding:'0.3rem', borderRadius:'12px', maxWidth:'480px' }}>
            {[
              { id: 'sops', label: '📋 My SOPs' },
              { id: 'audit', label: '🪵 Audit Logs' },
              { id: 'approvals', label: 'Pending Approvals' }
            ].map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                style={{
                  flex:1, padding:'0.6rem', border:'none', borderRadius:'9px', cursor:'pointer',
                  fontFamily:'inherit', fontWeight:600, fontSize:'0.85rem', transition:'all 0.2s',
                  background: activeTab===tab.id ? 'var(--accent)' : 'transparent',
                  color: activeTab===tab.id ? '#1e293b' : 'var(--muted)',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'audit' && isAdmin ? (
          loadingAudit ? (
            <div style={{ textAlign:'center', padding:'4rem' }}>
              <span className="spinner spinner-lg" />
              <p style={{ marginTop:'1rem' }}>Loading audit logs...</p>
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="card" style={{ textAlign:'center', padding:'4rem' }}>
              <div style={{ fontSize:'4rem', marginBottom:'1rem' }}>🪵</div>
              <h2 style={{ color:'var(--text)', marginBottom:'0.5rem' }}>No audit logs yet</h2>
              <p>System activities and user actions will be logged here.</p>
            </div>
          ) : (
            <div className="card fade-in" style={{ padding:'1.5rem', border:'1px solid var(--border)' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.5rem' }}>
                <h2 style={{ fontSize:'1.4rem' }}><span className="gradient-text">System Audit Logs</span></h2>
                <span 
                   onClick={handleOpenEmployees}
                   style={{ 
                     fontSize:'0.82rem', fontWeight:'bold', color:'var(--accent)', 
                     background:'rgba(244, 196, 0, 0.1)', border: '1px solid rgba(244, 196, 0, 0.25)', 
                     padding:'0.2rem 0.6rem', borderRadius:'6px', cursor:'pointer' 
                   }}
                 >
                   Employees={loggedInEmployeesCount}
                 </span>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'0.8rem', maxHeight:'650px', overflowY:'auto', paddingRight:'0.5rem' }}>
                {auditLogs.map(log => {
                  let badgeClass = 'badge-blue';
                  if (log.action.includes('REGISTER') || log.action.includes('LOGIN')) badgeClass = 'badge-purple';
                  else if (log.action.includes('COMPLETE')) badgeClass = 'badge-green';
                  else if (log.action.includes('DELETE')) badgeClass = 'badge-orange';
                  
                  return (
                    <div key={log.id} style={{
                      display:'flex',
                      flexDirection:'column',
                      gap:'0.4rem',
                      padding:'1rem',
                      background:'rgba(255,255,255,0.02)',
                      border:'1px solid var(--border)',
                      borderRadius:'12px',
                      transition:'all 0.2s',
                    }}
                    onMouseEnter={e => e.currentTarget.style.borderColor='rgba(255,255,255,0.15)'}
                    onMouseLeave={e => e.currentTarget.style.borderColor='var(--border)'}
                    >
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:'0.5rem' }}>
                        <div style={{ display:'flex', alignItems:'center', gap:'0.6rem', flexWrap:'wrap' }}>
                          <span className={`badge ${badgeClass}`}>{log.action}</span>
                          <span style={{ fontSize:'0.85rem', fontWeight:'600', color:'var(--text)' }}>
                            👤 {log.username || 'System'}
                          </span>
                          {log.action === 'USER_REGISTER' && log.user_id && (
                            log.approved ? (
                              <span className="badge badge-green" style={{ fontSize:'0.65rem', padding:'0.1rem 0.4rem', textTransform:'none' }}>Approved</span>
                            ) : (
                              <button className="btn btn-primary btn-sm"
                                disabled={approving[log.user_id]}
                                onClick={() => handleApproveUser(log.user_id, log.username)}
                                style={{ padding: '0.15rem 0.5rem', fontSize: '0.7rem', borderRadius: '6px', cursor:'pointer' }}
                              >
                                {approving[log.user_id] ? 'Approving...' : 'Approve'}
                              </button>
                            )
                          )}
                        </div>
                        <span style={{ fontSize:'0.75rem', color:'var(--muted)' }}>
                          {new Date(log.created_at).toLocaleString('en-IN', {
                            day:'numeric', month:'short', year:'numeric',
                            hour:'2-digit', minute:'2-digit', second:'2-digit'
                          })}
                        </span>
                      </div>
                      {log.details && (
                        <p style={{ fontSize:'0.85rem', color:'var(--muted)', margin:0, whiteSpace:'pre-wrap', lineHeight:1.4 }}>
                          {log.details}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ) : activeTab === 'approvals' && isAdmin ? (
          loadingPending ? (
            <div style={{ textAlign:'center', padding:'4rem' }}>
              <span className="spinner spinner-lg" />
              <p style={{ marginTop:'1rem' }}>Loading pending approvals...</p>
            </div>
          ) : pendingUsers.length === 0 ? (
            <div className="card fade-in" style={{ textAlign:'center', padding:'4rem' }}>
              <h2 style={{ color:'var(--text)', marginBottom:'0.5rem' }}>No pending approvals</h2>
              <p>All registered users have been processed.</p>
            </div>
          ) : (
            <div className="card fade-in" style={{ padding:'1.5rem', border:'1px solid var(--border)' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.5rem' }}>
                <h2 style={{ fontSize:'1.4rem' }}><span className="gradient-text">Pending User Approvals</span></h2>
                <span className="badge badge-orange">{pendingUsers.length} Pending</span>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'0.8rem', maxHeight:'650px', overflowY:'auto', paddingRight:'0.5rem' }}>
                {pendingUsers.map(u => (
                  <div key={u.id} style={{
                    display:'flex',
                    justifyContent:'space-between',
                    alignItems:'center',
                    padding:'1rem',
                    background:'rgba(255,255,255,0.02)',
                    border:'1px solid var(--border)',
                    borderRadius:'12px',
                    transition:'all 0.2s',
                    flexWrap:'wrap',
                    gap:'1rem'
                  }}
                  onMouseEnter={e => e.currentTarget.style.borderColor='rgba(255,255,255,0.15)'}
                  onMouseLeave={e => e.currentTarget.style.borderColor='var(--border)'}
                  >
                    <div style={{ display:'flex', alignItems:'center', gap:'1rem' }}>
                      <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: 'var(--accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.2rem',
                        fontWeight: 800,
                        color: '#1e293b'
                      }}>
                        {u.username?.[0]?.toUpperCase() || '?'}
                      </div>
                      <div>
                        <h4 style={{ margin:0, fontSize:'1rem', color:'var(--text)' }}>{u.username}</h4>
                        <p style={{ margin:'0.2rem 0 0 0', fontSize:'0.8rem', color:'var(--muted)' }}>{u.email}</p>
                      </div>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:'1.5rem', flexWrap:'wrap' }}>
                      <span style={{ fontSize:'0.78rem', color:'var(--muted)' }}>
                        Registered: {formatDate(u.created_at)}
                      </span>
                      <button className="btn btn-primary"
                        disabled={approving[u.id]}
                        onClick={() => handleApproveUser(u.id, u.username)}
                        style={{ padding: '0.5rem 1rem', borderRadius: '8px', cursor:'pointer' }}
                      >
                        {approving[u.id] ? 'Approving...' : 'Approve User'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        ) : (
          <>
            {/* Header */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'2rem' }}>
              <div>
                <h1 style={{ fontSize:'1.8rem', marginBottom:'0.3rem' }}>
                  <span className="gradient-text">My SOPs</span>
                </h1>
                <p>{sops.length} procedure{sops.length !== 1 ? 's' : ''} found</p>
              </div>
              <button className="btn btn-primary btn-lg" onClick={() => navigate('/upload')}>
                ➕ New SOP
              </button>
            </div>

            {/* Stats row */}
            {sops.length > 0 && (
              <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'1rem', marginBottom:'2rem' }}>
                {[
                  { label:'Total SOPs',    value: sops.length,                                         icon:'📋' },
                  { label:'Complete',      value: sops.filter(s=>s.status==='complete').length,         icon:'✅' },
                  { label:'In Progress',   value: sops.filter(s=>s.status!=='complete').length,         icon:'⏳' },
                ].map(stat => (
                  <div key={stat.label} className="card" style={{ padding:'1.2rem', textAlign:'center' }}>
                    <div style={{ fontSize:'2rem', marginBottom:'0.3rem' }}>{stat.icon}</div>
                    <div style={{ fontSize:'1.6rem', fontWeight:800, color:'var(--text)' }}>{stat.value}</div>
                    <div style={{ fontSize:'0.78rem', color:'var(--muted)' }}>{stat.label}</div>
                  </div>
                ))}
              </div>
            )}

            {/* SOP grid */}
            {loading ? (
              <div style={{ textAlign:'center', padding:'4rem' }}>
                <span className="spinner spinner-lg" />
                <p style={{ marginTop:'1rem' }}>Loading SOPs...</p>
              </div>
            ) : sops.length === 0 ? (
              <div className="card" style={{ textAlign:'center', padding:'4rem' }}>
                <div style={{ fontSize:'4rem', marginBottom:'1rem' }}>📋</div>
                <h2 style={{ color:'var(--text)', marginBottom:'0.5rem' }}>No SOPs yet</h2>
                <p style={{ marginBottom:'1.5rem' }}>Upload your first SOP document to get started.</p>
                <button className="btn btn-primary btn-lg" onClick={() => navigate('/upload')}>
                  ➕ Create First SOP
                </button>
              </div>
            ) : (
              <div className="grid-2">
                {sops.map(sop => (
                  <SOPCard key={sop.id} sop={sop} onDelete={onSopDeleted} onClick={() => openSop(sop)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 👥 EMPLOYEE MONITORING OVERLAY MODAL */}
      {showEmployeesOverlay && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 999, padding: '2rem'
        }}>
          <div className="card fade-up" style={{
            width: '100%', maxWidth: '1100px', height: '85vh',
            background: 'var(--card)', color: 'white', padding: '2.5rem',
            position: 'relative', border: '1px solid rgba(255,255,255,0.15)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.5)', display: 'flex',
            flexDirection: 'column', overflow: 'hidden'
          }}>
            {/* Close Button */}
            <button 
              onClick={() => setShowEmployeesOverlay(false)}
              style={{
                position: 'absolute', top: '1.5rem', right: '1.5rem',
                background: 'rgba(255,255,255,0.06)', border: 'none',
                color: 'white', fontSize: '1.2rem', cursor: 'pointer',
                width: '36px', height: '36px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
              title="Close Panel"
            >
              ✕
            </button>

            <h2 style={{ fontSize: '1.6rem', marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span className="gradient-text">👥 Employee Monitoring</span>
            </h2>

            {/* Split view content */}
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden', gap: '1.5rem' }}>
              
              {/* Left side: Employees list */}
              <div style={{ width: '320px', borderRight: '1px solid rgba(255,255,255,0.12)', paddingRight: '1.5rem', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexDirection: 'column' }}>
                  <input 
                    className="input" 
                    placeholder="🔍 Search name or email..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', fontSize: '0.85rem', padding: '0.6rem 0.8rem' }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
                    <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.6)' }}>Filter:</span>
                    <select 
                      className="input" 
                      value={statusFilter} 
                      onChange={(e) => setStatusFilter(e.target.value)}
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', fontSize: '0.78rem', padding: '0.3rem 0.6rem', borderRadius: '8px', flex: 1 }}
                    >
                      <option value="All" style={{ background: '#10266D' }}>All Status</option>
                      <option value="Online" style={{ background: '#10266D' }}>Online</option>
                      <option value="Offline" style={{ background: '#10266D' }}>Offline</option>
                    </select>
                  </div>
                </div>

                {/* Scrollable list */}
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '0.2rem' }}>
                  {employees
                    .filter(emp => {
                      const matchesSearch = 
                        emp.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        emp.email?.toLowerCase().includes(searchTerm.toLowerCase());
                      const matchesStatus = statusFilter === 'All' || emp.status === statusFilter;
                      return matchesSearch && matchesStatus;
                    })
                    .map(emp => {
                      const isSelected = selectedEmpId === emp.id;
                      return (
                        <div 
                          key={emp.id} 
                          onClick={() => openDetails(emp.id)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.8rem',
                            borderRadius: '10px', background: isSelected ? 'rgba(244, 196, 0, 0.15)' : 'rgba(255,255,255,0.02)',
                            border: `1px solid ${isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.08)'}`,
                            cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          <div style={{
                            width: '32px', height: '32px', borderRadius: '50%', background: 'var(--accent)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', flexShrink: 0
                          }}>
                            {emp.username?.[0]?.toUpperCase() || '?'}
                          </div>
                          <div style={{ overflow: 'hidden', flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.88rem', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{emp.username}</div>
                            <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{emp.email}</div>
                          </div>
                          <span className={`badge ${emp.status === 'Online' ? 'badge-green' : 'badge-orange'}`} style={{ fontSize: '0.62rem', padding: '0.15rem 0.35rem' }}>
                            {emp.status === 'Online' ? '●' : '○'}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Right side: Employee details & history */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {!selectedEmpId ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', gap: '1rem' }}>
                    <div style={{ fontSize: '4rem' }}>📊</div>
                    <div>Select an employee from the left panel to view statistics and logs.</div>
                  </div>
                ) : detailsLoading ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <span className="spinner spinner-lg" />
                    <p style={{ marginTop: '1rem', color: 'rgba(255,255,255,0.6)' }}>Loading employee details…</p>
                  </div>
                ) : (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', paddingRight: '0.5rem' }} className="fade-in">
                    {/* Basic details */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem' }}>
                      <div style={{
                        width: '48px', height: '48px', borderRadius: '50%', background: 'var(--accent)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '1.4rem', fontWeight: 800, color: '#1e293b'
                      }}>
                        {empSummary?.username?.[0]?.toUpperCase() || '?'}
                      </div>
                      <div>
                        <h3 style={{ fontSize: '1.3rem', color: 'white', margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          {empSummary?.username}
                          <span className={`badge ${empSummary?.status === 'Online' ? 'badge-green' : 'badge-orange'}`} style={{ fontSize: '0.65rem', padding: '0.15rem 0.4rem' }}>
                            {empSummary?.status === 'Online' ? 'Online' : 'Offline'}
                          </span>
                        </h3>
                        <p style={{ color: 'rgba(255,255,255,0.6)', margin: '0.2rem 0 0 0', fontSize: '0.8rem' }}>
                          {empSummary?.email} • Registered {formatDate(empSummary?.created_at)}
                        </p>
                      </div>
                    </div>

                    {/* Stats section */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                      {[
                        { label: 'PDFs Uploaded', value: empSummary?.total_sops, icon: '📄' },
                        { label: 'Extractions', value: empSummary?.total_instructions, icon: '⚙️' },
                        { label: 'Images Uploaded', value: empSummary?.total_images, icon: '🖼️' },
                        { label: 'Videos Uploaded', value: empSummary?.total_videos, icon: '📹' }
                      ].map(card => (
                        <div key={card.label} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.8rem', textAlign: 'center' }}>
                          <div style={{ fontSize: '1.4rem', marginBottom: '0.2rem' }}>{card.icon}</div>
                          <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{card.label}</div>
                          <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--accent)', marginTop: '0.2rem' }}>{card.value}</div>
                        </div>
                      ))}
                    </div>

                    <div style={{ fontSize: '0.82rem', marginBottom: '1rem', background: 'rgba(255,255,255,0.02)', padding: '0.8rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.8rem' }}>
                        <div><strong>Last Login:</strong> {empSummary?.last_login ? formatDateTimeFull(empSummary.last_login) : 'Never'}</div>
                        <div><strong>Last Logout:</strong> {empSummary?.last_logout ? formatDateTimeFull(empSummary.last_logout) : 'Never'}</div>
                      </div>
                    </div>

                    {/* Inner tab switcher */}
                    <div style={{ display: 'flex', gap: '0.2rem', marginBottom: '1.2rem', background: 'rgba(255,255,255,0.06)', padding: '0.2rem', borderRadius: '8px' }}>
                      {[
                        { id: 'activity', label: '🔑 Access Log' },
                        { id: 'sops', label: '📄 SOP Uploads' },
                        { id: 'instructions', label: '⚙️ Extractions' },
                        { id: 'media', label: '🖼️ Media' }
                      ].map(t => (
                        <button 
                          key={t.id} onClick={() => setDetailsTab(t.id)}
                          style={{
                            flex: 1, padding: '0.4rem', border: 'none', borderRadius: '6px', cursor: 'pointer',
                            fontFamily: 'inherit', fontWeight: 600, fontSize: '0.78rem', transition: 'all 0.2s',
                            background: detailsTab === t.id ? 'var(--accent)' : 'transparent',
                            color: detailsTab === t.id ? '#1e293b' : 'rgba(255,255,255,0.7)',
                          }}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {/* Tab contents */}
                    <div style={{ flex: 1, minHeight: '180px' }}>
                      {detailsTab === 'activity' && (
                        <div className="fade-in">
                          {empActivity.length === 0 ? (
                            <p style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>No login/logout history recorded.</p>
                          ) : (
                            <div style={{ overflowX: 'auto', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                                <thead>
                                  <tr style={{ background: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>EVENT</th>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>DATE</th>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>TIME</th>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>DETAILS</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {empActivity.map((act, i) => (
                                    <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                      <td style={{ padding: '0.6rem 0.8rem' }}>
                                        <span style={{
                                          padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600,
                                          background: act.event_type === 'USER_LOGIN' ? 'rgba(52,211,153,0.15)' : 'rgba(239,68,68,0.15)',
                                          color: act.event_type === 'USER_LOGIN' ? '#34d399' : '#f87171'
                                        }}>
                                          {act.event_type === 'USER_LOGIN' ? 'LOGIN' : 'LOGOUT'}
                                        </span>
                                      </td>
                                      <td style={{ padding: '0.6rem 0.8rem' }}>{formatDate(act.timestamp)}</td>
                                      <td style={{ padding: '0.6rem 0.8rem' }}>{formatTime(act.timestamp)}</td>
                                      <td style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.7)' }}>{act.details}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}

                      {detailsTab === 'sops' && (
                        <div className="fade-in">
                          {empSops.length === 0 ? (
                            <p style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>No SOPs uploaded by this employee.</p>
                          ) : (
                            <div style={{ overflowX: 'auto', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                                <thead>
                                  <tr style={{ background: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>SOP NAME</th>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>DATE</th>
                                    <th style={{ padding: '0.6rem 0.8rem', color: 'rgba(255,255,255,0.6)' }}>TIME</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {empSops.map((sop) => (
                                    <tr key={sop.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                      <td style={{ padding: '0.6rem 0.8rem', fontWeight: 600, color: 'var(--accent)' }}>{sop.title}</td>
                                      <td style={{ padding: '0.6rem 0.8rem' }}>{formatDate(sop.created_at)}</td>
                                      <td style={{ padding: '0.6rem 0.8rem' }}>{formatTime(sop.created_at)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}

                      {detailsTab === 'instructions' && (
                        <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                          {empInstructions.length === 0 ? (
                            <p style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>No instructions extracted.</p>
                          ) : (
                            empInstructions.map(sop => (
                              <div key={sop.id} style={{
                                border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px',
                                background: 'rgba(255,255,255,0.01)', overflow: 'hidden'
                              }}>
                                {/* Accordion Header */}
                                <div 
                                  onClick={() => setExpandedSops(prev => ({ ...prev, [sop.id]: !prev[sop.id] }))}
                                  style={{
                                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                    padding: '0.8rem 1rem', background: 'rgba(255,255,255,0.03)',
                                    cursor: 'pointer', borderBottom: expandedSops[sop.id] ? '1px solid rgba(255,255,255,0.08)' : 'none'
                                  }}
                                >
                                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'white' }}>
                                    📄 {sop.title}
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                    <span style={{ fontSize: '0.7rem', padding: '0.15rem 0.4rem', background: 'rgba(244,196,0,0.1)', color: 'var(--accent)', borderRadius: '6px', fontWeight: 600 }}>
                                      {sop.total_steps} instructions
                                    </span>
                                    <span style={{ fontSize: '0.8rem' }}>{expandedSops[sop.id] ? '▲' : '▼'}</span>
                                  </div>
                                </div>

                                {/* Accordion Body */}
                                {expandedSops[sop.id] && (
                                  <div style={{ padding: '1rem', background: 'rgba(0,0,0,0.1)', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                                    {sop.steps && sop.steps.length > 0 ? (
                                      sop.steps.map((step, idx) => (
                                        <div key={idx} style={{
                                          display: 'flex', flexDirection: 'column', gap: '0.4rem',
                                          paddingBottom: '0.8rem', borderBottom: idx < sop.steps.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none'
                                        }}>
                                          <div style={{ display: 'flex', gap: '0.6rem', fontSize: '0.8rem', lineHeight: '1.4' }}>
                                            <strong style={{ color: 'var(--accent)', fontFamily: 'monospace', flexShrink: 0 }}>
                                              {step.step_number}
                                            </strong>
                                            <div>
                                              <div style={{ fontWeight: 600, color: 'white' }}>{step.step_title}</div>
                                              {step.step_description && (
                                                <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.75rem', marginTop: '0.15rem', whiteSpace: 'pre-line' }}>{formatStepDescription(step.step_description)}</div>
                                              )}
                                            </div>
                                          </div>

                                          {/* Previews for this step */}
                                          {step.media && step.media.length > 0 && (
                                            <div style={{ paddingLeft: '1.5rem', marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                              {/* Images Section */}
                                              {step.media.some(m => m.media_type?.startsWith('image/')) && (
                                                <div>
                                                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', marginBottom: '0.3rem', letterSpacing: '0.04em' }}>
                                                    📷 Uploaded Images
                                                  </div>
                                                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.8rem' }}>
                                                    {step.media.filter(m => m.media_type?.startsWith('image/')).map(m => (
                                                      <div key={m.id} style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                                        <img
                                                          src={`/media/${m.id}`}
                                                          alt={m.file_name}
                                                          onClick={() => setLightboxUrl(`/media/${m.id}`)}
                                                          style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: '6px', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.1)' }}
                                                        />
                                                        <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.file_name}>
                                                          {m.file_name}
                                                        </div>
                                                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>
                                                          <div>Uploaded by: <strong style={{ color: 'rgba(255,255,255,0.8)' }}>{empSummary?.username}</strong></div>
                                                          <div>Uploaded on: <strong style={{ color: 'rgba(255,255,255,0.8)' }}>{formatDate(m.uploaded_at)}</strong></div>
                                                        </div>
                                                        <a 
                                                          href={`/media/${m.id}?download=true`}
                                                          download={m.file_name}
                                                          style={{
                                                            marginTop: '0.4rem',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            gap: '0.3rem',
                                                            padding: '0.3rem',
                                                            borderRadius: '6px',
                                                            background: 'rgba(244, 196, 0, 0.1)',
                                                            border: '1px solid rgba(244, 196, 0, 0.3)',
                                                            color: 'var(--accent)',
                                                            fontSize: '0.7rem',
                                                            fontWeight: 600,
                                                            cursor: 'pointer',
                                                            textDecoration: 'none',
                                                            transition: 'all 0.2s'
                                                          }}
                                                        >
                                                          📥 Download
                                                        </a>
                                                      </div>
                                                    ))}
                                                  </div>
                                                </div>
                                              )}

                                              {/* Videos Section */}
                                              {step.media.some(m => m.media_type?.startsWith('video/')) && (
                                                <div>
                                                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', marginBottom: '0.3rem', letterSpacing: '0.04em' }}>
                                                    📹 Uploaded Videos
                                                  </div>
                                                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.8rem' }}>
                                                    {step.media.filter(m => m.media_type?.startsWith('video/')).map(m => (
                                                      <div key={m.id} style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                                        <video
                                                          controls
                                                          style={{ width: '100%', aspectRatio: '4/3', objectFit: 'contain', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.1)', background: '#000' }}
                                                        >
                                                          <source src={`/media/${m.id}`} type={m.media_type} />
                                                          Your browser does not support the video tag.
                                                        </video>
                                                        <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.file_name}>
                                                          {m.file_name}
                                                        </div>
                                                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>
                                                          <div>Uploaded by: <strong style={{ color: 'rgba(255,255,255,0.8)' }}>{empSummary?.username}</strong></div>
                                                          <div>Uploaded on: <strong style={{ color: 'rgba(255,255,255,0.8)' }}>{formatDate(m.uploaded_at)}</strong></div>
                                                        </div>
                                                        <a 
                                                          href={`/media/${m.id}?download=true`}
                                                          download={m.file_name}
                                                          style={{
                                                            marginTop: '0.4rem',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            gap: '0.3rem',
                                                            padding: '0.3rem',
                                                            borderRadius: '6px',
                                                            background: 'rgba(244, 196, 0, 0.1)',
                                                            border: '1px solid rgba(244, 196, 0, 0.3)',
                                                            color: 'var(--accent)',
                                                            fontSize: '0.7rem',
                                                            fontWeight: 600,
                                                            cursor: 'pointer',
                                                            textDecoration: 'none',
                                                            transition: 'all 0.2s'
                                                          }}
                                                        >
                                                          📥 Download
                                                        </a>
                                                      </div>
                                                    ))}
                                                  </div>
                                                </div>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      ))
                                    ) : (
                                      <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.75rem', margin: 0 }}>No steps found.</p>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {detailsTab === 'media' && (
                        <div className="fade-in">
                          {empMedia.length === 0 ? (
                            <p style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>No media uploaded by this employee.</p>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                              {/* Media Filter Tabs */}
                              <div style={{ display: 'flex', gap: '0.4rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.6rem' }}>
                                {[
                                  { id: 'all', label: '🎞️ All Media' },
                                  { id: 'image', label: '📷 Images' },
                                  { id: 'video', label: '📹 Videos' }
                                ].map(f => (
                                  <button
                                    key={f.id}
                                    onClick={() => setMediaFilter(f.id)}
                                    style={{
                                      padding: '0.3rem 0.8rem', borderRadius: '6px', border: '1px solid',
                                      fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                                      background: mediaFilter === f.id ? 'var(--accent)' : 'rgba(255,255,255,0.05)',
                                      borderColor: mediaFilter === f.id ? 'transparent' : 'rgba(255,255,255,0.1)',
                                      color: mediaFilter === f.id ? '#1e293b' : 'rgba(255,255,255,0.8)',
                                    }}
                                  >
                                    {f.label}
                                  </button>
                                ))}
                              </div>

                              {/* Gallery Grid */}
                              {empMedia.filter(m => {
                                if (mediaFilter === 'image') return m.media_type?.startsWith('image/')
                                if (mediaFilter === 'video') return m.media_type?.startsWith('video/')
                                return true
                              }).length === 0 ? (
                                <p style={{ color: 'rgba(255,255,255,0.5)', textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>
                                  No {mediaFilter === 'image' ? 'images' : 'videos'} found.
                                </p>
                              ) : (
                                <div style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                                  gap: '1.2rem',
                                  maxHeight: '480px',
                                  overflowY: 'auto',
                                  paddingRight: '0.4rem'
                                }}>
                                  {empMedia
                                    .filter(m => {
                                      if (mediaFilter === 'image') return m.media_type?.startsWith('image/')
                                      if (mediaFilter === 'video') return m.media_type?.startsWith('video/')
                                      return true
                                    })
                                    .map((m) => {
                                      const isVideo = m.media_type?.startsWith('video/');
                                      const mediaSrc = `/media/${m.id}`;
                                      return (
                                        <div
                                          key={m.id}
                                          style={{
                                            background: 'rgba(255, 255, 255, 0.03)',
                                            border: '1px solid rgba(255, 255, 255, 0.08)',
                                            borderRadius: '12px',
                                            overflow: 'hidden',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            transition: 'all 0.2s',
                                          }}
                                          onMouseEnter={e => {
                                            e.currentTarget.style.borderColor = 'var(--accent)';
                                            e.currentTarget.style.transform = 'translateY(-2px)';
                                          }}
                                          onMouseLeave={e => {
                                            e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                                            e.currentTarget.style.transform = 'none';
                                          }}
                                        >
                                          {/* Media Container */}
                                          <div style={{ position: 'relative', width: '100%', aspectRatio: '4/3', overflow: 'hidden', background: '#000', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                            {isVideo ? (
                                              <video
                                                controls
                                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                              >
                                                <source src={mediaSrc} type={m.media_type} />
                                                Your browser does not support the video tag.
                                              </video>
                                            ) : (
                                              <img
                                                src={mediaSrc}
                                                alt={m.file_name}
                                                onClick={() => setLightboxUrl(mediaSrc)}
                                                style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                                              />
                                            )}
                                            {/* Badge */}
                                            <span style={{
                                              position: 'absolute', top: '0.4rem', right: '0.4rem',
                                              padding: '0.15rem 0.35rem', borderRadius: '4px', fontSize: '0.6rem', fontWeight: 700,
                                              background: isVideo ? 'rgba(59,130,246,0.85)' : 'rgba(16,185,129,0.85)',
                                              color: '#fff', textTransform: 'uppercase', letterSpacing: '0.04em'
                                            }}>
                                              {isVideo ? 'Video' : 'Image'}
                                            </span>
                                          </div>

                                          {/* Info */}
                                          <div style={{ padding: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', flexGrow: 1 }}>
                                            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--accent)', fontFamily: 'monospace' }}>
                                              Step {m.step_number}
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: '#fff', fontWeight: 600, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }} title={m.file_name}>
                                              {m.file_name}
                                            </div>
                                            <div style={{ fontSize: '0.68rem', color: 'rgba(255, 255, 255, 0.5)', marginTop: 'auto' }}>
                                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <span>Uploaded by:</span>
                                                <strong style={{ color: 'rgba(255, 255, 255, 0.8)' }}>{m.uploaded_by || empSummary?.username}</strong>
                                              </div>
                                              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.1rem' }}>
                                                <span>Uploaded on:</span>
                                                <strong style={{ color: 'rgba(255, 255, 255, 0.8)' }}>{formatDate(m.uploaded_at)}</strong>
                                              </div>
                                            </div>
                                            <a 
                                              href={`${mediaSrc}?download=true`}
                                              download={m.file_name}
                                              style={{
                                                marginTop: '0.5rem',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '0.4rem',
                                                padding: '0.35rem',
                                                borderRadius: '6px',
                                                background: 'rgba(244, 196, 0, 0.1)',
                                                border: '1px solid rgba(244, 196, 0, 0.3)',
                                                color: 'var(--accent)',
                                                fontSize: '0.72rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                textDecoration: 'none',
                                                transition: 'all 0.2s'
                                              }}
                                            >
                                              📥 Download
                                            </a>
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxUrl && (
        <div 
          onClick={() => setLightboxUrl(null)}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(15, 23, 42, 0.9)', backdropFilter: 'blur(10px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000, cursor: 'zoom-out'
          }}
        >
          <img 
            src={lightboxUrl} 
            alt="Full size media" 
            style={{ maxWidth: '90%', maxHeight: '90%', borderRadius: '12px', border: '2px solid rgba(255,255,255,0.25)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)' }} 
          />
        </div>
      )}
    </>
  )
}
