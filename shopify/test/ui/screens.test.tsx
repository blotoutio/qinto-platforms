import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import * as fixtures from './fixtures'
import { emit, renderDashboard, toast } from './render'

afterEach(cleanup)

const button = (name: string) => screen.getByText(name, { selector: 's-button' })

describe('connect', () => {
  it('opens Qinto in a new tab and waits for the merchant', async () => {
    const popup = { location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    const { posted } = renderDashboard(fixtures.connect, { ok: true, authorizeUrl: 'https://qinto.test/oauth' })

    expect(screen.getByText('Connect Blotout to Qinto')).toBeTruthy()
    fireEvent.click(button('Connect Qinto'))

    await screen.findByText('Approve the connection in the Qinto tab, then come back here.')
    expect(window.open).toHaveBeenCalledWith('', '_blank')
    expect(popup.location.href).toBe('https://qinto.test/oauth')
    expect(posted).toEqual([{ intent: 'connect' }])
  })

  it('closes the blank tab and shows the error when connecting fails', async () => {
    const popup = { location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    renderDashboard(fixtures.connect, { ok: false, error: 'qinto_unavailable' })

    fireEvent.click(button('Connect Qinto'))

    await screen.findByText('If it keeps happening, email support@blotout.io.')
    expect(document.querySelector('s-banner')?.getAttribute('heading')).toBe("Qinto isn't responding right now. Try again in a minute.")
    expect(popup.close).toHaveBeenCalled()
  })

  it('asks to reconnect when the grant stopped working', () => {
    renderDashboard(fixtures.reconnect)
    expect(screen.getByText('Reconnect Qinto')).toBeTruthy()
  })
})

describe('choose', () => {
  it('lists sites with their deploy state and selects one', async () => {
    const { posted } = renderDashboard(fixtures.choose, { ok: true, message: 'Tracking acme.com' })

    expect(screen.getByText('Deployed')).toBeTruthy()
    expect(screen.getByText('Not deployed')).toBeTruthy()
    fireEvent.click(screen.getAllByText('Use this site')[0] as Element)

    await waitFor(() => expect(toast).toHaveBeenCalledWith('Tracking acme.com'))
    expect(posted).toEqual([{ intent: 'select', teamId: 't1', domainId: 'd1' }])
  })

  it('offers the Qinto deploy link when the site is not deployed', async () => {
    renderDashboard(fixtures.choose, { ok: false, error: 'not_deployed', settingsUrl: 'https://qinto.test/s' })

    fireEvent.click(screen.getAllByText('Use this site')[1] as Element)

    const deployLink = await screen.findByText('Deploy in Qinto')
    expect(deployLink.getAttribute('href')).toBe('https://qinto.test/s')
    expect(deployLink.getAttribute('target')).toBe('_blank')
  })

  it('switches team', async () => {
    const { container, posted } = renderDashboard(fixtures.choose)
    emit(container, 's-select', 'change', { value: 't2' })

    await waitFor(() => expect(posted).toEqual([{ intent: 'team', teamId: 't2' }]))
  })

  it('suggests the store domain under the field and fills it in on click', async () => {
    const { posted } = renderDashboard(fixtures.choose)

    fireEvent.click(button('New site'))
    fireEvent.click(button('acme.com'))
    await waitFor(() => expect(screen.queryByText('acme.com', { selector: 's-button' })).toBeNull())
    fireEvent.click(button('Create site'))

    await waitFor(() => expect(posted).toEqual([{ intent: 'createSite', teamId: 't1', rootDomain: 'acme.com' }]))
  })

  it('creates a site from a domain the merchant types', async () => {
    const { container, posted } = renderDashboard(fixtures.choose)

    fireEvent.click(button('New site'))
    emit(container, 's-text-field', 'input', { value: 'other.com' })
    fireEvent.click(button('Create site'))

    await waitFor(() => expect(posted).toEqual([{ intent: 'createSite', teamId: 't1', rootDomain: 'other.com' }]))
  })

  it('drops the waiting banner once a check succeeds', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    renderDashboard(fixtures.chooseNoTeams, { ok: true, authorizeUrl: 'https://portal.qinto.dev/authorize' })

    fireEvent.click(button('Choose teams in Qinto'))
    await waitFor(() => expect(screen.getByText('Approve the connection in the Qinto tab, then come back here.')).toBeTruthy())
    fireEvent.click(button('Check again'))

    await waitFor(() => expect(screen.queryByText('Approve the connection in the Qinto tab, then come back here.')).toBeNull())
  })

  it('explains when no team was approved', () => {
    renderDashboard(fixtures.chooseNoTeams)
    expect(screen.getByText('Choose teams in Qinto')).toBeTruthy()
  })
})

describe('unavailable', () => {
  it('offers to try again when Qinto is down', async () => {
    const { posted } = renderDashboard({ step: 'unavailable' })

    expect(screen.getByText('Try again in a minute.')).toBeTruthy()
    fireEvent.click(button('Try again'))

    await waitFor(() => expect(posted).toEqual([{ intent: 'refresh' }]))
  })
})

describe('deploy', () => {
  it('links to the site in Qinto and shows the DNS records', async () => {
    const { posted } = renderDashboard(fixtures.deploy)

    expect(button('Open Qinto').getAttribute('href')).toBe(fixtures.deploy.site.settingsUrl)
    expect(screen.getByText('edge.qinto.tech')).toBeTruthy()
    fireEvent.click(button('Check again'))

    await waitFor(() => expect(posted).toEqual([{ intent: 'refresh' }]))
  })
})
