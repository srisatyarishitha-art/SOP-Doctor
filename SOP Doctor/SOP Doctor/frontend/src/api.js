import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/auth'
    }
    return Promise.reject(err)
  }
)

export default api

// ── Auth ─────────────────────────────────────────────────────────
export const register  = (data) => api.post('/auth/register', data)
export const login     = (data) => api.post('/auth/login', data)
export const logout    = ()     => api.post('/auth/logout')
export const getMe     = ()     => api.get('/auth/me')
export const getAuditLogs     = ()       => api.get('/auth/audit-logs')
export const getPendingUsers  = ()       => api.get('/auth/pending-users')
export const approveUser      = (userId) => api.post(`/auth/approve-user/${userId}`)

// ── Admin Monitoring ─────────────────────────────────────────────
export const getEmployees          = ()       => api.get('/admin/employees')
export const getEmployeeSummary    = (userId) => api.get(`/admin/employees/${userId}`)
export const getEmployeeSops       = (userId) => api.get(`/admin/employees/${userId}/sops`)
export const getEmployeeInstructions = (userId) => api.get(`/admin/employees/${userId}/instructions`)
export const getEmployeeMedia      = (userId) => api.get(`/admin/employees/${userId}/media`)
export const getEmployeeActivity   = (userId) => api.get(`/admin/employees/${userId}/activity`)


// ── SOPs ─────────────────────────────────────────────────────────
export const getSops   = ()          => api.get('/sops')
export const getSop    = (id)        => api.get(`/sops/${id}`)
export const deleteSop = (id)        => api.delete(`/sops/${id}`)
export const updateSopTitle = (id, title) => api.patch(`/sops/${id}/title`, { title })

export const uploadSopPdf = (file, onProgress) => {
  const form = new FormData()
  form.append('file', file)
  return api.post('/sops/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  })
}

// ── Steps ─────────────────────────────────────────────────────────
export const uploadStepImage = (stepId, blob, filename = 'capture.jpg') => {
  const form = new FormData()
  form.append('file', blob, filename)
  return api.post(`/steps/${stepId}/media`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const deleteStepMedia = (mediaId) => api.delete(`/media/${mediaId}`)


