import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import * as fixtures from './fixtures'
import { emit, renderDashboard } from './render'

afterEach(cleanup)

describe('ready', () => {
  it('leads with the app embed step, opened in the top window', () => {
    renderDashboard(fixtures.ready)

    expect(screen.getByText('Almost live')).toBeTruthy()
    expect(screen.getByText('3/4 done')).toBeTruthy()
    const embed = screen.getByText('Turn on app embed')
    expect(embed.getAttribute('href')).toBe(fixtures.ready.embed.activateUrl)
    expect(embed.getAttribute('target')).toBe('_top')
  })

  it('shows Live once App Bridge reports the app embed on', async () => {
    renderDashboard(fixtures.ready, { ok: true }, 'active')
    expect(await screen.findByText('4/4 done')).toBeTruthy()
    expect(screen.getByText('Live')).toBeTruthy()
  })

  it('keeps asking for the app embed while App Bridge says it is off', async () => {
    renderDashboard(fixtures.ready, { ok: true }, 'available')
    expect(await screen.findByText('Almost live')).toBeTruthy()
  })

  it('turns the pixel off from the tracking card', async () => {
    const { container, posted } = renderDashboard(fixtures.ready)
    emit(container, 's-switch', 'change', { checked: false })

    await waitFor(() => expect(posted).toEqual([{ intent: 'tracking', enabled: 'false' }]))
  })

  it('offers no way back to the test address once on the domain', () => {
    renderDashboard(fixtures.ready)

    expect(screen.getByText(/Visitors stay recognized across visits/)).toBeTruthy()
    expect(screen.queryByText(/Use q\.acme\.com/)).toBeNull()
  })

  it('switches a test-address site to the domain, one way', async () => {
    const { posted } = renderDashboard(fixtures.onDevUrl)

    expect(screen.getByText(/Returning visitors look new on this address/)).toBeTruthy()
    fireEvent.click(screen.getByText(/Use q\.acme\.com/))
    await waitFor(() => expect(posted).toEqual([{ intent: 'useDomain' }]))
  })

  it('disconnects from the confirm modal', async () => {
    const { container, posted } = renderDashboard(fixtures.ready)
    const [open, confirm] = screen.getAllByText('Disconnect')

    expect(open?.getAttribute('commandFor')).toBe(container.querySelector('s-modal')?.id)
    fireEvent.click(confirm as Element)

    await waitFor(() => expect(posted).toEqual([{ intent: 'disconnect' }]))
  })

  it('shows the site, account and support contact', () => {
    renderDashboard(fixtures.ready)

    expect(screen.getByText('Site settings').getAttribute('href')).toBe(fixtures.ready.site.settingsUrl)
    expect(screen.getByText('ops@acme.com')).toBeTruthy()
    expect(screen.getAllByText('support@blotout.io')[0]?.getAttribute('href')).toBe('mailto:support@blotout.io')
  })
})
