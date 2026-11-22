import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import normalizeAuthPhone from '@helpers/normalizeAuthPhone'
import {
  createPasswordHash,
  validatePassword,
  verifyPasswordHash,
} from '@helpers/passwordHash'
import resolveSessionUserFilter from '@helpers/resolveSessionUserFilter'
import { authOptions } from '@server/auth/authOptions'
import dbConnectGlobal from '@utils/dbConnectGlobal'

const errorJson = (status, type, message) =>
  NextResponse.json({ success: false, error: { type, message } }, { status })

export async function POST(request) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return errorJson(401, 'auth', 'Войдите в аккаунт, чтобы изменить пароль.')
  }
  if (session.user.isDeveloperImpersonating || session.user.isTestAuth) {
    return errorJson(403, 'forbidden', 'Смена пароля недоступна в этом сеансе.')
  }

  const userFilter = resolveSessionUserFilter(session.user)
  if (!userFilter) {
    return errorJson(400, 'auth', 'Не удалось определить пользователя.')
  }

  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    return errorJson(415, 'content_type', 'Ожидаются данные в формате JSON.')
  }

  const body = await request.json().catch(() => null)
  const currentPassword = body?.currentPassword
  const newPassword = body?.newPassword
  if (typeof currentPassword !== 'string' || !currentPassword) {
    return errorJson(400, 'current_password', 'Введите текущий пароль.')
  }
  if (!validatePassword(newPassword)) {
    return errorJson(400, 'new_password', 'Пароль должен содержать минимум 8 символов.')
  }
  if (newPassword === currentPassword) {
    return errorJson(400, 'new_password', 'Новый пароль должен отличаться от текущего.')
  }

  try {
    const db = await dbConnectGlobal()
    if (!db) {
      return errorJson(503, 'database', 'Не удалось подключиться к базе. Попробуйте позже.')
    }

    const Users = db.model('Users')
    const user = await Users.findOne(userFilter).select({ phone: 1, passwordHash: 1 }).lean()
    if (!user) {
      return errorJson(404, 'not_found', 'Пользователь не найден.')
    }
    if (!normalizeAuthPhone(user.phone) || !user.passwordHash) {
      return errorJson(409, 'password_not_set', 'Для этого аккаунта недоступна смена пароля.')
    }
    if (!verifyPasswordHash(currentPassword, user.passwordHash)) {
      return errorJson(400, 'current_password', 'Неверный текущий пароль.')
    }

    // Сохраняем пароль, только если его хеш не изменился после проверки.
    const result = await Users.updateOne(
      { _id: user._id, passwordHash: user.passwordHash },
      { $set: { passwordHash: createPasswordHash(newPassword) } },
    )
    if (result.matchedCount === 0) {
      return errorJson(409, 'password_changed', 'Пароль уже изменился. Введите актуальный пароль и повторите попытку.')
    }

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error) {
    console.error('Ошибка смены пароля в профиле', { name: error?.name, code: error?.code })
    return errorJson(500, 'unknown', 'Не удалось изменить пароль. Попробуйте позже.')
  }
}
