import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { solicitarRecuperacion } from '../../shared/services/auth'
import { LoginShell } from './LoginShell'

export function RecuperarPasswordPage() {
  const location = useLocation()
  const emailInicial = (location.state as { email?: string } | null)?.email ?? ''
  const [email, setEmail] = useState(emailInicial)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [exito, setExito] = useState('')

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (enviando) return
    const limpio = email.trim()
    if (!limpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) {
      setError('Ingresá un correo electrónico válido.')
      return
    }

    setEnviando(true)
    setError('')
    try {
      const respuesta = await solicitarRecuperacion(limpio, `${window.location.origin}/restablecer-contrasena`)
      setExito(respuesta.message)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos enviar el correo de recuperación.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <LoginShell
      title="Restablecer contraseña"
      help="Ingresá el correo electrónico de tu cuenta y te enviaremos un enlace para crear una nueva contraseña."
    >
      {error !== '' && <div className="notice error" role="alert">{error}</div>}
      {exito !== '' ? (
        <div className="login-actions-stack">
          <div className="notice success" role="status">
            <span>{exito} Revisá también tu carpeta de Spam o correo no deseado.</span>
          </div>
          <Link className="button primary login-submit" to="/login">
            Volver al inicio de sesión
          </Link>
        </div>
      ) : (
        <form onSubmit={enviar} noValidate>
          <label className="login-field">
            Correo electrónico
            <input
              autoFocus
              aria-label="Correo electrónico"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="usuario@gmail.com"
              required
              value={email}
              onChange={evento => setEmail(evento.target.value)}
            />
          </label>
          <button className="button primary login-submit" type="submit" disabled={enviando}>
            {enviando ? 'Enviando enlace…' : 'Enviar enlace de recuperación'}
          </button>
        </form>
      )}

      {exito === '' && (
        <div className="login-forgot-wrap">
          <Link className="login-link" to="/login">
            Volver al inicio de sesión
          </Link>
        </div>
      )}
    </LoginShell>
  )
}
