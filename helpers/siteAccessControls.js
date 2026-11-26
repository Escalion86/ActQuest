import dbConnectGlobal from '@utils/dbConnectGlobal'

export const SITE_ACCESS_DEFAULTS = {
  phoneVerificationPrimaryMethod: 'call',
  allowSiteAuth: true,
  allowSiteRegistration: true,
  allowSmsVerification: true,
  enableVkOneTap: true,
  enableYandexId: false,
}

const toBooleanOrDefault = (value, fallback) => {
  if (typeof value === 'boolean') return value
  return fallback
}

export const normalizeSiteAccessControls = (doc = null) => ({
  phoneVerificationPrimaryMethod: doc?.phoneVerificationPrimaryMethod === 'sms' ? 'sms' : 'call',
  allowSiteAuth: toBooleanOrDefault(
    doc?.allowSiteAuth,
    SITE_ACCESS_DEFAULTS.allowSiteAuth,
  ),
  allowSiteRegistration: toBooleanOrDefault(
    doc?.allowSiteRegistration,
    SITE_ACCESS_DEFAULTS.allowSiteRegistration,
  ),
  allowSmsVerification: toBooleanOrDefault(
    doc?.allowSmsVerification,
    SITE_ACCESS_DEFAULTS.allowSmsVerification,
  ),
  enableVkOneTap: toBooleanOrDefault(
    doc?.enableVkOneTap,
    SITE_ACCESS_DEFAULTS.enableVkOneTap,
  ),
  enableYandexId: doc?.enableYandexId === true,
})

export const getSiteAccessControlsByLocation = async (location) => {
  void location

  try {
    const db = await dbConnectGlobal()
    if (!db) return SITE_ACCESS_DEFAULTS

    const settings = await db
      .model('SiteSettings')
      .findOne({})
      .select({
        phoneVerificationPrimaryMethod: 1,
        allowSiteAuth: 1,
        allowSiteRegistration: 1,
        allowSmsVerification: 1,
        enableVkOneTap: 1,
        enableYandexId: 1,
      })
      .lean()

    return normalizeSiteAccessControls(settings)
  } catch (error) {
    console.error('Failed to load site access controls', error)
    return SITE_ACCESS_DEFAULTS
  }
}
