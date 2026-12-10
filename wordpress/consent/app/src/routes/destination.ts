import { Hono } from 'hono'
import { z } from 'zod'

import { findSelection, updateDestination } from '../db/queries/selections'
import type { AppEnv } from '../http/context'
import { qintoApiFor } from '../http/context'
import { requireSignature } from '../http/middleware'
import { readSignedBody } from '../http/validate'
import { getDns } from '../qinto/dns'
import { getSite } from '../qinto/sites'

export const destination = new Hono<AppEnv>()

const destinationBody = z.object({ target: z.enum(['domain', 'development_url']) })

/**
 * The "Use Qinto URL" switch. Only the host WordPress prints changes; Qinto's delivery mode is left
 * alone, since one worker answers both hostnames and a deployed site cannot move its mode back.
 */
destination.put('/destination', requireSignature, async (c) => {
  const { target } = readSignedBody(c, destinationBody)
  const db = c.get('db')
  const registrationId = c.get('registration').id
  const selection = await findSelection(db, registrationId)
  if (selection === undefined) {
    return c.json({ error: 'no_site_selected' }, 409)
  }

  const api = await qintoApiFor(c)
  const site = await getSite(api, selection)
  const usingDevelopmentUrl = target === 'development_url'
  const host = usingDevelopmentUrl ? site.developmentUrl : site.domain
  if (host === null) {
    return c.json({ error: 'no_qinto_url' }, 409)
  }
  // An unverified domain does not resolve, so printing it would hide the banner.
  if (!usingDevelopmentUrl && !(await getDns(api, selection)).valid) {
    return c.json({ error: 'dns_not_verified' }, 409)
  }

  await updateDestination(db, registrationId, { deliveryHost: host, usingDevelopmentUrl })

  return c.json({ host, usingDevelopmentUrl })
})
