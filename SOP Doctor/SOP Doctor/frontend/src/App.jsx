import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AuthPage      from './pages/AuthPage.jsx'
import Dashboard     from './pages/Dashboard.jsx'
import UploadSOP     from './pages/UploadSOP.jsx'
import CaptureSteps  from './pages/CaptureSteps.jsx'
import SOPDetail     from './pages/SOPDetail.jsx'

function PrivateRoute({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/auth" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/auth"    element={<AuthPage />} />
        <Route path="/"        element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route path="/upload"  element={<PrivateRoute><UploadSOP /></PrivateRoute>} />
        <Route path="/capture/:sopId" element={<PrivateRoute><CaptureSteps /></PrivateRoute>} />
        <Route path="/sop/:sopId"     element={<PrivateRoute><SOPDetail /></PrivateRoute>} />
        <Route path="*"        element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
