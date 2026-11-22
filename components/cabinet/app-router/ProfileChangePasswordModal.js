import { useEffect, useRef, useState } from 'react'
import PropTypes from 'prop-types'

import CabinetInputField from '@components/cabinet/CabinetInputField'
import Modal from '@components/Modal'
import NoticeBanner from '@components/NoticeBanner'
import requestApiJson from '@helpers/requestApiJson'

const FORM_ID = 'profile-change-password-form'
const DEFAULT_ERROR = 'Не удалось изменить пароль. Попробуйте ещё раз.'

const ProfileChangePasswordModal = ({ onClose, onSuccess }) => {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeatedPassword, setRepeatedPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const formRef = useRef(null)

  useEffect(() => {
    formRef.current?.elements.namedItem('currentPassword')?.focus()
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isSubmitting) {
      return
    }
    if (!currentPassword) {
      setError('Введите текущий пароль.')
      return
    }
    if (newPassword.length < 8) {
      setError('Новый пароль должен содержать минимум 8 символов.')
      return
    }
    if (newPassword === currentPassword) {
      setError('Новый пароль должен отличаться от текущего.')
      return
    }
    if (newPassword !== repeatedPassword) {
      setError('Новые пароли не совпадают.')
      return
    }

    setError(null)
    setIsSubmitting(true)
    try {
      const { json } = await requestApiJson('/api/cabinet/users/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
        fallbackMessage: DEFAULT_ERROR,
      })
      if (json?.success === true) {
        onSuccess()
      } else {
        setError(DEFAULT_ERROR)
      }
    } catch (requestError) {
      setError(requestError.response ? requestError.message : DEFAULT_ERROR)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen
      title="Изменение пароля"
      onClose={isSubmitting ? undefined : onClose}
      compactMobile
      dialogClassName="md:max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="aq-modal-btn aq-modal-btn-secondary"
          >
            Отмена
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={isSubmitting}
            className="aq-modal-btn aq-modal-btn-primary"
          >
            {isSubmitting ? 'Сохраняем…' : 'Сохранить новый пароль'}
          </button>
        </>
      }
    >
      <form id={FORM_ID} ref={formRef} className="space-y-4" onSubmit={handleSubmit}>
        <CabinetInputField
          id="profile-current-password"
          name="currentPassword"
          label="Текущий пароль"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          disabled={isSubmitting}
        />
        <CabinetInputField
          id="profile-new-password"
          name="newPassword"
          label="Новый пароль"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          disabled={isSubmitting}
        />
        <CabinetInputField
          id="profile-repeat-password"
          name="repeatedPassword"
          label="Повторите новый пароль"
          type="password"
          autoComplete="new-password"
          value={repeatedPassword}
          onChange={(event) => setRepeatedPassword(event.target.value)}
          disabled={isSubmitting}
        />
        {error ? (
          <div role="alert">
            <NoticeBanner tone="error">{error}</NoticeBanner>
          </div>
        ) : null}
      </form>
    </Modal>
  )
}

ProfileChangePasswordModal.propTypes = {
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func.isRequired,
}

export default ProfileChangePasswordModal
