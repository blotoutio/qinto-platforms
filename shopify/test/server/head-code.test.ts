import { describe, expect, it, vi } from 'vitest'

import { HEAD_CODE_MAX } from '../../app/components/head-code'
import { saveCustomHeadCode } from '../../app/services/head-code.server'
import { happyAdmin, SHOP } from './helpers'

const saved = (admin: ReturnType<typeof happyAdmin>) => admin.calls.find((call) => call.operation === 'BlotoutMetafieldsSet')?.variables

describe('saveCustomHeadCode', () => {
  it('saves the trimmed code', async () => {
    const admin = happyAdmin()

    await expect(saveCustomHeadCode(SHOP, admin, "  qinto.track('Lead', {})\n")).resolves.toEqual({
      ok: true,
      message: 'Custom code saved'
    })
    expect(saved(admin)).toMatchObject({ metafields: [{ key: 'head_code', value: "qinto.track('Lead', {})" }] })
  })

  it('removes the code when the box is emptied', async () => {
    const admin = happyAdmin()

    await expect(saveCustomHeadCode(SHOP, admin, '  ')).resolves.toEqual({ ok: true, message: 'Custom code removed' })
    expect(admin.calls.map((call) => call.operation)).toContain('BlotoutMetafieldsDelete')
  })

  it.each([
    ['<script>track()</script>', 'head_code_markup'],
    ['track() <!-- note', 'head_code_markup'],
    ['x'.repeat(HEAD_CODE_MAX + 1), 'head_code_too_long']
  ])('refuses %# without calling Shopify', async (code, error) => {
    const admin = happyAdmin()

    await expect(saveCustomHeadCode(SHOP, admin, code)).resolves.toEqual({ ok: false, error })
    expect(admin.calls).toEqual([])
  })

  it('tells a Shopify refusal apart from Shopify being unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const refused = happyAdmin({ BlotoutMetafieldsSet: () => ({ metafieldsSet: { userErrors: [{ message: 'too big' }] } }) })
    const down = happyAdmin({
      BlotoutAppInstallation: () => {
        throw new Error('timeout')
      }
    })
    const thrown = happyAdmin({
      BlotoutAppInstallation: () => {
        throw 'odd'
      }
    })

    await expect(saveCustomHeadCode(SHOP, refused, 'track()')).resolves.toEqual({ ok: false, error: 'shopify_rejected' })
    await expect(saveCustomHeadCode(SHOP, down, 'track()')).resolves.toEqual({ ok: false, error: 'shopify_unavailable' })
    await expect(saveCustomHeadCode(SHOP, thrown, 'track()')).resolves.toEqual({ ok: false, error: 'shopify_unavailable' })
  })
})
