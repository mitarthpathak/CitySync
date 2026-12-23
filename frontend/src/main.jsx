import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import 'leaflet/dist/leaflet.css'
import './styles/globals.css'
import './styles/app.css'
import './styles/mobile.css'
import './styles/desktop.css'
import './styles/landing.css'
import { ThemeProvider } from './app/ThemeProvider.jsx'
import ErrorBoundary from './app/ErrorBoundary.jsx'
import App from './App.jsx'
import './lib/install.js'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </ThemeProvider>
    {import.meta.env.PROD && <Analytics />}
  </StrictMode>,
)
