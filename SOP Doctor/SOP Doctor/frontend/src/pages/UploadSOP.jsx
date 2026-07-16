import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { uploadSopPdf } from '../api.js'

export default function UploadSOP() {
  const [file, setFile]       = useState(null)
  const [drag, setDrag]       = useState(false)
  const [loading, setLoading] = useState(false)
  const [stage, setStage]     = useState('idle') // idle | extracting | analyzing | done
  const [error, setError]     = useState('')
  const [progress, setProgress] = useState(0)
  const inputRef  = useRef()
  const navigate  = useNavigate()

  function pickFile(f) {
    if (!f) return
    if (!f.name.toLowerCase().endsWith('.pdf')) { setError('Only PDF files accepted'); return }
    setError(''); setFile(f)
  }

  function onDrop(e) {
    e.preventDefault(); setDrag(false)
    pickFile(e.dataTransfer.files[0])
  }

  async function handleUpload() {
    if (!file) return
    setLoading(true); setError(''); setProgress(0)

    try {
      setStage('extracting')
      await new Promise(r => setTimeout(r, 600))
      setStage('analyzing')

      const res = await uploadSopPdf(file, (ev) => {
        if (ev.total) setProgress(Math.round((ev.loaded / ev.total) * 100))
      })

      setStage('done')
      await new Promise(r => setTimeout(r, 800))
      navigate(`/capture/${res.data.id}`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Upload failed. Please try again.')
      setStage('idle')
    } finally {
      setLoading(false)
    }
  }

  const stageInfo = {
    extracting: { icon:'📖', text:'Extracting text from PDF...' },
    analyzing:  { icon:'🤖', text:'Gemini AI is analyzing your SOP...' },
    done:       { icon:'✅', text:'Analysis complete! Redirecting...' },
  }

  return (
    <div className="center fade-in">
      <div style={{ width:'100%', maxWidth:600 }}>

        {/* Header */}
        <div style={{ textAlign:'center', marginBottom:'2rem' }}>
          <button onClick={() => navigate('/')} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--muted)', fontSize:'0.88rem', marginBottom:'1rem' }}>
            ← Back to Dashboard
          </button>
          <h1 className="gradient-text" style={{ fontSize:'2rem' }}>Upload SOP Document</h1>
          <p style={{ marginTop:'0.4rem' }}>AI will extract all steps automatically</p>
        </div>

        <div className="card fade-up">
          {error && <div className="alert alert-error">{error}</div>}

          {/* Drop zone */}
          {!loading && (
            <div
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              onClick={() => inputRef.current?.click()}
              style={{
                border: `2px dashed ${drag ? 'var(--accent)' : file ? 'var(--success)' : 'rgba(255,255,255,0.18)'}`,
                borderRadius: 16, padding: '3rem 2rem', textAlign: 'center', cursor: 'pointer',
                background: drag ? 'rgba(167,139,250,0.06)' : 'rgba(255,255,255,0.02)',
                transition: 'all 0.2s', marginBottom: '1.5rem',
              }}
            >
              <div style={{ fontSize:'3.5rem', marginBottom:'0.8rem' }}>
                {file ? '📄' : '📁'}
              </div>
              {file ? (
                <>
                  <p style={{ color:'var(--success)', fontWeight:700, fontSize:'1rem' }}>{file.name}</p>
                  <p style={{ fontSize:'0.8rem', marginTop:'0.3rem' }}>
                    {(file.size / 1024).toFixed(1)} KB — Click to change
                  </p>
                </>
              ) : (
                <>
                  <p style={{ fontWeight:600, color:'var(--text)' }}>Drop your SOP PDF here</p>
                  <p style={{ fontSize:'0.85rem', marginTop:'0.3rem' }}>or click to browse files</p>
                </>
              )}
              <input ref={inputRef} type="file" accept=".pdf" style={{ display:'none' }}
                onChange={e => pickFile(e.target.files[0])} />
            </div>
          )}

          {/* Loading state */}
          {loading && (
            <div style={{ textAlign:'center', padding:'2rem 0' }} className="fade-up">
              <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>
                {stage === 'done' ? '✅' : '🤖'}
              </div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'0.8rem', marginBottom:'1rem' }}>
                {stage !== 'done' && <span className="spinner" />}
                <p style={{ color:'var(--text)', fontWeight:600, fontSize:'1rem' }}>
                  {stageInfo[stage]?.text}
                </p>
              </div>
              {progress > 0 && progress < 100 && (
                <div style={{ margin:'0 auto', maxWidth:300 }}>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width:`${progress}%` }} />
                  </div>
                  <p style={{ fontSize:'0.78rem', marginTop:'0.3rem' }}>{progress}%</p>
                </div>
              )}
              <div className="alert alert-info" style={{ marginTop:'1.5rem', textAlign:'left' }}>
                <strong>⏱️ This may take 15–30 seconds</strong> depending on the length of your SOP document.
              </div>
            </div>
          )}

          {/* Action buttons */}
          {!loading && (
            <div style={{ display:'flex', gap:'1rem' }}>
              <button className="btn btn-outline" style={{ flex:1 }} onClick={() => navigate('/')}>
                Cancel
              </button>
              <button className="btn btn-primary btn-lg" style={{ flex:2 }}
                onClick={handleUpload} disabled={!file || loading}>
                🤖 Extract &amp; Analyze SOP
              </button>
            </div>
          )}
        </div>

        {/* Info */}
        {!loading && (
          <div className="card fade-up" style={{ marginTop:'1rem', padding:'1.2rem' }}>
            <p style={{ fontSize:'0.82rem', color:'var(--muted)' }}>
              <strong style={{ color:'var(--accent)' }}>🤖 AI Pipeline:</strong>{' '}
              Text is extracted from your PDF → Gemini 2.5 Flash analyzes every step →
              You'll be asked to capture a photo for <strong>each step</strong> in order.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
