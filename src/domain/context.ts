import type { Ctx } from './types'

// No 0/O/1/I so identifiers can be read aloud and typed into search.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export const systemCtx: Ctx = {
  now: () => new Date().toISOString(),
  newId: (prefix) => {
    const bytes = crypto.getRandomValues(new Uint8Array(10))
    return `${prefix}-${Array.from(bytes, (b) => ALPHABET[b % 32]).join('')}`
  },
}
