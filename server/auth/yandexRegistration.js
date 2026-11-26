import { cookies } from 'next/headers'
import { decode, encode } from 'next-auth/jwt'

import { getAuthSecret } from '@server/auth/authSecret'

const maxAge = 20 * 60
const salt = 'actquest-yandex-registration'
const secure = process.env.NEXTAUTH_URL?.startsWith('https://') ?? Boolean(process.env.VERCEL)
const cookieName = secure ? `__Host-${salt}` : salt
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure, path: '/' }

export async function storeYandexRegistrationProfile(profile) {
  const value = await encode({ token: { profile }, secret: getAuthSecret(), salt, maxAge })
  const cookieStore = await cookies()
  cookieStore.set(cookieName, value, { ...cookieOptions, maxAge })
}

export async function getYandexRegistrationProfile() {
  const cookieStore = await cookies()
  const token = cookieStore.get(cookieName)?.value
  const secret = getAuthSecret()
  if (!token || !secret) return null

  const payload = await decode({ token, secret, salt }).catch(() => null)
  return payload?.profile ?? null
}

export async function clearYandexRegistrationProfile() {
  const cookieStore = await cookies()
  cookieStore.set(cookieName, '', { ...cookieOptions, maxAge: 0 })
}
