'use client'

import Link from 'next/link'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { signIn, useSession } from 'next-auth/react'
import PropTypes from 'prop-types'
import NoticeBanner from '@components/NoticeBanner'
import AuthSplitLayout from '@components/cabinet/auth/AuthSplitLayout'
import AuthLocationSelect from '@components/cabinet/auth/AuthLocationSelect'
import AuthProviderGroup from '@components/cabinet/auth/AuthProviderGroup'
import YandexAuthButton from '@components/cabinet/auth/YandexAuthButton'

import { defaultSiteAccess } from '@helpers/cabinetSiteAccess'
import { extractRelativePath } from '@helpers/cabinetAuth'
import getUserAvatarSrc from '@helpers/getUserAvatarSrc'
import { formatPhoneInput, normalizePhoneForSubmit } from '@helpers/phoneInputMask'
import { mapVkSignInError } from '@helpers/vkAuthErrors'
import {
  loadVkSdk,
  resolveVkIdCallbackUrl,
} from '@helpers/vkIdClient'
import { LOCATIONS } from '@server/serverConstants'

const PUBLIC_API_BASE = '/api/public'
const PHONE_VERIFY_API_BASE = '/api/phone/verify'
const VK_WIDGET_LOAD_GRACE_MS = 10000

const isVkWidgetLoadTimeout = (code, text) =>
  Number(code) === 0 && String(text || '').trim().toLowerCase() === 'timeout'

const availableLocations = Object.entries(LOCATIONS)
  .filter(([, value]) => !value.hidden)
  .map(([key, value]) => ({ key, ...value }))

