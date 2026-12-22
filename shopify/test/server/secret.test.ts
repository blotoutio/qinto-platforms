import { describe, expect, it } from 'vitest'

import { decryptSecret, encryptSecret, SecretDecryptError, SecretKeyError, secretAad } from '../../app/qinto/secret'

const KEK = 'dGVzdC1rZWstMzItYnl0ZXMtZXhhY3RseS0hIS0xMjM='
const AAD = secretAad('qinto_connections', 'acme.myshopify.com', 'access_token_enc')

describe('secret', () => {
  it('round-trips and never repeats an envelope', async () => {
    const first = await encryptSecret(KEK, 'qoa_plain', AAD)
    const second = await encryptSecret(KEK, 'qoa_plain', AAD)

    expect(first).toMatch(/^v1\./)
    expect(first).not.toContain('qoa_plain')
    expect(first).not.toBe(second)
    await expect(decryptSecret(KEK, first, AAD)).resolves.toBe('qoa_plain')
  })

  it('refuses another row, a tampered envelope and a malformed one', async () => {
    const envelope = await encryptSecret(KEK, 'qoa_plain', AAD)

    await expect(decryptSecret(KEK, envelope, secretAad('qinto_connections', 'other.myshopify.com', 'access_token_enc'))).rejects.toThrow(
      SecretDecryptError
    )
    await expect(decryptSecret(KEK, `${envelope.slice(0, -2)}AA`, AAD)).rejects.toThrow(SecretDecryptError)
    await expect(decryptSecret(KEK, 'v2.a.b', AAD)).rejects.toThrow(SecretDecryptError)
    await expect(decryptSecret(KEK, 'v1.a', AAD)).rejects.toThrow(SecretDecryptError)
    await expect(decryptSecret(KEK, 'v1.a.b.c', AAD)).rejects.toThrow(SecretDecryptError)
  })

  it('refuses a key that is not 32 bytes', async () => {
    await expect(encryptSecret(btoa('short'), 'x', AAD)).rejects.toThrow(SecretKeyError)
  })
})
