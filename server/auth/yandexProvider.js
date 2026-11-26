import YandexProvider from 'next-auth/providers/yandex'

const clientId = process.env.YANDEX_ID_CLIENT_ID?.trim()
const clientSecret = process.env.YANDEX_ID_CLIENT_SECRET?.trim()
const userInfoUrl = 'https://login.yandex.ru/info?format=json'

export const isYandexIdConfigured = () => Boolean(clientId && clientSecret)

const profileText = (value) =>
  typeof value === 'string' ? value.trim().slice(0, 200) : ''

export const createYandexProvider = () =>
  YandexProvider({
    clientId,
    clientSecret,
    checks: ['state', 'pkce'],
    authorization: {
      url: 'https://oauth.yandex.ru/authorize',
      params: { scope: 'login:default_phone login:info login:avatar' },
    },
    client: { token_endpoint_auth_method: 'client_secret_post' },
    token: {
      url: 'https://oauth.yandex.ru/token',
      async request({ client, provider, params, checks }) {
        const tokens = await client.oauthCallback(provider.callbackUrl, params, {
          ...checks,
          response_type: 'code',
        })
        return { tokens }
      },
    },
    userinfo: {
      url: userInfoUrl,
      async request({ provider, tokens }) {
        if (!tokens.access_token) throw new Error('YANDEX_TOKEN_MISSING')

        const response = await fetch(userInfoUrl, {
          headers: { Authorization: `OAuth ${tokens.access_token}` },
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        if (!response.ok) throw new Error('YANDEX_USERINFO_FAILED')

        const profile = await response.json()
        const { id, client_id: profileClientId } = profile ?? {}
        if (
          profileClientId !== provider.clientId ||
          typeof id !== 'string' ||
          !/^\d{1,32}$/.test(id)
        ) {
          throw new Error('YANDEX_PROFILE_INVALID')
        }

        const avatarId = profileText(profile.default_avatar_id)
        const nameFromParts = [profile.first_name, profile.last_name]
          .map(profileText)
          .filter(Boolean)
          .join(' ')
        const name = profileText(profile.real_name) || profileText(nameFromParts) || profileText(profile.display_name)

        return {
          id,
          phone: profile.default_phone?.number,
          name,
          login: profileText(profile.login) || null,
          gender: ['male', 'female'].includes(profile.sex) ? profile.sex : null,
          photoUrl:
            profile.is_avatar_empty === false && /^[\w-]+(?:\/[\w-]+)*$/.test(avatarId)
              ? `https://avatars.yandex.net/get-yapic/${avatarId}/islands-200`
              : null,
        }
      },
    },
    profile({ id }) {
      return { id }
    },
  })
