import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { emit, renderSettings, toast } from './render'

afterEach(cleanup)

const save = () => screen.getByText('Save', { selector: 's-button' })
const field = () => document.querySelector('s-text-area')

describe('settings', () => {
  it('shows the stored code and saves the edited code', async () => {
    const { container, posted } = renderSettings("qinto.track('Lead', {})", { ok: true, message: 'Custom code saved' })

    expect(field()?.getAttribute('value')).toBe("qinto.track('Lead', {})")
    emit(container, 's-text-area', 'input', { value: "qinto.track('Signup', {})" })
    fireEvent.click(save())

    await waitFor(() => expect(toast).toHaveBeenCalledWith('Custom code saved'))
    expect(posted).toEqual([{ headCode: "qinto.track('Signup', {})" }])
  })

  it('flags script tags under the field and blocks saving', () => {
    const { container } = renderSettings('')

    emit(container, 's-text-area', 'input', { value: '<script>track()</script>' })

    expect(field()?.getAttribute('error')).toBe('Enter just the JavaScript, without <script> tags or <!-- comments.')
    expect(save().hasAttribute('disabled')).toBe(true)
  })

  it('shows what went wrong when Shopify refuses', async () => {
    renderSettings('track()', { ok: false, error: 'shopify_rejected' })

    fireEvent.click(save())

    await screen.findByText('If it keeps happening, email support@blotout.io.')
    expect(document.querySelector('s-banner')?.getAttribute('heading')).toBe("Shopify didn't accept the change. Try again.")
  })
})
