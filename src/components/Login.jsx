import { useState } from 'react'
import { signIn, getClientId, setClientId, isClientIdBuiltIn, redirectUri } from '../lib/msal'

export default function Login({ error: initialError }) {
  const [clientId, setClientIdValue] = useState(getClientId())
  const [error, setError] = useState(initialError || '')
  const [loading, setLoading] = useState(false)
  const needsClientId = !isClientIdBuiltIn()

  async function handleSignIn(e) {
    e.preventDefault()
    setError('')
    if (needsClientId) {
      if (!/^[0-9a-f-]{36}$/i.test(clientId.trim())) {
        setError('That doesn’t look like a client ID — it should be a code like a1b2c3d4-e5f6-… from the Azure app’s Overview page.')
        return
      }
      setClientId(clientId)
    }
    setLoading(true)
    try {
      await signIn() // leaves the page for Microsoft's sign-in, then comes back
    } catch (err) {
      setLoading(false)
      setError(err.message || 'Sign-in failed')
    }
  }

  return (
    <div className="login-screen">
      <form className="login-box" onSubmit={handleSignIn} style={{ width: 360 }}>
        <h1 className="serif">Research Archive</h1>
        <p>Sign in with the Microsoft account whose OneDrive holds your archive.</p>

        {needsClientId && (
          <div className="field">
            <label>App client ID (only needed once on each device)</label>
            <input value={clientId} onChange={e => setClientIdValue(e.target.value)} placeholder="a1b2c3d4-…" autoComplete="off" />
          </div>
        )}

        <button className="btn" type="submit" style={{ width: '100%' }} disabled={loading}>
          {loading ? 'Opening Microsoft sign-in…' : 'Sign in with Microsoft'}
        </button>
        {error && <div className="login-error">{error}</div>}

        <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: 14, marginBottom: 0 }}>
          If Microsoft reports a “redirect URI” mismatch, add this exact address in the Azure app’s
          Authentication page: <span className="mono" style={{ wordBreak: 'break-all' }}>{redirectUri()}</span>
        </p>
      </form>
    </div>
  )
}
