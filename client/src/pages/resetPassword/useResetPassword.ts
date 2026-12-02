import { useState, useEffect, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { authApi } from '../../api/client'
import { getApiErrorMessage } from '../../types'
import { useTranslation } from '../../i18n'
import { passwordErrorKey } from '../../utils/passwordError'

// Published TREK servers report these refusals as messages, without an error code.
const unusableLinkErrors = new Set([
  'Invalid or expired reset link',
  'This reset link has already been used',
  'Reset link has expired. Please request a new one.',
])

/**
 * Reset-password data hook — owns the token lookup, the form state, the
 * client-side validation and the submit (incl. the MFA step-up branch).
 * ResetPasswordPage is a pure wiring container.
 */
export function useResetPassword() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') || ''

  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)
  const [error, setError] = useState('')
  const [unusableToken, setUnusableToken] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const linkInvalid = unusableToken === token

  useEffect(() => {
    if (!token) setError(t('login.resetPasswordInvalidLink'))
  }, [token, t])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    setError('')
    if (!token || linkInvalid) return
    const weak = passwordErrorKey(pw)
    if (weak) { setError(t(weak)); return }
    if (pw !== pw2) { setError(t('login.passwordsDontMatch')); return }
    setIsLoading(true)
    try {
      const res = await authApi.resetPassword({
        token,
        new_password: pw,
        ...(mfaRequired && mfaCode ? { mfa_code: mfaCode.trim() } : {}),
      })
      if (res.mfa_required) {
        setMfaRequired(true)
        setIsLoading(false)
        return
      }
      if (res.success) {
        setSuccess(true)
      }
    } catch (err) {
      const message = getApiErrorMessage(err, t('login.resetPasswordFailed'))
      if (unusableLinkErrors.has(message)) {
        setUnusableToken(token)
        setPw('')
        setPw2('')
        setShowPw(false)
        setMfaCode('')
        setMfaRequired(false)
      } else {
        setError(message)
      }
    }
    setIsLoading(false)
  }

  return {
    navigate, token, linkInvalid,
    pw, setPw, pw2, setPw2, showPw, setShowPw,
    mfaCode, setMfaCode, mfaRequired, error, success, isLoading,
    handleSubmit,
  }
}
