// Native SDK stand-ins used only by the preview session test.
import { createHash, randomBytes } from 'node:crypto'

export const CryptoDigestAlgorithm = { SHA256: 'sha256' }
export const CryptoEncoding = { BASE64: 'base64' }
export const getRandomBytesAsync = (size: number) => randomBytes(size)
export const digestStringAsync = (algorithm: string, value: string, options: { encoding: 'base64' }) =>
  createHash(algorithm).update(value).digest(options.encoding)

export const browser = {
  open: (start: string, callback: string) => {
    void start
    void callback
    return { type: 'cancel', url: '' }
  }
}
export const openAuthSessionAsync = (start: string, callback: string) => browser.open(start, callback)
