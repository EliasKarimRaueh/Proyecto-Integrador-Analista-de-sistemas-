import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../shared/hooks/useAuth'
import { parsearParametrosSupabase } from '../../shared/services/auth'
import { LoginShell } from './LoginShell'

function mensajeErrorOAuth(error: string, descripcion: string) {
  if (error === 'access_denied') {
    return 'Se canceló el inicio de sesión con Google o la cuenta no está habilitada para ingresar.'
  }
  return descripcion || 'No pudimos completar el inicio de sesión con Google.'
}

export function AuthCallbackPage() {
  const { loginConGoogle, cargando } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [params] = useState(() => parsearParametrosSupabase(location.hash, location.search))
  const [error, setError] = useState('')
  const iniciado = useRef(false)

  useEffect(() => {
    if (location.hash || location.search) {
      try {
        window.history.replaceState(null, '', '/auth/callback')
      } catch {
        // Ignorar si history.replaceState no está permitido.
      }
    }
  }, [location.hash, location.search])

  useEffect(() => {
    if (cargando || iniciado.current || !params.accessToken || params.type === 'recovery' || params.error) {
      return
    }
    iniciado.current = true

    let destino = '/'
    let recordarme = false
    try {
      destino = window.sessionStorage.getItem('avixsoft_oauth_destino') || '/'
      recordarme = window.sessionStorage.getItem('avixsoft_oauth_recordarme') === 'true'
      window.sessionStorage.removeItem('avixsoft_oauth_destino')
      window.sessionStorage.removeItem('avixsoft_oauth_recordarme')
    } catch {
      // Ignorar si sessionStorage no está disponible.
    }

    loginConGoogle(params.accessToken, recordarme)
      .then(() => {
        navigate(destino, { replace: true })
      })
      .catch(fallo => {
        setError(fallo instanceof Error ? fallo.message : 'No pudimos validar tu cuenta de Google.')
      })
  }, [cargando, loginConGoogle, navigate, params.accessToken, params.error, params.type])

  if (params.type === 'recovery' && params.accessToken) {
    return <Navigate to="/restablecer-contrasena" replace state={{ accessToken: params.accessToken }} />
  }

  const mensajeFallo = params.error
    ? mensajeErrorOAuth(params.error, params.errorDescription)
    : !params.accessToken
      ? 'No recibimos la confirmación de Google. Intentá iniciar sesión nuevamente.'
      : error

  return (
    <LoginShell
      title="Verificando cuenta"
      help="Validamos tus credenciales y tus permisos de acceso al sistema."
    >
      {mensajeFallo ? (
        <div className="login-actions-stack">
          <div className="notice error" role="alert">{mensajeFallo}</div>
          <Link className="button primary login-submit" to="/login">
            Volver al inicio de sesión
          </Link>
        </div>
      ) : (
        <p className="login-status" role="status">
          Iniciando sesión con Google…
        </p>
      )}
    </LoginShell>
  )
}
