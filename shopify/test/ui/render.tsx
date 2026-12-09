import { fireEvent, render } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { vi } from 'vitest'

import { Dashboard } from '../../app/components/dashboard'
import { SettingsPage } from '../../app/components/settings-page'
import type { DashboardState, IntentResult } from '../../app/services/types'

const { toast, extensions } = vi.hoisted(() => ({ toast: vi.fn(), extensions: vi.fn() }))

export { extensions, toast }

const embedExtension = (status: EmbedStatus) => ({
  handle: 'blotout-embed',
  type: 'theme_app_extension',
  activations: [{ handle: 'blotout-embed', target: 'head', name: 'Blotout', status, activations: [] }]
})

type EmbedStatus = 'active' | 'available'

vi.mock('@shopify/app-bridge-react', () => ({ useAppBridge: () => ({ toast: { show: toast }, app: { extensions } }) }))

/** Renders the dashboard in a router whose action answers `result`, with App Bridge reporting `embed`; records each posted form. */
export function renderDashboard(state: DashboardState, result: IntentResult = { ok: true }, embed?: EmbedStatus) {
  extensions.mockResolvedValue(embed ? [embedExtension(embed)] : [])
  const posted: Record<string, FormDataEntryValue>[] = []
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => <Dashboard state={state} />,
      action: async ({ request }) => {
        posted.push(Object.fromEntries(await request.formData()))
        return result
      }
    }
  ])
  return { ...render(<Stub />), posted }
}

/** Renders the settings page in a router whose action answers `result`; records each posted form. */
export function renderSettings(headCode: string, result: IntentResult = { ok: true }) {
  const posted: Record<string, FormDataEntryValue>[] = []
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => <SettingsPage headCode={headCode} />,
      action: async ({ request }) => {
        posted.push(Object.fromEntries(await request.formData()))
        return result
      }
    }
  ])
  return { ...render(<Stub />), posted }
}

/** Sets a Polaris field's properties and dispatches its event, as the real component does. */
export function emit(container: HTMLElement, selector: string, type: 'change' | 'input', props: Record<string, unknown>) {
  const element = container.querySelector<HTMLElement>(selector)
  if (!element) {
    throw new Error(`No ${selector} to send ${type} to`)
  }
  Object.assign(element, props)
  fireEvent(element, new Event(type, { bubbles: true }))
}
