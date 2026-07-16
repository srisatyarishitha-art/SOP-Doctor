import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getSop } from '../api.js'
import logo from '../assets/proven_tech.png'
import { formatStepDescription } from '../utils.jsx'

export default function SOPDetail() {
  const { sopId } = useParams()
  const navigate  = useNavigate()
  const [sop,     setSop]     = useState(null)
  const [steps,   setSteps]   = useState([])
  const [loading, setLoading] = useState(true)
  const [lightboxUrl, setLightboxUrl] = useState(null)

  useEffect(() => {
    getSop(sopId).then(r => {
      setSop(r.data); setSteps(r.data.steps || [])
    }).finally(() => setLoading(false))
  }, [sopId])

  if (loading) return (
    <div className="center">
      <span className="spinner spinner-lg" />
    </div>
  )

  const actionSteps = steps.filter(s => !(/^\d+\.\d+$/).test(s.step_number))
  const done = actionSteps.filter(s => s.image_path || (s.media && s.media.length > 0)).length
  const totalActionSteps = actionSteps.length
  const pct = totalActionSteps ? Math.round((done / totalActionSteps) * 100) : 0

  return (
    <div style={{ minHeight:'100vh' }}>
      <nav className="navbar">
        <div className="navbar-brand-container" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }} onClick={() => navigate('/')}>
          <img src={logo} alt="Proven Tech Logo" style={{ height: '36px', objectFit: 'contain' }} />
        </div>
        <div className="navbar-user">
          <button className="btn btn-outline btn-sm" onClick={() => navigate('/')}>← Dashboard</button>
        </div>
      </nav>

      <div className="page container">
        {/* SOP Header */}
        <div className="card fade-up" style={{ marginBottom:'2rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:'1rem' }}>
            <div>
              <span className={`badge ${sop?.status==='complete' ? 'badge-green' : 'badge-orange'}`} style={{ marginBottom:'0.8rem' }}>
                {sop?.status === 'complete' ? '✅ Complete' : '⏳ In Progress'}
              </span>
              <h1 className="gradient-text" style={{ fontSize:'1.8rem', marginBottom:'0.3rem' }}>{sop?.title}</h1>
              <p style={{ fontSize:'0.85rem' }}>
                Created {sop?.created_at ? new Date(sop.created_at).toLocaleDateString('en-IN', {day:'numeric',month:'long',year:'numeric'}) : ''}
              </p>
            </div>
            <div style={{ display:'flex', gap:'0.8rem', flexWrap:'wrap' }}>
              <div style={{ textAlign:'center', padding:'0.8rem 1.5rem', background:'rgba(255,255,255,0.04)', borderRadius:12 }}>
                <div style={{ fontSize:'1.4rem', fontWeight:800 }}>{totalActionSteps}</div>
                <div style={{ fontSize:'0.72rem', color:'var(--muted)' }}>Total Steps</div>
              </div>
              <div style={{ textAlign:'center', padding:'0.8rem 1.5rem', background:'rgba(52,211,153,0.08)', borderRadius:12 }}>
                <div style={{ fontSize:'1.4rem', fontWeight:800, color:'var(--success)' }}>{done}</div>
                <div style={{ fontSize:'0.72rem', color:'var(--muted)' }}>Images Captured</div>
              </div>
            </div>
          </div>

          {/* Progress */}
          <div style={{ marginTop:'1.2rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.78rem', color:'var(--muted)', marginBottom:'0.4rem' }}>
              <span>Completion</span><span>{pct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width:`${pct}%` }} />
            </div>
          </div>

          {sop?.status !== 'complete' && (
            <button className="btn btn-primary" style={{ marginTop:'1rem' }}
              onClick={() => navigate(`/capture/${sopId}`)}>
              📷 Continue Capturing Images
            </button>
          )}
        </div>

        {/* Steps */}
        <h2 style={{ marginBottom:'1.2rem', fontSize:'1.2rem' }}>
          🔩 Procedure Steps <span style={{ color:'var(--muted)', fontWeight:400, fontSize:'0.9rem' }}>({totalActionSteps} total)</span>
        </h2>

        <div style={{ display:'flex', flexDirection:'column', gap:'1.2rem' }}>
          {steps.map((step, i) => {
            const isHeader = (/^\d+\.\d+$/).test(step.step_number)
            if (isHeader) {
              return (
                <div key={step.id} style={{
                  marginTop: '1.5rem',
                  marginBottom: '0.2rem',
                  borderBottom: '1px solid rgba(167, 139, 250, 0.25)',
                  paddingBottom: '0.5rem',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '0.8rem'
                }}>
                  <span style={{
                    fontSize: '1.3rem',
                    fontWeight: 800,
                    color: 'var(--accent)',
                    fontFamily: 'monospace'
                  }}>{step.step_number}</span>
                  <h3 style={{
                    fontSize: '1.15rem',
                    color: 'var(--text)',
                    margin: 0,
                    fontWeight: 700
                  }}>{step.step_title}</h3>
                </div>
              )
            }
            const circleNumber = (/^\d+\.\d+\.\d+$/).test(step.step_number)
              ? step.step_number.substring(0, step.step_number.lastIndexOf('.'))
              : step.step_number

              const isCaptured = step.image_path || (step.media && step.media.length > 0)
              return (
                <div key={step.id} className="card fade-up"
                  style={{ borderColor: isCaptured ? 'rgba(52,211,153,0.25)' : 'rgba(251,191,36,0.2)' }}>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:'1.5rem', alignItems:'start' }}>
                    {/* Left: step info */}
                    <div>
                      <div style={{ display:'flex', alignItems:'center', gap:'1rem', marginBottom:'1rem' }}>
                        <div style={{
                          minWidth:44, height:44, padding: isCaptured ? '0' : '0 0.5rem', borderRadius:22, flexShrink:0,
                          background: isCaptured
                            ? 'linear-gradient(135deg,#34d399,#059669)'
                            : 'var(--accent)',
                          display:'flex', alignItems:'center', justifyContent:'center',
                          fontWeight:800, color: isCaptured ? 'white' : '#1e293b',
                          fontSize: !isCaptured && circleNumber.length > 3 ? '0.75rem' : '0.95rem',
                        }}>{isCaptured ? '✓' : circleNumber}</div>
                        <div>
                          <div style={{ fontSize:'0.7rem', color:'var(--accent)', fontWeight:700, letterSpacing:'0.08em', textTransform:'uppercase' }}>
                            Step {step.step_number}
                          </div>
                          <h3 style={{ fontSize:'1rem', color:'var(--text)' }}>{step.step_title}</h3>
                        </div>
                        {step.involves_machinery && step.machinery_name && (
                          <span className="badge badge-purple">🔩 {step.machinery_name}</span>
                        )}
                      </div>
                      <p style={{ fontSize:'0.88rem', lineHeight:1.7, paddingLeft:'3.5rem', whiteSpace: 'pre-line' }}>
                        {(step.step_description ?? '').startsWith(step.step_number) ? (
                          <>
                            <span style={{ color: 'var(--accent)', fontWeight: 700, marginRight: '0.4rem' }}>{step.step_number}</span>
                            {formatStepDescription((step.step_description ?? '').substring(step.step_number.length).trim())}
                          </>
                        ) : (
                          <>
                            <span style={{ color: 'var(--accent)', fontWeight: 700, marginRight: '0.4rem' }}>{step.step_number}</span>
                            {formatStepDescription(step.step_description)}
                          </>
                        )}
                      </p>
                      {!isCaptured && (
                        <div className="alert alert-info" style={{ marginTop:'1rem', marginLeft:'3.5rem' }}>
                          📷 No image captured yet
                        </div>
                      )}
                    </div>

                    {/* Right: media previews */}
                    {isCaptured && (
                      <div style={{ width: 220, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                        {step.media && step.media.length > 0 ? (
                          step.media.map(m => {
                            const isVideo = m.media_type?.startsWith('video/');
                            const mediaSrc = `http://localhost:8000/media/${m.id}`;
                            return (
                              <div key={m.id} style={{ width: '100%' }}>
                                {isVideo ? (
                                  <video 
                                    controls 
                                    style={{ width: '100%', borderRadius: 12, border: '1px solid rgba(96,165,250,0.25)', aspectRatio: '4/3', objectFit: 'cover' }}
                                  >
                                    <source src={mediaSrc} type={m.media_type} />
                                    Your browser does not support the video tag.
                                  </video>
                                ) : (
                                  <img
                                    src={mediaSrc}
                                    alt={m.file_name}
                                    onClick={() => setLightboxUrl(mediaSrc)}
                                    style={{ width: '100%', borderRadius: 12, objectFit: 'cover', aspectRatio: '4/3', border: '1px solid rgba(52,211,153,0.25)', cursor: 'pointer', transition: 'transform 0.2s' }}
                                    onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.02)'}
                                    onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                  />
                                )}
                                <p style={{ fontSize: '0.68rem', color: 'var(--muted)', textAlign: 'center', marginTop: '0.2rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.file_name}>
                                  {m.file_name}
                                </p>
                              </div>
                            );
                          })
                        ) : (
                          step.image_url && (
                            <div style={{ width: '100%' }}>
                              <img
                                src={step.image_url}
                                alt={`Step ${step.step_number}`}
                                onClick={() => setLightboxUrl(step.image_url)}
                                style={{ width: '100%', borderRadius: 12, objectFit: 'cover', aspectRatio: '4/3', border: '1px solid rgba(52,211,153,0.25)', cursor: 'pointer' }}
                                onError={e => { e.target.style.display='none' }}
                              />
                              <p style={{ fontSize:'0.72rem', color:'var(--success)', textAlign:'center', marginTop:'0.3rem' }}>
                                ✅ Captured
                              </p>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
          })}
        </div>
      </div>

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
    </div>
  )
}
