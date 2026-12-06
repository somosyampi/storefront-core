import { decode, type Route } from './routes.ts'

export const REDIRECTED = new Set<Route['kind']>(['home', 'product', 'cookie-policy', 'page', 'search', 'collection', 'promotion', 'landing', 'category'])

export const redirectPath = (pathname: string) => decode(pathname).replace(/^\/+|\/+$/g, '').toLowerCase()

const sha256 = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, '0')).join('')

export async function redirectKeys(store: number, pathname: string) {
  const hash = await sha256(redirectPath(pathname))
  return { key: `${store}:${hash}`, tag: `l${store}-u${hash.slice(0, 16)}` }
}
