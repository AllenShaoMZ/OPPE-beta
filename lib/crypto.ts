import crypto from 'crypto'

const PREFIX = 'enc:v1:'

function deriveKey(): Buffer {
  // 优先使用独立的加密密钥（推荐），避免与 NEXTAUTH_SECRET 耦合
  const encryptionKey = process.env.OPPE_ENCRYPTION_KEY
  if (encryptionKey && encryptionKey.length >= 32) {
    return crypto.createHash('sha256').update(encryptionKey).digest()
  }

  // 向后兼容：使用 NEXTAUTH_SECRET 派生密钥
  // 警告：如果 NEXTAUTH_SECRET 被轮换，所有已加密的 API Key 将永久不可解密
  const secret = process.env.NEXTAUTH_SECRET ?? ''
  if (!secret) throw new Error('OPPE_ENCRYPTION_KEY 或 NEXTAUTH_SECRET 必须设置以加密 API Key')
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
    throw new Error(
      '解密 API Key 失败 — 加密密钥可能已变更。' +
      '如果使用了 NEXTAUTH_SECRET 派生密钥，更换 NEXTAUTH_SECRET 会导致所有 API Key 永久丢失。' +
      '建议设置 OPPE_ENCRYPTION_KEY 环境变量并保持其长期稳定。'
    )
  }
}
