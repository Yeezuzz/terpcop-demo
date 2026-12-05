import { useEffect, useState } from 'react'
import './App.css'

type DbStatus =
  | { state: 'checking' }
  | { state: 'connected'; message: string }
  | { state: 'error'; message: string }

function App() {
  const [status, setStatus] = useState<DbStatus>({ state: 'checking' })

  useEffect(() => {
    let cancelled = false

    async function checkDatabase() {
      try {
        const response = await fetch('/api/db/ping')
        if (!response.ok) {
          throw new Error(`Backend returned HTTP ${response.status}`)
        }
        const body: { message: string } = await response.json()
        if (!cancelled) setStatus({ state: 'connected', message: body.message })
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unknown error'
        if (!cancelled) setStatus({ state: 'error', message })
      }
    }

    checkDatabase()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main>
      <h1>TerpCop</h1>
      <p>Backend database check:</p>
      {status.state === 'checking' && <p>Checking…</p>}
      {status.state === 'connected' && <p>{status.message}</p>}
      {status.state === 'error' && (
        <p role="alert">Could not reach the backend: {status.message}</p>
      )}
    </main>
  )
}

export default App
