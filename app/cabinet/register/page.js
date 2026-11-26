import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'

import { authOptions } from '@server/auth/authOptions'
import { isYandexIdConfigured } from '@server/auth/yandexProvider'
import { getYandexRegistrationProfile } from '@server/auth/yandexRegistration'
import {
  normalizeEnvUrl,
  parseVkAppId,
} from '@helpers/vkIdClient'
import CabinetRegisterPageClient from '@components/cabinet/app-router/CabinetRegisterPageClient'
import { resolveAuthCallbackFromSearchParams } from '@app/cabinet/_lib/resolveAuthCallback'

export const metadata = { title: 'ActQuest — регистрация' }

export const dynamic = 'force-dynamic'

const pickFirst = (value) => (Array.isArray(value) ? value[0] : value)

export default async function CabinetRegisterPage({ searchParams }) {
  const session = await getServerSession(authOptions)
  const headersList = await headers()
  const resolvedSearchParams = await searchParams

  const callbackState = resolveAuthCallbackFromSearchParams({
    searchParams: resolvedSearchParams,
    headersList,
    fallback: '/cabinet',
  })

  if (session?.user) {
    const destination =
      callbackState.isSafe && callbackState.relativeCallback
        ? callbackState.relativeCallback
        : '/cabinet'
    redirect(destination)
  }

  const currentMode = String(
    process.env.MODE ?? process.env.NODE_ENV ?? 'production',
  ).toLowerCase()
  const isVkAuthVisible = currentMode !== 'development'
  const vkidAppId = parseVkAppId(process.env.VK_ID_APP_ID)
  const vkidCallbackUrl =
    normalizeEnvUrl(process.env.VK_ID_REDIRECT_URI) ||
    normalizeEnvUrl(
      process.env.DOMAIN ? `${process.env.DOMAIN}/api/vk-id/callback` : '',
    )
  const vkidScope = process.env.VK_ID_SCOPE || 'phone email'
  const rawIntent = String(pickFirst(resolvedSearchParams?.intent) || '')
    .trim()
    .toLowerCase()
  const authIntent = rawIntent === 'recovery' ? 'recovery' : 'register'
  const isYandexRegistration =
    authIntent === 'register' && pickFirst(resolvedSearchParams?.from) === 'yandex'
  const profile = isYandexRegistration ? await getYandexRegistrationProfile() : null
  const yandexProfile = profile
    ? { phone: profile.phone, name: profile.name, photoUrl: profile.photoUrl }
    : null

  return (
    <CabinetRegisterPageClient
      key={isYandexRegistration ? 'yandex' : authIntent}
      authCallbackUrl={callbackState.authCallbackUrl}
      authIntent={authIntent}
      isVkAuthVisible={isVkAuthVisible}
      isYandexAuthConfigured={isYandexIdConfigured()}
      isYandexRegistration={isYandexRegistration}
      yandexProfile={yandexProfile}
      vkidAppId={vkidAppId}
      vkidCallbackUrl={vkidCallbackUrl}
      vkidScope={vkidScope}
    />
  )
}
