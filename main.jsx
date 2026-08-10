import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import SharedView from './components/SharedView.jsx'
import './index.css'

// A shared link looks like https://yourapp.netlify.app/?share=TOKEN — anyone
// opening it sees the read-only SharedView with no login required, instead
// of the normal (auth-gated) app.
const shareToken = new URLSearchParams(window.location.search).get('share')

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {shareToken ? <SharedView token={shareToken} /> : <App />}
  </React.StrictMode>,
)
