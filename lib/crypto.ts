import crypto from 'crypto'

const PREFIX = 'enc:v1:'

function deriveKey(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET ?? ''
  if (!secret) throw new Error('NEXTAUTH_SECRET must be set for API key encryption')
  // SHA-256 gives 32 bytes → AES-256 key
  return crypto.createHash('sha256').update(secret).digest()
}

/**
 * Encrypt an API key for storage.
 * Output format: "enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>"
 */
export function encryptApiKey(plaintext: string): string {
  const key = deriveKey()
  const iv = crypto.randomBytes(12) // 96-bit IV recommended for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`
}

/**
 * Decrypt a stored API key.
 * Backwards-compatible: if the value doesn't start with "enc:v1:" it is assumed
 * to be a legacy plaintext key and returned as-is.
 */
export function decryptApiKey(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored // legacy plaintext

  const rest = stored.slice(PREFIX.length)
  const parts = rest.split(':')
  if (parts.length !== 3) return stored // malformed — return as-is

  const [ivHex, tagHex, ctHex] = parts
  try {
    const key = deriveKey()
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'))
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
    return decipher.update(Buffer.from(ctHex, 'hex')) + decipher.final('utf8')
  } catch {
    throw new Error('Failed to decrypt API key — NEXTAUTH_SECRET may have changed')
  }
}
