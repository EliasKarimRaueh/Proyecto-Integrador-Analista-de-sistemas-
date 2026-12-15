import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Icon } from '../../shared/components/Icon'
import { useAuth } from '../../shared/hooks/useAuth'
import { ApiError } from '../../shared/services/api'
import { obtenerUrlGoogle } from '../../shared/services/auth'
import { LoginShell } from './LoginShell'

function mensajeError(fallo: unknown) {
  const mensaje = fallo instanceof Error ? fallo.message : ''
  const texto = mensaje.toLowerCase()
  if (texto.includes('inactiv')) return 'El usuario está inactivo. Contactá con el propietario.'
  if (fallo instanceof ApiError && fallo.status === 401) return 'Credenciales inválidas. Revisá el identificador y la contraseña.'
  if (texto.includes('credencial') || texto.includes('contraseña') || texto.includes('inválid')) {
    return 'Credenciales inválidas. Revisá el identificador y la contraseña.'
  }
  return mensaje || 'No pudimos iniciar sesión. Intentá nuevamente.'
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  )
}

export function LoginPage() {
  const { login, usuario, cargando } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [identificador, setIdentificador] = useState('')
  const [password, setPassword] = useState('')
  const [recordarme, setRecordarme] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [redirigiendoGoogle, setRedirigiendoGoogle] = useState(false)

  const destino = (location.state as { from?: string } | null)?.from || '/'

  if (!cargando && usuario) return <Navigate to={destino} replace />

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (enviando || redirigiendoGoogle) return
    if (!identificador.trim() || !password) {
      setError('Ingresá el identificador y la contraseña.')
      return
    }
    setEnviando(true)
    setError('')
    try {
      await login({ identificador: identificador.trim(), password, recordarme })
      navigate(destino, { replace: true })
    } catch (fallo) {
      setError(mensajeError(fallo))
    } finally {
      setEnviando(false)
    }
  }

  async function continuarConGoogle() {
    if (enviando || redirigiendoGoogle) return
    setRedirigiendoGoogle(true)
    setError('')
    try {
      try {
        window.sessionStorage.setItem('avixsoft_oauth_destino', destino)
        window.sessionStorage.setItem('avixsoft_oauth_recordarme', String(recordarme))
      } catch {
        // Ignorar si sessionStorage no está disponible.
      }
      const { url } = await obtenerUrlGoogle(`${window.location.origin}/auth/callback`)
      window.location.assign(url)
    } catch (fallo) {
      setError(mensajeError(fallo))
      setRedirigiendoGoogle(false)
    }
  }

  const ocupado = enviando || redirigiendoGoogle

  return (
    <LoginShell
      title="Ingresar al sistema"
      help="Usá tu email o nombre de usuario y tu contraseña para continuar."
    >
      {error !== '' && <div className="notice error" role="alert">{error}</div>}

      <form onSubmit={enviar} noValidate>
        <label className="login-field">
          Identificador
          <input
            autoFocus
            aria-label="Identificador"
            name="identificador"
            autoComplete="username"
            placeholder="Email o usuario"
            required
            value={identificador}
            onChange={evento => setIdentificador(evento.target.value)}
          />
        </label>
        <label className="login-field">
          Contraseña
          <input
            aria-label="Contraseña"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Tu contraseña"
            required
            value={password}
            onChange={evento => setPassword(evento.target.value)}
          />
        </label>
        <label className="login-remember">
          <input
            type="checkbox"
            aria-label="Recordarme"
            checked={recordarme}
            onChange={evento => setRecordarme(evento.target.checked)}
          />
          <span>Recordarme</span>
        </label>
        <button className="button primary login-submit" type="submit" disabled={ocupado}>
          <Icon name="key" size={18} />
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>

      <div className="login-forgot-wrap">
        <Link
          className="login-link"
          to="/recuperar-contrasena"
          state={identificador.includes('@') ? { email: identificador.trim() } : undefined}
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </div>

      <div className="login-divider" role="separator">
        <span>o</span>
      </div>

      <button
        className="button login-google-button"
        type="button"
        disabled={ocupado}
        onClick={continuarConGoogle}
      >
        <GoogleIcon />
        {redirigiendoGoogle ? 'Redirigiendo a Google…' : 'Continuar con Google'}
      </button>
    </LoginShell>
  )
}
