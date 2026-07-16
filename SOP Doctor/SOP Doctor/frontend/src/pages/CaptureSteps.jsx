import { useEffect, useRef, useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getSop, uploadStepImage, deleteStepMedia } from '../api.js'
import { formatStepDescription } from '../utils.jsx'

export default function CaptureSteps() {
  const { sopId }  = useParams()
  const navigate   = useNavigate()

  const [sop,     setSop]     = useState(null)
  const [allSteps, setAllSteps] = useState([])
  const [steps,   setSteps]   = useState([])
  const [current, setCurrent] = useState(0)   // index into steps[]
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [previews,  setPreviews] = useState([])   // array of preview objects { id, url, blob, filename }
  const [captured, setCaptured] = useState({})    // { stepId: imageUrl }
  const [mode,    setMode]    = useState('file')  // 'file' | 'camera'
  const [error,   setError]   = useState('')

  const fileRef = useRef()

  // Camera
  const [camActive,   setCamActive]   = useState(false)
  const [camError,    setCamError]    = useState('')
  const videoRef  = useRef(null)
  const streamRef = useRef(null)

  async function startCamera() {
    setCamError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode:'environment' }, audio: false })
      streamRef.current = stream
      setCamActive(true)
    } catch {
      setCamError('Camera not available or permission denied.')
    }
  }

  // Bind stream to video element once it is mounted in the DOM
  useEffect(() => {
    if (camActive && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current
    }
  }, [camActive])

  function stopCamera() {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCamActive(false)
  }

  function captureFrame() {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width  = videoRef.current.videoWidth  || 640
    canvas.height = videoRef.current.videoHeight || 480
    canvas.getContext('2d').drawImage(videoRef.current, 0, 0)
    canvas.toBlob(blob => {
      const url = URL.createObjectURL(blob)
      const filename = `camera_capture_${Date.now()}.jpg`
      const newPreview = {
        id: Math.random().toString(36).substring(2, 9),
        url,
        blob,
        filename
      }
      setPreviews(prev => [...prev, newPreview])
    }, 'image/jpeg', 0.92)
    stopCamera()
  }

  // Cleanup camera on unmount
  useEffect(() => () => stopCamera(), [])

  // Load SOP
  useEffect(() => {
    setLoading(true)
    getSop(sopId).then(r => {
      setSop(r.data)
      const stepsFromDb = r.data.steps || []
      setAllSteps(stepsFromDb)
      
      const actionSteps = stepsFromDb.filter(s => !(/^\d+\.\d+$/).test(s.step_number))
      setSteps(actionSteps)

      // Find first step without image or media
      const firstMissing = actionSteps.findIndex(s => !s.image_path && (!s.media || s.media.length === 0))
      setCurrent(firstMissing === -1 ? 0 : firstMissing)
      // Pre-fill captured from DB
      const done = {}
      actionSteps.forEach(s => {
        if (s.image_path || (s.media && s.media.length > 0)) {
          done[s.id] = s.image_url || (s.media?.[0]?.media_url)
        }
      })
      setCaptured(done)
    }).catch(() => setError('Failed to load SOP'))
      .finally(() => setLoading(false))
  }, [sopId])

  function onFileChange(e) {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    const newPreviews = files.map(f => ({
      id: Math.random().toString(36).substring(2, 9),
      url: URL.createObjectURL(f),
      blob: f,
      filename: f.name
    }))
    setPreviews(prev => [...prev, ...newPreviews])
    if (fileRef.current) fileRef.current.value = ''
  }

  function removePreview(id) {
    setPreviews(prev => {
      const target = prev.find(p => p.id === id)
      if (target) {
        URL.revokeObjectURL(target.url)
      }
      return prev.filter(p => p.id !== id)
    })
  }

  async function handleUpload() {
    if (previews.length === 0) return
    const step = steps[current]
    setUploading(true); setError('')
    try {
      for (const p of previews) {
        await uploadStepImage(step.id, p.blob, p.filename)
      }
      
      previews.forEach(p => URL.revokeObjectURL(p.url))
      setPreviews([])

      // Reload SOP data to get new media list
      const updatedSopRes = await getSop(sopId)
      setSop(updatedSopRes.data)
      const stepsFromDb = updatedSopRes.data.steps || []
      setAllSteps(stepsFromDb)
      
      const actionSteps = stepsFromDb.filter(s => !(/^\d+\.\d+$/).test(s.step_number))
      setSteps(actionSteps)

      const done = {}
      actionSteps.forEach(s => {
        if (s.image_path || (s.media && s.media.length > 0)) {
          done[s.id] = s.image_url || (s.media?.[0]?.media_url)
        }
      })
      setCaptured(done)

      const nextIdx = actionSteps.findIndex((s, i) => i > current && !s.image_path && (!s.media || s.media.length === 0))
      if (nextIdx !== -1) {
        setCurrent(nextIdx)
      } else {
        navigate(`/sop/${sopId}`)
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  async function handleDeleteUploadedMedia(mediaId) {
    if (!window.confirm('Are you sure you want to delete this media?')) return
    setError('')
    try {
      await deleteStepMedia(mediaId)
      
      // Reload SOP to refresh UI
      const updatedSopRes = await getSop(sopId)
      setSop(updatedSopRes.data)
      const stepsFromDb = updatedSopRes.data.steps || []
      setAllSteps(stepsFromDb)
      
      const actionSteps = stepsFromDb.filter(s => !(/^\d+\.\d+$/).test(s.step_number))
      setSteps(actionSteps)

      const done = {}
      actionSteps.forEach(s => {
        if (s.image_path || (s.media && s.media.length > 0)) {
          done[s.id] = s.image_url || (s.media?.[0]?.media_url)
        }
      })
      setCaptured(done)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete media')
    }
  }

  if (loading) return (
    <div className="center">
      <div style={{ textAlign:'center' }}>
        <span className="spinner spinner-lg" />
        <p style={{ marginTop:'1rem' }}>Loading SOP steps...</p>
      </div>
    </div>
  )

  if (!steps.length) return (
    <div className="center"><p>No steps found.</p></div>
  )

  const step       = steps[current]
  const totalDone  = Object.keys(captured).length
  const pct        = Math.round((totalDone / steps.length) * 100)
  const hasCaptured = !!captured[step?.id]

  const getParentHeader = () => {
    if (!step || !allSteps.length) return null
    const idx = allSteps.findIndex(s => s.id === step.id)
    if (idx === -1) return null
    for (let i = idx; i >= 0; i--) {
      if (/^\d+\.\d+$/.test(allSteps[i].step_number)) {
        return allSteps[i]
      }
    }
    return null
  }
  const parentHeader = getParentHeader()

  const circleNumber = (/^\d+\.\d+\.\d+$/).test(step?.step_number ?? '')
    ? step.step_number.substring(0, step.step_number.lastIndexOf('.'))
    : step?.step_number ?? ''

  return (
    <div style={{ minHeight:'100vh', display:'flex', flexDirection:'column' }}>
      {/* Top bar */}
      <nav className="navbar">
        <span className="navbar-brand gradient-text">🔬 {sop?.title}</span>
        <div className="navbar-user">
          <span style={{ color:'var(--success)', fontWeight:600 }}>
            ✅ {totalDone} / {steps.length} captured
          </span>
          <button className="btn btn-outline btn-sm" onClick={() => navigate('/')}>Dashboard</button>
        </div>
      </nav>

      {/* Progress bar */}
      <div style={{ padding:'0 0', background:'rgba(0,0,0,0.2)' }}>
        <div className="progress-fill" style={{ width:`${pct}%`, height:4 }} />
      </div>

      <div style={{ flex:1, display:'flex', flexDirection:'column', padding:'1.5rem', gap:'1.5rem', maxWidth:1100, margin:'0 auto', width:'100%' }}>
        {error && <div className="alert alert-error">{error}</div>}

        {/* Step selector pills */}
        <div style={{ display:'flex', gap:'0.4rem', flexWrap:'wrap' }}>
          {steps.map((s, i) => (
            <button key={s.id}
              onClick={() => { setCurrent(i); setPreviews([]); stopCamera() }}
              style={{
                padding:'0.3rem 0.8rem', borderRadius:999, border:'1px solid',
                fontSize:'0.75rem', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
                background: i===current ? 'var(--accent)' : captured[s.id] ? 'rgba(52,211,153,0.15)' : 'rgba(0,0,0,0.05)',
                borderColor: i===current ? 'transparent' : captured[s.id] ? 'rgba(52,211,153,0.4)' : 'rgba(0,0,0,0.1)',
                color: i===current ? '#1e293b' : captured[s.id] ? 'var(--success)' : 'var(--muted)',
              }}>
              {captured[s.id] ? '✅' : i===current ? '●' : '○'} {s.step_number}
            </button>
          ))}
        </div>

        {/* Main card */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1.5rem', flex:1 }}>

          {/* LEFT — Step info */}
          <div className="card fade-up" style={{ display:'flex', flexDirection:'column' }}>
            {parentHeader && (
              <div style={{
                fontSize: '0.82rem',
                color: 'var(--accent)',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                marginBottom: '1.2rem',
                paddingBottom: '0.6rem',
                borderBottom: '1px solid rgba(255,255,255,0.08)'
              }}>
                📁 Section {parentHeader.step_number}: {parentHeader.step_title}
              </div>
            )}
            <div style={{ display:'flex', alignItems:'center', gap:'1rem', marginBottom:'1.5rem' }}>
              <div style={{
                minWidth: 52, height: 52, padding: '0 0.8rem', borderRadius: 26, flexShrink: 0,
                background: 'var(--accent)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: circleNumber.length > 3 ? '0.95rem' : '1.3rem',
                fontWeight: 800, color: '#1e293b',
              }}>{circleNumber}</div>
              <div>
                <div style={{ fontSize:'0.72rem', color:'var(--accent)', fontWeight:700, letterSpacing:'0.08em', textTransform:'uppercase' }}>
                  Step {step.step_number} of {steps.length}
                </div>
                <h2 style={{ fontSize:'1.1rem', color:'var(--text)', lineHeight:1.3 }}>{step.step_title}</h2>
              </div>
            </div>

            {step.involves_machinery && step.machinery_name && (
              <div style={{ marginBottom:'1rem' }}>
                <span className="badge badge-purple">🔩 {step.machinery_name}</span>
              </div>
            )}

            <div style={{
              background:'rgba(255,255,255,0.04)', borderRadius:12, padding:'1.2rem',
              flex:1, fontSize:'0.9rem', color:'var(--muted)', lineHeight:1.8,
              whiteSpace: 'pre-line'
            }}>
              {step ? (
                (step.step_description ?? '').startsWith(step.step_number) ? (
                  <>
                    <span style={{ color: 'var(--accent)', fontWeight: 700, marginRight: '0.4rem' }}>{step.step_number}</span>
                    {formatStepDescription((step.step_description ?? '').substring(step.step_number.length).trim())}
                  </>
                ) : (
                  <>
                    <span style={{ color: 'var(--accent)', fontWeight: 700, marginRight: '0.4rem' }}>{step.step_number}</span>
                    {formatStepDescription(step.step_description)}
                  </>
                )
              ) : ''}
            </div>

            {step?.media && step.media.length > 0 && (
              <div style={{ marginTop: '1.2rem', paddingTop: '1.2rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                <h4 style={{ fontSize: '0.85rem', color: 'var(--success)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.6rem' }}>
                  Uploaded Media ({step.media.length})
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: '0.6rem' }}>
                  {step.media.map(m => {
                    const isVideo = m.media_type?.startsWith('video/');
                    const mediaSrc = `http://localhost:8000/media/${m.id}`;
                    return (
                      <div key={m.id} style={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(52,211,153,0.3)' }}>
                        {isVideo ? (
                          <video src={mediaSrc} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted />
                        ) : (
                          <img src={mediaSrc} alt={m.file_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        )}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDeleteUploadedMedia(m.id); }}
                          style={{
                            position: 'absolute', top: '4px', right: '4px',
                            background: 'rgba(239, 68, 68, 0.85)', color: 'white',
                            border: 'none', borderRadius: '55%', width: '18px', height: '18px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', fontSize: '9px', fontWeight: 'bold'
                          }}
                          title="Delete media"
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {hasCaptured && (!step.media || step.media.length === 0) && (
              <div className="alert alert-success" style={{ marginTop:'1rem' }}>
                ✅ Image already captured for this step
              </div>
            )}

            {/* Navigation */}
            <div style={{ display:'flex', gap:'0.8rem', marginTop:'1.5rem' }}>
              <button className="btn btn-outline" disabled={current === 0}
                onClick={() => { setCurrent(c => c-1); setPreviews([]); stopCamera() }}>
                ← Prev
              </button>
              <button className="btn btn-outline" style={{ flex:1 }}
                disabled={current === steps.length-1}
                onClick={() => { setCurrent(c => c+1); setPreviews([]); stopCamera() }}>
                Next →
              </button>
            </div>
          </div>

          {/* RIGHT — Capture */}
          <div className="card fade-up" style={{ display:'flex', flexDirection:'column' }}>
            <h3 style={{ marginBottom:'1rem', fontSize:'1rem' }}>📷 Capture Image / Video</h3>

            {/* Mode tabs */}
            <div style={{ display:'flex', gap:'0.5rem', marginBottom:'1.2rem', background:'rgba(0,0,0,0.04)', padding:'0.3rem', borderRadius:10 }}>
              {['file','camera'].map(m => (
                <button key={m}
                  onClick={() => { setMode(m); setPreviews([]); if(m!=='camera') stopCamera() }}
                  style={{
                    flex:1, padding:'0.5rem', border:'none', borderRadius:7, cursor:'pointer',
                    fontFamily:'inherit', fontWeight:600, fontSize:'0.82rem', transition:'all 0.2s',
                    background: mode===m ? 'var(--accent)' : 'transparent',
                    color: mode===m ? '#1e293b' : 'var(--muted)',
                  }}>
                  {m==='file' ? '📁 Upload File' : '📷 Camera'}
                </button>
              ))}
            </div>

            {/* File upload mode */}
            {mode === 'file' && (
              <div style={{ flex:1 }}>
                <div
                  onClick={() => fileRef.current?.click()}
                  style={{
                    border:`2px dashed ${previews.length > 0 ? 'var(--success)' : 'rgba(255,255,255,0.18)'}`,
                    borderRadius:14, padding:'2rem', textAlign:'center', cursor:'pointer',
                    background:'rgba(255,255,255,0.02)', marginBottom:'1rem',
                  }}>
                  <div style={{ fontSize:'2.5rem', marginBottom:'0.5rem' }}>{previews.length > 0 ? '🖼️' : '📁'}</div>
                  <p style={{ fontSize:'0.85rem' }}>
                    {previews.length > 0 
                      ? `${previews.length} file(s) selected — click to add/change` 
                      : 'Click to select one or more images/videos'}
                  </p>
                  <input ref={fileRef} type="file" accept="image/*,video/*" style={{ display:'none' }} onChange={onFileChange} multiple />
                </div>
                
                {previews.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '0.8rem', marginTop: '1rem', marginBottom: '1rem' }}>
                    {previews.map(p => {
                      const isVideo = p.blob?.type?.startsWith('video/') || p.filename?.endsWith('.mp4');
                      return (
                        <div key={p.id} style={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
                          {isVideo ? (
                            <video src={p.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted />
                          ) : (
                            <img src={p.url} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          )}
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removePreview(p.id); }}
                            style={{
                              position: 'absolute', top: '4px', right: '4px',
                              background: 'rgba(239, 68, 68, 0.85)', color: 'white',
                              border: 'none', borderRadius: '50%', width: '20px', height: '20px',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              cursor: 'pointer', fontSize: '10px', fontWeight: 'bold'
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Camera mode */}
            {mode === 'camera' && (
              <div style={{ flex:1 }}>
                {camError && <div className="alert alert-error">{camError}</div>}
                {!camActive && previews.length === 0 && (
                  <div style={{ textAlign:'center', padding:'2rem' }}>
                    <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>📷</div>
                    <button className="btn btn-primary btn-lg" onClick={startCamera}>
                      Start Camera
                    </button>
                  </div>
                )}
                {camActive && (
                  <div>
                    <video ref={videoRef} autoPlay playsInline muted
                      style={{ width:'100%', borderRadius:12, maxHeight:220, objectFit:'cover', background:'#000' }} />
                    <div style={{ display:'flex', gap:'0.8rem', marginTop:'1rem' }}>
                      <button className="btn btn-outline" onClick={stopCamera}>Cancel</button>
                      <button className="btn btn-primary" style={{ flex:1 }} onClick={captureFrame}>
                        📸 Capture Photo
                      </button>
                    </div>
                  </div>
                )}
                {previews.length > 0 && !camActive && (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '0.8rem', marginTop: '1rem', marginBottom: '1rem' }}>
                      {previews.map(p => (
                        <div key={p.id} style={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <img src={p.url} alt="captured" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removePreview(p.id); }}
                            style={{
                              position: 'absolute', top: '4px', right: '4px',
                              background: 'rgba(239, 68, 68, 0.85)', color: 'white',
                              border: 'none', borderRadius: '50%', width: '20px', height: '20px',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              cursor: 'pointer', fontSize: '10px', fontWeight: 'bold'
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                    <button className="btn btn-outline btn-sm" style={{ marginTop:'0.8rem' }} onClick={startCamera}>
                      📸 Capture Another Photo
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Upload button */}
            <button className="btn btn-primary btn-lg" style={{ marginTop:'1.2rem', width:'100%' }}
              onClick={handleUpload} disabled={previews.length === 0 || uploading}>
              {uploading
                ? <><span className="spinner" /> Saving...</>
                : current < steps.length - 1 ? '💾 Save & Next Step →' : '🎉 Save & Complete SOP'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
