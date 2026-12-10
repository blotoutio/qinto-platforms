const IV_BYTES = 12
const VERSION = 'v1'

export class SecretDecryptError extends Error {
  constructor() {
    super('secret could not be decrypted')
    this.name = 'SecretDecryptError'
  }
}

export class SecretKeyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SecretKeyError'
  }
}

const base64ToBytes = (value: string): Uint8Array => {
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export const bytesToBase64Url = (bytes: Uint8Array): string => {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

const keyCache = new Map<string, Promise<CryptoKey>>()

const importKey = (kek: string): Promise<CryptoKey> => {
  const cached = keyCache.get(kek)
  if (cached !== undefined) {
    return cached
  }

  const raw = base64ToBytes(kek)
  const imported =
    raw.length === 32
      ? crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
      : Promise.reject(new SecretKeyError(`TOKEN_KEK must decode to 32 bytes, got ${raw.length}`))
  keyCache.set(kek, imported)

  return imported
}

export const secretAad = (table: string, primaryKey: string, column: string): string => `${table}:${primaryKey}:${column}`

export const encryptSecret = async (kek: string, plaintext: string, aad: string): Promise<string> => {
  const key = await importKey(kek)
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const encoder = new TextEncoder()
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: encoder.encode(aad) as BufferSource },
    key,
    encoder.encode(plaintext) as BufferSource
  )

  return `${VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`
}

export const decryptSecret = async (kek: string, envelope: string, aad: string): Promise<string> => {
  const [version, ivPart, ciphertextPart, ...rest] = envelope.split('.')
  if (version !== VERSION || ivPart === undefined || ciphertextPart === undefined || rest.length > 0) {
    throw new SecretDecryptError()
  }

  const key = await importKey(kek)
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(ivPart) as BufferSource, additionalData: new TextEncoder().encode(aad) as BufferSource },
      key,
      base64ToBytes(ciphertextPart) as BufferSource
    )

    return new TextDecoder().decode(plaintext)
  } catch {
    throw new SecretDecryptError()
  }
}
