import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { keepAppUpdated } from './lib/updates'
import { hasPendingChanges } from './lib/store'

keepAppUpdated(hasPendingChanges)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
