import { lazy, Suspense } from 'react'

const BrowserSettings = lazy(() => import('./browser-alerts').then(module => ({ default: module.BrowserSettings })))

export function NotificationSetting() {
  return <Suspense fallback={null}><BrowserSettings /></Suspense>
}
