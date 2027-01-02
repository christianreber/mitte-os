import { lazy, Suspense } from 'react'

const BrowserAlerts = lazy(() => import('./browser-alerts'))

export function WorkspaceAlerts() {
  return <Suspense fallback={null}><BrowserAlerts /></Suspense>
}
