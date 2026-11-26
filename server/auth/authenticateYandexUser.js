import normalizeAuthPhone from '@helpers/normalizeAuthPhone'
import resolveUserCityKey from '@helpers/resolveUserCityKey'
import { getSiteAccessControlsByLocation } from '@helpers/siteAccessControls'
import dbConnectGlobal from '@utils/dbConnectGlobal'

const userFields =
  '+yandexId telegramId vkId phone role name username photoUrl languageCode isPremium currentLocation accountLocation'
const yandexIndexes = new WeakMap()

function ensureYandexIdIndex(collection) {
  if (!yandexIndexes.has(collection)) {
    yandexIndexes.set(
      collection,
      collection
        .createIndex(
          { yandexId: 1 },
          {
            name: 'uniq_users_yandex_id',
            unique: true,
            partialFilterExpression: { yandexId: { $type: 'string' } },
          },
        )
        .catch((error) => {
          yandexIndexes.delete(collection)
          throw error
        }),
    )
  }

  return yandexIndexes.get(collection)
}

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
  if (matches.length === 0) return { error: 'YANDEX_ACCOUNT_NOT_FOUND' }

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
      if (error?.code === 11000 && error.keyPattern?.yandexId === 1) {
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
