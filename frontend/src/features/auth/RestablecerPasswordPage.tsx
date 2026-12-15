import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parsearParametrosSupabase, restablecerContrasena } from '../../shared/services/auth'
import { LoginShell } from './LoginShell'

export function RestablecerPasswordPage() {
  const location = useLocation()
  const [estadoUrl] = useState(() => {
    const params = parsearParametrosSupabase(location.hash, location.search)
    const tokenState = (location.state as { accessToken?: string } | null)?.accessToken ?? ''
    return {
      ...params,
      accessToken: params.accessToken || tokenState,
    }
  })

  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [mensajeExito, setMensajeExito] = useState('')

  useEffect(() => {
    if (location.hash || location.search) {
      try {
        window.history.replaceState(null, '', '/restablecer-contrasena')
      } catch {
        // Ignorar si history.replaceState no está permitido.
      }
    }
  }, [location.hash, location.search])

  const accessToken = estadoUrl.accessToken
  const errorEnlace = Boolean(estadoUrl.error || estadoUrl.errorCode || !accessToken)
  const mensajeEnlaceInvalido =
    estadoUrl.errorCode === 'otp_expired' || estadoUrl.error === 'access_denied'
      ? 'El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.'
      : 'El enlace de recuperación es inválido o está incompleto. Solicitá uno nuevo.'

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (enviando) return
    if (password.length < 8 || password.length > 72) {
      setError('La contraseña debe tener entre 8 y 72 caracteres.')
      return
    }
    if (password !== confirmacion) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setEnviando(true)
    setError('')
    try {
      const respuesta = await restablecerContrasena(accessToken, password)
      setMensajeExito(respuesta.message)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos actualizar la contraseña.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <LoginShell
      title="Crear nueva contraseña"
      help="Elegí una nueva contraseña de al menos 8 caracteres para tu cuenta de AvixSoft."
    >
      {errorEnlace ? (
        <div className="login-actions-stack">
          <div className="notice error" role="alert">{mensajeEnlaceInvalido}</div>
          <Link className="button primary login-submit" to="/recuperar-contrasena">
            Solicitar nuevo enlace
          </Link>
          <div className="login-forgot-wrap">
            <Link className="login-link" to="/login">
              Volver al inicio de sesión
            </Link>
          </div>
        </div>
      ) : mensajeExito !== '' ? (
        <div className="login-actions-stack">
          <div className="notice success" role="status">{mensajeExito}</div>
          <Link className="button primary login-submit" to="/login">
            Ir al inicio de sesión
          </Link>
        </div>
      ) : (
        <>
          {error !== '' && <div className="notice error" role="alert">{error}</div>}
          <form onSubmit={enviar} noValidate>
            <label className="login-field">
              Nueva contraseña
              <input
                autoFocus
                aria-label="Nueva contraseña"
                name="password"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres"
                minLength={8}
                maxLength={72}
                required
                value={password}
                onChange={evento => setPassword(evento.target.value)}
              />
            </label>
            <label className="login-field">
              Confirmar contraseña
              <input
                aria-label="Confirmar contraseña"
                name="confirmacion"
                type="password"
                autoComplete="new-password"
                placeholder="Repetí la contraseña"
                minLength={8}
                maxLength={72}
                required
                value={confirmacion}
                onChange={evento => setConfirmacion(evento.target.value)}
              />
            </label>
            <button className="button primary login-submit" type="submit" disabled={enviando}>
              {enviando ? 'Guardando…' : 'Guardar nueva contraseña'}
            </button>
          </form>
        </>
      )}
    </LoginShell>
  )
}
