import normalizeAuthPhone from '@helpers/normalizeAuthPhone'
import resolveUserCityKey from '@helpers/resolveUserCityKey'
import { getSiteAccessControlsByLocation } from '@helpers/siteAccessControls'
import dbConnectGlobal from '@utils/dbConnectGlobal'
import ensureYandexIdIndex, { isDuplicateYandexId } from '@server/auth/ensureYandexIdIndex'

const userFields =
  '+yandexId telegramId vkId phone role name username photoUrl languageCode isPremium currentLocation accountLocation'

export default async function authenticateYandexUser(profile) {
  const controls = await getSiteAccessControlsByLocation(null)
  if (!controls.allowSiteAuth || !controls.enableYandexId) {
    return { error: 'YANDEX_AUTH_DISABLED' }
  }

  const yandexId = profile.id
  const phone = normalizeAuthPhone(profile.phone)
  if (phone === null) return { error: 'YANDEX_PHONE_REQUIRED' }

  const db = await dbConnectGlobal()
  if (!db) return { error: 'YANDEX_AUTH_FAILED' }

  const Users = db.model('Users')
  const matches = await Users.find({ phone }).select(userFields).limit(2).lean()
  if (matches.length === 0) {
    if (await Users.exists({ yandexId })) return { error: 'YANDEX_ACCOUNT_CONFLICT' }
    return {
      error: 'YANDEX_ACCOUNT_NOT_FOUND',
      registrationProfile: controls.allowSiteRegistration ? { ...profile, phone } : null,
    }
  }

  let [user] = matches
  if (matches.length > 1 || (user.yandexId && user.yandexId !== yandexId)) {
    return { error: 'YANDEX_ACCOUNT_CONFLICT' }
  }

  if (user.yandexId !== yandexId) {
    await ensureYandexIdIndex(Users.collection)

    try {
      user = await Users.findOneAndUpdate(
        { _id: user._id, phone, yandexId: { $in: [null, yandexId] } },
        { $set: { yandexId } },
        { returnDocument: 'after' },
      ).select(userFields).lean()
    } catch (error) {
      if (isDuplicateYandexId(error)) {
        return { error: 'YANDEX_ACCOUNT_CONFLICT' }
      }
      throw error
    }

    if (!user) return { error: 'YANDEX_ACCOUNT_CONFLICT' }
  }

  const id = String(user._id)
  return {
    user: {
      id,
      globalUserId: id,
      telegramId: user.telegramId,
      vkId: user.vkId,
      phone: user.phone,
      role: user.role,
      name: user.name,
      username: user.username,
      photoUrl: user.photoUrl,
      languageCode: user.languageCode,
      isPremium: user.isPremium,
      location: resolveUserCityKey(user),
      authMethod: 'yandex',
    },
  }
}
