import { apiRequest, renovarSesion } from './api'
import type {
  CredencialesLogin,
  RespuestaAutenticacion,
  Usuario,
} from '../../features/auth/types'

export async function login(credenciales: CredencialesLogin): Promise<RespuestaAutenticacion> {
  return apiRequest<RespuestaAutenticacion>('auth/login', {
    method: 'POST',
    body: JSON.stringify(credenciales),
  })
}

export async function logout(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('auth/logout', { method: 'POST' })
}

/** Comparte la renovación con el reintento automático de apiRequest. */
export async function refresh(): Promise<RespuestaAutenticacion> {
  return renovarSesion()
}

export async function me(): Promise<Usuario> {
  return apiRequest<Usuario>('auth/me')
}

export async function obtenerUrlGoogle(redirectTo?: string): Promise<{ url: string }> {
  const path = redirectTo
    ? `auth/google/url?redirectTo=${encodeURIComponent(redirectTo)}`
    : 'auth/google/url'
  return apiRequest<{ url: string }>(path)
}

export async function loginGoogle(accessToken: string, recordarme = false): Promise<RespuestaAutenticacion> {
  return apiRequest<RespuestaAutenticacion>('auth/google', {
    method: 'POST',
    body: JSON.stringify({ accessToken, recordarme }),
  })
}

export async function solicitarRecuperacion(email: string, redirectTo?: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('auth/recuperar-contrasena', {
    method: 'POST',
    body: JSON.stringify({ email, ...(redirectTo ? { redirectTo } : {}) }),
  })
}

export async function restablecerContrasena(accessToken: string, password: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('auth/restablecer-contrasena', {
    method: 'POST',
    body: JSON.stringify({ accessToken, password }),
  })
}

export type ParametrosSupabase = {
  accessToken: string
  type: string
  code: string
  error: string
  errorCode: string
  errorDescription: string
}

export function parsearParametrosSupabase(hash: string, search: string): ParametrosSupabase {
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(search.replace(/^\?/, ''))
  const leer = (clave: string) => hashParams.get(clave) ?? searchParams.get(clave) ?? ''
  return {
    accessToken: leer('access_token'),
    type: leer('type'),
    code: leer('code'),
    error: leer('error'),
    errorCode: leer('error_code'),
    errorDescription: leer('error_description'),
  }
}
