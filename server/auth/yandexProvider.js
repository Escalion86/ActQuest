import YandexProvider from 'next-auth/providers/yandex'

const clientId = process.env.YANDEX_ID_CLIENT_ID?.trim()
const clientSecret = process.env.YANDEX_ID_CLIENT_SECRET?.trim()
const userInfoUrl = 'https://login.yandex.ru/info?format=json'

export const isYandexIdConfigured = () => Boolean(clientId && clientSecret)

export const createYandexProvider = () =>
  YandexProvider({
    clientId,
    clientSecret,
    checks: ['state', 'pkce'],
    authorization: {
      url: 'https://oauth.yandex.ru/authorize',
      params: { scope: 'login:default_phone' },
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

        const { id, client_id: profileClientId, default_phone: phone } =
          await response.json()
        if (
          profileClientId !== provider.clientId ||
          typeof id !== 'string' ||
          !/^\d+$/.test(id)
        ) {
          throw new Error('YANDEX_PROFILE_INVALID')
        }

        return { id, phone: phone?.number }
      },
    },
    profile({ id }) {
      return { id }
    },
  })