const CabinetRegisterPage = ({
  authCallbackUrl,
  authIntent,
  isVkAuthVisible,
  isYandexAuthConfigured = false,
  isYandexRegistration = false,
  vkidAppId,
  vkidCallbackUrl,
  vkidScope,
  yandexProfile,
}) => {
  const { data: session, status, update } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [location, setLocation] = useState(
    () => (session?.user?.location ? session.user.location : ''),
  )
  const [registerStep, setRegisterStep] = useState('phone')
  const [phoneInput, setPhoneInput] = useState(() => formatPhoneInput(yandexProfile?.phone))
  const [confirmedPhone, setConfirmedPhone] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [passwordRepeatInput, setPasswordRepeatInput] = useState('')
  const [authError, setAuthError] = useState(null)
  const [showLoginCtaForExistingPhone, setShowLoginCtaForExistingPhone] =
    useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isClient, setIsClient] = useState(false)
  const [siteAccess, setSiteAccess] = useState(defaultSiteAccess)
  const [isSiteAccessLoading, setIsSiteAccessLoading] = useState(false)
  const [isVkIdReady, setIsVkIdReady] = useState(false)
  const [vkError, setVkError] = useState(null)
  const [hasYandexStartError, setHasYandexStartError] = useState(false)
  const [phoneVerifyCallId, setPhoneVerifyCallId] = useState(null)
  const [phoneVerifyAuthPhone, setPhoneVerifyAuthPhone] = useState(null)
  const [phoneVerifyImageUrl, setPhoneVerifyImageUrl] = useState(null)
  const [phoneVerifyStatus, setPhoneVerifyStatus] = useState('idle')
  const [smsCode, setSmsCode] = useState('')
  const [showRegisterCtaForMissingPhone, setShowRegisterCtaForMissingPhone] =
    useState(false)
  const vkIdWidgetContainerRef = useRef(null)
  const isSubmittingRef = useRef(false)
  const vkAuthInFlightRef = useRef(false)
  const handleVkAuthRef = useRef(null)
  const vkWidgetInstanceRef = useRef(null)
  const vkWidgetConfigKeyRef = useRef('')
  const phoneCheckInFlightRef = useRef(false)
  const phoneVerificationGenerationRef = useRef(0)
  const effectiveCallbackUrl = authCallbackUrl || '/cabinet'
  const ordinaryRegistrationUrl = `/cabinet/register?callbackUrl=${encodeURIComponent(effectiveCallbackUrl)}`
  const currentPath = `${pathname || ''}${
    searchParams?.toString() ? `?${searchParams.toString()}` : ''
  }`
  const flowType = authIntent === 'recovery' ? 'recovery' : 'register'
  const isRecoveryFlow = flowType === 'recovery'
  const isFlowAllowed = isRecoveryFlow
    ? siteAccess.allowSiteAuth
    : siteAccess.allowSiteRegistration
  const isVkSignInEnabled =
    !isRecoveryFlow &&
    !isYandexRegistration &&
    status === 'unauthenticated' &&
    isVkAuthVisible &&
    siteAccess.allowSiteAuth &&
    siteAccess.enableVkOneTap
  const isPhoneStep = registerStep === 'phone'
  const isVkRegisterOptionVisible =
    isPhoneStep && isVkSignInEnabled && Boolean(vkidAppId)
  const isPhoneVerificationStarted = Boolean(phoneVerifyCallId) || ['sms_pending', 'ok'].includes(phoneVerifyStatus)
  const isPhoneConfirmed = Boolean(confirmedPhone && phoneVerifyStatus === 'ok')
  const shouldLoadYandexAccess =
    !isRecoveryFlow && isYandexAuthConfigured && !isYandexRegistration
  const isYandexRegisterOptionVisible =
    shouldLoadYandexAccess &&
    isPhoneStep &&
    !isPhoneVerificationStarted &&
    status === 'unauthenticated' &&
    siteAccess.allowSiteAuth &&
    siteAccess.allowSiteRegistration &&
    siteAccess.enableYandexId === true

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    isSubmittingRef.current = isSubmitting
  }, [isSubmitting])

  useEffect(() => {
    if (session?.user?.location) {
      setLocation(session.user.location)
    }
  }, [session?.user?.location])

  const resetPhoneVerification = useCallback(() => {
    phoneVerificationGenerationRef.current += 1
    setPhoneVerifyCallId(null)
    setPhoneVerifyAuthPhone(null)
    setPhoneVerifyImageUrl(null)
    setPhoneVerifyStatus('idle')
    setSmsCode('')
    setConfirmedPhone('')
  }, [])

  const previousLocationRef = useRef(location)
  useEffect(() => {
    if (previousLocationRef.current !== location && isPhoneVerificationStarted) {
      resetPhoneVerification()
    }
    previousLocationRef.current = location
  }, [location, isPhoneVerificationStarted, resetPhoneVerification])

  useEffect(() => {
    if (!isClient || (!location && !shouldLoadYandexAccess)) {
      return undefined
    }

    let cancelled = false

    const fetchSiteAccess = async () => {
      setIsSiteAccessLoading(true)
      try {
        const response = await fetch(
          `${PUBLIC_API_BASE}/site-access?location=${encodeURIComponent(location)}`,
        )
        const json = await response.json()
        if (!cancelled && response.ok && json?.success && json?.data) {
          setSiteAccess({
            allowSiteAuth: Boolean(json.data.allowSiteAuth),
            allowSiteRegistration: Boolean(json.data.allowSiteRegistration),
            allowSmsVerification: Boolean(json.data.allowSmsVerification),
            enableVkOneTap: Boolean(json.data.enableVkOneTap),
            enableYandexId: json.data.enableYandexId === true,
          })
          return
        }
      } catch (error) {
        console.error('Failed to load site access controls on register', error)
      } finally {
        if (!cancelled) {
          setIsSiteAccessLoading(false)
        }
      }

      if (!cancelled) {
        setSiteAccess(defaultSiteAccess)
      }
    }

    fetchSiteAccess()

    return () => {
      cancelled = true
    }
  }, [isClient, location, shouldLoadYandexAccess])

  useEffect(() => {
    if (status !== 'authenticated' || !session) {
      return
    }

    const redirectTarget =
      effectiveCallbackUrl && effectiveCallbackUrl !== '/cabinet/register'
        ? effectiveCallbackUrl
        : '/cabinet'

    if (redirectTarget && redirectTarget !== currentPath) {
      router.replace(redirectTarget)
    }
  }, [currentPath, effectiveCallbackUrl, router, session, status])

  const updateSession = useCallback(() => {
    if (typeof update === 'function') {
      return update()
    }

    return Promise.resolve()
  }, [update])

  const startPhoneVerification = useCallback(
    async (digitsOnly, method = 'preferred') => {
      phoneVerificationGenerationRef.current += 1
      const response = await fetch(`${PHONE_VERIFY_API_BASE}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: digitsOnly,
          flow: flowType,
          method,
          location,
        }),
      })
      const json = await response.json()
      if (!response.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Не удалось запустить подтверждение номера.')
      }

      setPhoneVerifyCallId(json?.data?.method === 'sms' ? null : Number(json?.data?.id))
      setPhoneVerifyAuthPhone(json?.data?.auth_phone || null)
      setPhoneVerifyImageUrl(json?.data?.url_image || null)
      setPhoneVerifyStatus(json?.data?.method === 'sms' ? 'sms_pending' : 'pending')
      setSmsCode('')
      setConfirmedPhone('')
    },
    [flowType, location],
  )

  const precheckPhoneForFlow = useCallback(
    async (digitsOnly) => {
      const response = await fetch(`${PHONE_VERIFY_API_BASE}/precheck`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: digitsOnly,
          flow: flowType,
          location,
        }),
      })
      const json = await response.json()
      if (!response.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Не удалось проверить номер телефона.')
      }

      return json?.data || { allowed: true, reason: null, message: null }
    },
    [flowType, location],
  )

  const checkPhoneVerification = useCallback(
    async (digitsOnly, callId) => {
      if (!digitsOnly || !callId) return 'pending'
      if (phoneCheckInFlightRef.current) return 'pending'

      const generation = phoneVerificationGenerationRef.current
      phoneCheckInFlightRef.current = true
      try {
        const response = await fetch(`${PHONE_VERIFY_API_BASE}/check`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: digitsOnly,
            flow: flowType,
            callId,
          }),
        })
        const json = await response.json()
        if (!response.ok || !json?.success) {
          throw new Error(json?.error?.message || 'Не удалось проверить подтверждение номера.')
        }

        if (generation !== phoneVerificationGenerationRef.current) return 'pending'
        const nextStatus = String(json?.data?.status || 'pending').toLowerCase()
        setPhoneVerifyStatus(nextStatus)
        if (nextStatus === 'ok') {
          setConfirmedPhone(digitsOnly)
          setRegisterStep('password')
          setAuthError(null)
        }
        if (nextStatus === 'expired') {
          setPhoneVerifyAuthPhone(null)
          setPhoneVerifyImageUrl(null)
          setConfirmedPhone('')
          setAuthError(
            'Время подтверждения звонком истекло. Запросите SMS-код или начните заново.',
          )
        }

        return nextStatus
      } finally {
        phoneCheckInFlightRef.current = false
      }
    },
    [flowType],
  )

  const startSmsVerification = useCallback(async () => {
    phoneVerificationGenerationRef.current += 1
    const digitsOnly = normalizePhoneForSubmit(phoneInput)
    const response = await fetch(`${PHONE_VERIFY_API_BASE}/sms/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: digitsOnly, flow: flowType, location }),
    })
    const json = await response.json()
    if (!response.ok || !json?.success) {
      throw new Error(json?.error?.message || 'Не удалось отправить SMS-код.')
    }

    setPhoneVerifyStatus('sms_pending')
    setSmsCode('')
    setAuthError(null)
  }, [flowType, location, phoneInput])

  const checkSmsVerification = useCallback(async () => {
    const digitsOnly = normalizePhoneForSubmit(phoneInput)
    const response = await fetch(`${PHONE_VERIFY_API_BASE}/sms/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: digitsOnly, flow: flowType, code: smsCode }),
    })
    const json = await response.json()
    if (!response.ok || !json?.success) {
      throw new Error(json?.error?.message || 'Не удалось проверить SMS-код.')
    }

    setPhoneVerifyStatus('ok')
    setConfirmedPhone(digitsOnly)
    setRegisterStep('password')
    setAuthError(null)
  }, [flowType, phoneInput, smsCode])

  const handleVkAuth = useCallback(
    async ({ code, deviceId, codeVerifier, state, accessToken }) => {
      if (
        !code ||
        !deviceId ||
        isSubmittingRef.current ||
        vkAuthInFlightRef.current
      ) {
        return
      }
      if (!isVkSignInEnabled) {
        setVkError('Вход через VK One Tap отключён для выбранного региона.')
        return
      }

      try {
        vkAuthInFlightRef.current = true
        setAuthError(null)
        setVkError(null)
        setIsSubmitting(true)

        let absoluteCallbackUrl = effectiveCallbackUrl
        if (isClient) {
          try {
            absoluteCallbackUrl = new URL(
              effectiveCallbackUrl,
              window.location.origin,
            ).toString()
          } catch (buildUrlError) {
            console.error(
              'Не удалось сформировать callbackUrl авторизации через VK',
              buildUrlError,
            )
            absoluteCallbackUrl = `${window.location.origin}/cabinet`
          }
        }

        const result = await signIn('vk', {
          redirect: false,
          callbackUrl: absoluteCallbackUrl,
          location,
          mode: 'register',
          code,
          deviceId,
          accessToken,
          codeVerifier: codeVerifier || undefined,
          state: state || undefined,
        })

        if (result?.error) {
          throw new Error(result.error)
        }

        await updateSession()

        if (isClient) {
          const safeResultUrl = extractRelativePath(
            result?.url,
            window.location.origin,
          )
          const redirectTarget =
            safeResultUrl && safeResultUrl !== '/cabinet/register'
              ? safeResultUrl
              : '/cabinet'

          if (redirectTarget !== currentPath) {
            await router.replace(redirectTarget)
          }
        }
      } catch (error) {
        console.error('VK register auth error', error)
        setVkError(mapVkSignInError(error?.message))
      } finally {
        vkAuthInFlightRef.current = false
        setIsSubmitting(false)
      }
    },
    [
      effectiveCallbackUrl,
      isClient,
      isVkSignInEnabled,
      location,
      currentPath,
      router,
      updateSession,
    ],
  )

  useEffect(() => {
    handleVkAuthRef.current = handleVkAuth
  }, [handleVkAuth])

  const handleYandexSignIn = async () => {
    if (
      !isYandexRegisterOptionVisible ||
      isSubmittingRef.current ||
      vkAuthInFlightRef.current
    ) {
      return
    }

    isSubmittingRef.current = true
    setIsSubmitting(true)
    setHasYandexStartError(false)
    try {
      await signIn('yandex', { callbackUrl: effectiveCallbackUrl })
    } catch {
      setHasYandexStartError(true)
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  useEffect(() => {
    if (
      !isPhoneStep ||
      !phoneVerifyCallId ||
      isPhoneConfirmed ||
      ['expired', 'sms_pending'].includes(phoneVerifyStatus)
    ) {
      return undefined
    }

    const digitsOnly = normalizePhoneForSubmit(phoneInput)
    if (!digitsOnly || digitsOnly.length < 11) {
      return undefined
    }

    const intervalId = setInterval(() => {
      checkPhoneVerification(digitsOnly, phoneVerifyCallId).catch((error) => {
        console.error('Phone verify polling error', error)
      })
    }, 3000)

    return () => {
      clearInterval(intervalId)
    }
  }, [
    checkPhoneVerification,
    isPhoneConfirmed,
    isPhoneStep,
    phoneInput,
    phoneVerifyCallId,
    phoneVerifyStatus,
  ])

  const handleRegister = useCallback(
    async (event) => {
      event.preventDefault()
      if (isSubmitting) return
      if (!isFlowAllowed) {
        setAuthError(
          isRecoveryFlow
            ? 'Восстановление пароля в этом регионе временно недоступно.'
            : 'Регистрация в этом регионе временно отключена.',
        )
        return
      }

      if (!isRecoveryFlow && !location) {
        setAuthError('Выберите город, в котором хотите зарегистрироваться.')
        return
      }

      const digitsOnly = normalizePhoneForSubmit(phoneInput)
      if (!digitsOnly || digitsOnly.length < 11) {
        setAuthError('Введите корректный номер телефона.')
        return
      }

      if (registerStep === 'phone') {
        setAuthError(null)
        setVkError(null)
        setShowLoginCtaForExistingPhone(false)
        setShowRegisterCtaForMissingPhone(false)

        if (isPhoneConfirmed && confirmedPhone === digitsOnly) {
          setRegisterStep('password')
          return
        }

        if (!isPhoneVerificationStarted) {
          setIsSubmitting(true)
          try {
            const precheck = await precheckPhoneForFlow(digitsOnly)
            if (precheck?.allowed === false) {
              setAuthError(precheck.message || 'Проверка номера не пройдена.')
              setShowLoginCtaForExistingPhone(
                precheck.reason === 'already_registered',
              )
              setShowRegisterCtaForMissingPhone(precheck.reason === 'not_found')
              return
            }
            await startPhoneVerification(digitsOnly)
          } catch (error) {
            setAuthError(error?.message || 'Не удалось запустить подтверждение номера.')
          } finally {
            setIsSubmitting(false)
          }
          return
        }

        if (phoneVerifyStatus === 'sms_pending') {
          if (!/^\d{4}$/.test(smsCode)) {
            setAuthError('Введите четырёхзначный код из SMS.')
            return
          }
          setIsSubmitting(true)
          try {
            await checkSmsVerification()
          } catch (error) {
            setAuthError(error?.message || 'Не удалось проверить SMS-код.')
          } finally {
            setIsSubmitting(false)
          }
          return
        }

        setIsSubmitting(true)
        try {
          const statusValue = await checkPhoneVerification(digitsOnly, phoneVerifyCallId)
          if (statusValue !== 'ok') {
            setAuthError('Номер еще не подтвержден. Подтвердите звонок и попробуйте снова.')
          }
        } catch (error) {
          setAuthError(
            error?.message || 'Не удалось проверить подтверждение номера.',
          )
        } finally {
          setIsSubmitting(false)
        }
        return
      }

      if (!isPhoneConfirmed || confirmedPhone !== digitsOnly) {
        setAuthError('Сначала подтвердите номер телефона на шаге 1.')
        setRegisterStep('phone')
        return
      }

      if (!passwordInput || passwordInput.length < 8) {
        setAuthError('Пароль должен содержать минимум 8 символов.')
        return
      }
      if (passwordInput !== passwordRepeatInput) {
        setAuthError('Пароли не совпадают.')
        return
      }

      setAuthError(null)
      setIsSubmitting(true)

      try {
        const response = await fetch(`${PHONE_VERIFY_API_BASE}/finalize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: confirmedPhone,
            password: passwordInput,
            flow: flowType,
            location,
            ...(yandexProfile ? { useYandexProfile: true } : {}),
          }),
        })
        const json = await response.json()

        if (!response.ok || json?.success === false) {
          throw new Error(
            json?.error?.message ||
              json?.error ||
              'Не удалось завершить регистрацию.',
          )
        }

        let absoluteCallbackUrl = effectiveCallbackUrl
        if (isClient) {
          try {
            absoluteCallbackUrl = new URL(
              effectiveCallbackUrl,
              window.location.origin,
            ).toString()
          } catch (buildUrlError) {
            console.error('Не удалось сформировать callbackUrl', buildUrlError)
            absoluteCallbackUrl = `${window.location.origin}/cabinet`
          }
        }

        const signInResult = await signIn('password', {
          redirect: false,
          callbackUrl: absoluteCallbackUrl,
          data: JSON.stringify({
            phone: confirmedPhone,
            password: passwordInput,
          }),
          location,
        })

        if (signInResult?.error) {
          throw new Error(signInResult.error)
        }

        await updateSession()

        if (isClient) {
          const safeResultUrl = extractRelativePath(
            signInResult?.url,
            window.location.origin,
          )
          const redirectTarget =
            safeResultUrl && safeResultUrl !== '/cabinet/register'
              ? safeResultUrl
              : '/cabinet'

          if (redirectTarget !== currentPath) {
            await router.replace(redirectTarget)
          }
        }
      } catch (error) {
        console.error('Register error', error)
        setAuthError(error?.message || 'Не удалось завершить регистрацию.')
      } finally {
        setIsSubmitting(false)
      }
    },
    [
      effectiveCallbackUrl,
      flowType,
      isFlowAllowed,
      isClient,
      isRecoveryFlow,
      isSubmitting,
      location,
      confirmedPhone,
      checkSmsVerification,
      checkPhoneVerification,
      isPhoneConfirmed,
      passwordInput,
      passwordRepeatInput,
      phoneVerifyCallId,
      isPhoneVerificationStarted,
      registerStep,
      phoneInput,
      phoneVerifyStatus,
      precheckPhoneForFlow,
      currentPath,
      router,
      startPhoneVerification,
      smsCode,
      updateSession,
      yandexProfile,
    ],
  )

  useEffect(() => {
    if (
      !isClient ||
      !isVkSignInEnabled ||
      !Number.isFinite(vkidAppId) ||
      !vkIdWidgetContainerRef.current
    ) {
      return undefined
    }

    const container = vkIdWidgetContainerRef.current
    const configKey = [
      vkidAppId,
      vkidCallbackUrl || '',
      vkidScope || '',
      location || '',
      Number(isVkSignInEnabled),
    ].join('|')

    if (vkWidgetConfigKeyRef.current === configKey && vkWidgetInstanceRef.current) {
      return undefined
    }
    vkWidgetConfigKeyRef.current = configKey

    let isMounted = true
    let loadGraceTimeoutId = null

    const init = async () => {
      const loaded = await loadVkSdk()
      if (!loaded || !isMounted || !container) {
        if (isMounted) {
          setVkError('VK One Tap SDK недоступен. Проверьте подключение.')
        }
        return
      }

      const VKID = window.VKIDSDK

      try {
        VKID.Config.init({
          app: vkidAppId,
          redirectUrl: resolveVkIdCallbackUrl(vkidCallbackUrl),
          responseMode: VKID.ConfigResponseMode.Callback,
          source: VKID.ConfigSource.LOWCODE,
          scope: vkidScope,
        })
      } catch {
        // возможно уже инициализирован
      }

      try {
        const oneTap = new VKID.OneTap()
        vkWidgetInstanceRef.current = oneTap
        setIsVkIdReady(false)
        setVkError(null)
        oneTap
          .render({
            container,
            showAlternativeLogin: true,
          })
          .on(VKID.WidgetEvents.ERROR, (error) => {
            if (!isMounted) return
            const vkWidgetErrorCode = error?.code ?? error?.type ?? null
            const vkWidgetErrorText =
              error?.text ||
              error?.message ||
              error?.details?.error_description ||
              error?.details?.error ||
              null

            if (
              isVkWidgetLoadTimeout(vkWidgetErrorCode, vkWidgetErrorText)
            ) {
              // SDK считает загрузку дольше 5 секунд ошибкой, хотя iframe может
              // успешно догрузиться позже. Даём ему дополнительное время и не
              // показываем пользователю техническую ошибку как фатальную.
              setIsVkIdReady(false)
              if (loadGraceTimeoutId) {
                window.clearTimeout(loadGraceTimeoutId)
              }
              loadGraceTimeoutId = window.setTimeout(() => {
                if (!isMounted) return
                setVkError(
                  'VK ID не удалось загрузить. Продолжите регистрацию по номеру телефона или обновите страницу.',
                )
              }, VK_WIDGET_LOAD_GRACE_MS)
              return
            }

            setVkError(
              vkWidgetErrorText && vkWidgetErrorCode !== null
                ? `Ошибка виджета VK ID (${vkWidgetErrorCode}): ${vkWidgetErrorText}.`
                : vkWidgetErrorText
                  ? `Ошибка виджета VK ID: ${vkWidgetErrorText}.`
                  : vkWidgetErrorCode !== null
                    ? `Ошибка виджета VK ID (${vkWidgetErrorCode}).`
                    : 'Ошибка виджета VK ID.',
            )
          })
          .on(VKID.WidgetEvents.LOAD, () => {
            if (!isMounted) return
            if (loadGraceTimeoutId) {
              window.clearTimeout(loadGraceTimeoutId)
              loadGraceTimeoutId = null
            }
            setVkError(null)
            setIsVkIdReady(true)
          })
          .on(VKID.OneTapInternalEvents.LOGIN_SUCCESS, async (payload) => {
            if (!isMounted) return

            const code = payload?.code
            const deviceId = payload?.device_id
            const codeVerifier =
              payload?.code_verifier || payload?.codeVerifier || payload?.verifier
            const state = payload?.state || null

            if (!code || !deviceId) {
              setVkError('VK ID не вернул код авторизации.')
              return
            }

            try {
              let accessToken = null
              if (!codeVerifier && VKID?.Auth?.exchangeCode) {
                const exchangeResult = await VKID.Auth.exchangeCode(code, deviceId)
                accessToken = exchangeResult?.access_token || null
              }

              await handleVkAuthRef.current?.({
                code,
                deviceId,
                accessToken,
                codeVerifier: codeVerifier || null,
                state: state || null,
              })
            } catch (error) {
              console.error('VK OneTap register auth error', error)
              setVkError(
                'VK ID временно недоступен. Попробуйте позже или зарегистрируйтесь по номеру телефона.',
              )
            }
          })
      } catch (widgetInitError) {
        console.error('VK register widget init error', widgetInitError)
        setVkError(
          'Не удалось инициализировать VK ID. Попробуйте позже или зарегистрируйтесь по номеру телефона.',
        )
        return
      }

    }

    init()

    return () => {
      isMounted = false
      if (loadGraceTimeoutId) {
        window.clearTimeout(loadGraceTimeoutId)
      }
      setIsVkIdReady(false)
      vkWidgetInstanceRef.current = null
      if (container) container.innerHTML = ''
    }
  }, [
    isClient,
    isVkSignInEnabled,
    location,
    vkidAppId,
    vkidCallbackUrl,
    vkidScope,
  ])

  if (isYandexRegistration && !yandexProfile) {
    return (
      <AuthSplitLayout
        variant="neon"
        showLabel={false}
        hideIntroOnMobile
        title="Регистрация в ActQuest"
        description="Создайте аккаунт, чтобы участвовать в городских квестах."
        stepTexts={[]}
      >
        <h2 className="text-center text-2xl font-semibold text-white">Регистрация</h2>
        <NoticeBanner className="mt-6" tone="warning" variant="neon">
          Срок действия данных из Яндекс ID истёк. Начните регистрацию заново.
        </NoticeBanner>
        <Link
          href={ordinaryRegistrationUrl}
          className="mt-4 inline-flex text-sm font-semibold text-[#8fdcff] hover:underline"
        >
          Вернуться к регистрации
        </Link>
      </AuthSplitLayout>
    )
  }

  const PhoneFormGroup = isRecoveryFlow ? Fragment : AuthProviderGroup
  const phoneFormGroupProps = isRecoveryFlow
    ? {}
    : yandexProfile
      ? { variant: 'yandex', legend: 'Зарегистрироваться через Яндекс ID' }
      : { variant: 'phone', legend: 'Зарегистрироваться по номеру телефона' }

  return (
    <>
<AuthSplitLayout
        variant="neon"
        showLabel={false}
        hideIntroOnMobile
        title={
          isRecoveryFlow
            ? 'Восстановите пароль и вернитесь в личный кабинет'
            : 'Создайте аккаунт и начните участие в городских квестах'
        }
        description={
          isRecoveryFlow
            ? 'Восстановление состоит из двух шагов: подтвердите номер телефона и задайте новый пароль.'
            : 'Подтвердите номер телефона и задайте пароль для входа в кабинет.'
        }
        stepTexts={[
          isRecoveryFlow
            ? 'Регион будет определен автоматически.'
            : 'Выберите регион, в котором хотите играть.',
          isRecoveryFlow
            ? 'Введите номер телефона, привязанный к вашему аккаунту.'
            : 'Подтвердите номер телефона.',
          isRecoveryFlow
            ? 'Придумайте новый пароль и продолжите вход.'
            : 'Задайте пароль и переходите в личный кабинет.',
        ]}
      >
        <h2 className="text-2xl font-semibold text-center text-white">
          {isRecoveryFlow ? 'Восстановление пароля' : 'Регистрация'}
        </h2>
        <p className="mt-2 text-sm text-center text-slate-400">
          {isPhoneStep
            ? isRecoveryFlow
              ? 'Шаг 1: подтвердите номер телефона, который привязан к вашему аккаунту.'
              : yandexProfile
                ? 'Шаг 1: выберите город и подтвердите номер из Яндекс ID.'
                : 'Шаг 1: выберите город и способ регистрации.'
            : isRecoveryFlow
              ? 'Шаг 2: придумайте новый пароль для входа.'
              : 'Шаг 2: придумайте пароль для входа по номеру телефона.'}
        </p>

        <div className="mt-6 space-y-4">
          {!isRecoveryFlow ? (
            <AuthLocationSelect
              location={location}
              onChange={(event) => setLocation(event.target.value)}
              disabled={isSubmitting || isSiteAccessLoading}
              variant="neon"
              availableLocations={availableLocations}
              allowEmpty
              emptyLabel="Выберите город"
            />
          ) : null}

          {!isFlowAllowed ? (
            <NoticeBanner tone="warning" variant="neon">
              {isRecoveryFlow
                ? 'Восстановление пароля временно отключено, ведутся работы.'
                : 'Регистрация временно отключена, ведутся работы.'}
            </NoticeBanner>
          ) : null}

          {isSiteAccessLoading ? (
            <NoticeBanner className="text-xs" centered variant="neon">
              Загружаем настройки доступа...
            </NoticeBanner>
          ) : null}

          <div className="flex flex-col items-center gap-4">
            {isVkRegisterOptionVisible ? (
              <AuthProviderGroup variant="vk" legend="Зарегистрироваться через ВКонтакте">
                <div ref={vkIdWidgetContainerRef} className="w-full" />
                {!isVkIdReady ? (
                  <div className="flex items-center justify-center h-6 mt-2 text-xs text-slate-500">
                    Загрузка VK One Tap...
                  </div>
                ) : null}
              </AuthProviderGroup>
            ) : null}

            {isYandexRegisterOptionVisible ? (
              <AuthProviderGroup variant="yandex" legend="Зарегистрироваться через Яндекс ID">
                <YandexAuthButton
                  onClick={handleYandexSignIn}
                  disabled={isSubmitting || isSiteAccessLoading}
                >
                  Продолжить с Яндекс ID
                </YandexAuthButton>
              </AuthProviderGroup>
            ) : null}

            {hasYandexStartError ? (
              <NoticeBanner tone="error" variant="neon">
                <div role="alert">
                  Не удалось продолжить с Яндекс ID. Попробуйте ещё раз или зарегистрируйтесь по телефону.
                </div>
              </NoticeBanner>
            ) : null}

            {isRecoveryFlow ? (
              <div className="w-full text-center text-xs font-semibold uppercase tracking-[0.12em] text-[#9fd9ff]">
                {isPhoneStep
                  ? 'продолжите по номеру телефона'
                  : 'создайте пароль для входа по номеру телефона'}
              </div>
            ) : null}

            <PhoneFormGroup {...phoneFormGroupProps}>
              {yandexProfile ? (
                <div className="mb-3 space-y-2">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3">
                    <img
                      src={getUserAvatarSrc(yandexProfile)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="size-11 shrink-0 rounded-full border border-slate-700 object-cover"
                    />
                    <div className="min-w-0 break-words text-sm font-semibold text-white">
                      {yandexProfile.name || 'Аккаунт Яндекс ID'}
                    </div>
                  </div>
                  <Link
                    href={ordinaryRegistrationUrl}
                    className="inline-flex text-sm font-semibold text-[#8fdcff] hover:underline"
                  >
                    Зарегистрироваться с другим номером
                  </Link>
                </div>
              ) : null}
              <form
                className={isRecoveryFlow
                  ? 'w-full p-4 space-y-3 border rounded-xl border-[#00D1FF]/30 bg-[#090018]/70'
                  : 'w-full space-y-3'}
                onSubmit={handleRegister}
              >
              <label htmlFor="cabinet-register-phone" className="block text-sm font-semibold text-[#bfeeff]">
                Телефон
              </label>
                <input
                  id="cabinet-register-phone"
                  type="tel"
                value={phoneInput}
                  readOnly={Boolean(yandexProfile)}
                onChange={(event) =>
                  setPhoneInput(formatPhoneInput(event.target.value))
                }
                placeholder="+7 900 000-00-00"
                autoComplete="tel"
                disabled={
                  isSubmitting ||
                  !isFlowAllowed ||
                  !isPhoneStep ||
                  isPhoneVerificationStarted
                }
                className="w-full px-4 py-3 text-sm text-white border rounded-xl border-[#00D1FF]/35 bg-[#080017]/80 focus:border-[#00D1FF] focus:outline-none"
              />

              {isPhoneStep && isPhoneVerificationStarted ? (
                <div className="p-3 text-xs border rounded-xl border-[#00D1FF]/25 bg-[#050012]/70 text-[#bfeeff] space-y-2">
                  {phoneVerifyStatus === 'sms_pending' ? (
                    <>
                      <div>Введите четырёхзначный код, отправленный по SMS:</div>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={4}
                        value={smsCode}
                        onChange={(event) =>
                          setSmsCode(event.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="0000"
                        className="w-full px-4 py-3 text-center text-lg tracking-[0.35em] text-white border rounded-xl border-[#00D1FF]/35 bg-[#080017]/80 focus:border-[#00D1FF] focus:outline-none"
                      />
                    </>
                  ) : (
                    <div>
                      Позвоните по номеру телефона ниже для подтверждения номера.
                    </div>
                  )}
                  {phoneVerifyStatus !== 'sms_pending' && phoneVerifyAuthPhone ? (
                    <div className="flex flex-col items-center">
                      {(() => {
                        const rawPhone = String(phoneVerifyAuthPhone || '')
                          .replace(/[^\d+]/g, '')
                        const normalizedDisplayPhone = rawPhone.startsWith('+')
                          ? rawPhone
                          : `+${rawPhone.replace(/^\++/, '')}`
                        const telPhone = normalizedDisplayPhone.replace(/\s+/g, '')

                        return (
                          <>
                      <p className="mb-1 text-center">Номер для звонка:</p>
                      <a
                        href={`tel:${telPhone}`}
                        className="inline-flex cursor-pointer items-center rounded-lg border border-[#00D1FF]/45 bg-[#00D1FF]/10 px-3 py-1.5 text-lg font-semibold tracking-[0.02em] text-[#baf3ff] transition hover:bg-[#00D1FF]/20"
                      >
                        {normalizedDisplayPhone}
                      </a>
                      <p className="mt-2 text-[11px] uppercase tracking-[0.1em] text-[#9fd9ff] md:hidden">
                        Нажми на телефон для звонка
                      </p>
                      <p className="mt-1 text-center text-[11px] uppercase tracking-[0.1em] text-[#baf3ff]">
                        Звонок бесплатный
                      </p>
                          </>
                        )
                      })()}
                    </div>
                  ) : null}
                  {phoneVerifyStatus !== 'sms_pending' && phoneVerifyImageUrl ? (
                    <div className="hidden flex-col items-center justify-center gap-2 md:flex">
                      <img
                        src={phoneVerifyImageUrl}
                        alt="QR для подтверждения звонка"
                        className="w-40 h-40 rounded-lg border border-[#00D1FF]/35"
                      />
                      <p className="max-w-[220px] text-center text-[11px] uppercase tracking-[0.1em] text-[#9fd9ff]">
                        Отсканируйте QR-код телефоном, для быстрого набора
                        номера
                      </p>
                    </div>
                  ) : null}
                  {phoneVerifyStatus !== 'sms_pending' ? (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={async () => {
                        setIsSubmitting(true)
                        try {
                          await startSmsVerification()
                        } catch (error) {
                          setAuthError(
                            error?.message || 'Не удалось отправить SMS-код.',
                          )
                        } finally {
                          setIsSubmitting(false)
                        }
                      }}
                      className="w-full cursor-pointer rounded-lg border border-[#7A00FF]/45 px-3 py-2 font-semibold text-[#d9c8ff] hover:bg-[#7A00FF]/12 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Получить код по SMS
                    </button>
                  ) : null}
                </div>
              ) : null}

              {isPhoneStep && (phoneVerifyStatus === 'sms_pending' || authError) ? (
                <button type="button" disabled={isSubmitting} className="w-full cursor-pointer rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-[#bfeeff] disabled:opacity-60"
                  onClick={async () => {
                    setIsSubmitting(true)
                    try { await startPhoneVerification(normalizePhoneForSubmit(phoneInput), 'call'); setAuthError(null) }
                    catch (error) { setAuthError(error.message) }
                    finally { setIsSubmitting(false) }
                  }}>Подтвердить звонком</button>
              ) : null}
              {isPhoneStep && phoneVerifyStatus === 'sms_pending' ? (
                <button type="button" disabled={isSubmitting} className="w-full cursor-pointer px-3 py-2 text-sm text-[#bfeeff] disabled:opacity-60"
                  onClick={async () => {
                    setIsSubmitting(true)
                    try { await startSmsVerification() }
                    catch (error) { setAuthError(error.message) }
                    finally { setIsSubmitting(false) }
                  }}>Отправить SMS-код повторно (через минуту)</button>
              ) : null}

              {!isPhoneStep ? (
                <>
                  <label className="block text-sm font-semibold text-[#bfeeff]">
                    Пароль
                  </label>
                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(event) => setPasswordInput(event.target.value)}
                    placeholder="Пароль (минимум 8 символов)"
                    autoComplete="new-password"
                    disabled={isSubmitting || !isFlowAllowed}
                    className="w-full px-4 py-3 text-sm text-white border rounded-xl border-[#00D1FF]/35 bg-[#080017]/80 focus:border-[#00D1FF] focus:outline-none"
                  />

                  <label className="block text-sm font-semibold text-[#bfeeff]">
                    Повторите пароль
                  </label>
                  <input
                    type="password"
                    value={passwordRepeatInput}
                    onChange={(event) => setPasswordRepeatInput(event.target.value)}
                    placeholder="Повторите пароль"
                    autoComplete="new-password"
                    disabled={isSubmitting || !isFlowAllowed}
                    className="w-full px-4 py-3 text-sm text-white border rounded-xl border-[#00D1FF]/35 bg-[#080017]/80 focus:border-[#00D1FF] focus:outline-none"
                  />
                </>
              ) : null}

              <button
                type="submit"
                disabled={
                  isSubmitting || !isFlowAllowed || (!isRecoveryFlow && !location)
                }
                className="w-full cursor-pointer px-4 py-3 text-sm font-semibold transition border rounded-xl border-[#00D1FF]/50 bg-[#00D1FF]/12 text-[#baf3ff] hover:bg-[#00D1FF]/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? isRecoveryFlow
                    ? 'Обновление пароля...'
                    : 'Регистрация...'
                  : isPhoneStep
                    ? isPhoneVerificationStarted
                      ? phoneVerifyStatus === 'sms_pending'
                        ? 'Подтвердить SMS-код'
                        : 'Проверить подтверждение'
                      : 'Подтвердить номер'
                    : isRecoveryFlow
                      ? 'Сохранить новый пароль'
                      : 'Завершить регистрацию'}
              </button>

              {!isPhoneStep ? (
                <button
                  type="button"
                  onClick={() => {
                    setRegisterStep('phone')
                    setPasswordInput('')
                    setPasswordRepeatInput('')
                    setAuthError(null)
                    setShowLoginCtaForExistingPhone(false)
                    setShowRegisterCtaForMissingPhone(false)
                    resetPhoneVerification()
                  }}
                  disabled={isSubmitting}
                  className="w-full cursor-pointer px-4 py-3 text-sm font-semibold border rounded-xl border-[#7A00FF]/45 text-[#d9c8ff] hover:bg-[#7A00FF]/12 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {yandexProfile ? 'Начать подтверждение заново' : 'Изменить номер телефона'}
                </button>
              ) : null}
              {isPhoneStep && isPhoneVerificationStarted ? (
                <button
                  type="button"
                  onClick={resetPhoneVerification}
                  disabled={isSubmitting}
                  className="w-full cursor-pointer px-4 py-3 text-sm font-semibold border rounded-xl border-[#7A00FF]/45 text-[#d9c8ff] hover:bg-[#7A00FF]/12 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {yandexProfile ? 'Начать подтверждение заново' : 'Изменить номер телефона'}
                </button>
              ) : null}
              </form>
            </PhoneFormGroup>

            <div className="w-full text-sm text-center text-slate-400">
              {isRecoveryFlow ? 'Вспомнили пароль?' : 'Уже есть аккаунт?'}{' '}
              <Link
                href={`/cabinet/login?callbackUrl=${encodeURIComponent(effectiveCallbackUrl)}`}
                className="font-semibold text-[#8fdcff] hover:underline"
              >
                Войти
              </Link>
            </div>
            <div className="w-full text-sm text-center">
              <Link
                href="/"
                className="font-semibold text-[#8fdcff] hover:underline"
              >
                Перейти на главную страницу
              </Link>
            </div>

            {authError ? (
              <NoticeBanner tone="error" variant="neon">
                <div className="space-y-2">
                  <div>{authError}</div>
                  {showLoginCtaForExistingPhone ? (
                    <Link
                      href={`/cabinet/login?callbackUrl=${encodeURIComponent(effectiveCallbackUrl)}`}
                      className="inline-flex cursor-pointer items-center justify-center px-3 py-2 text-xs font-semibold border rounded-lg border-[#ff4d6d]/45 text-[#ffd4de] hover:bg-[#ff4d6d]/20"
                    >
                      Перейти ко входу
                    </Link>
                  ) : null}
                  {showRegisterCtaForMissingPhone ? (
                    <Link
                      href={ordinaryRegistrationUrl}
                      className="inline-flex cursor-pointer items-center justify-center px-3 py-2 text-xs font-semibold border rounded-lg border-[#ff4d6d]/45 text-[#ffd4de] hover:bg-[#ff4d6d]/20"
                    >
                      Перейти к регистрации
                    </Link>
                  ) : null}
                </div>
              </NoticeBanner>
            ) : null}
            {vkError ? (
              <NoticeBanner tone="error" variant="neon">{vkError}</NoticeBanner>
            ) : null}
          </div>
        </div>
      </AuthSplitLayout>
    </>
  )
}

CabinetRegisterPage.propTypes = {
  authCallbackUrl: PropTypes.string,
  authIntent: PropTypes.oneOf(['register', 'recovery']),
  isVkAuthVisible: PropTypes.bool,
  isYandexAuthConfigured: PropTypes.bool,
  isYandexRegistration: PropTypes.bool,
  vkidAppId: PropTypes.number,
  vkidCallbackUrl: PropTypes.string,
  vkidScope: PropTypes.string,
  yandexProfile: PropTypes.shape({
    phone: PropTypes.number.isRequired,
    name: PropTypes.string,
    photoUrl: PropTypes.string,
  }),
}

export default CabinetRegisterPage

