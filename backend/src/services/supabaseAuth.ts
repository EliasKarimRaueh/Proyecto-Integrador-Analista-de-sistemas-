import { randomUUID } from 'node:crypto';
import { ErrorOperacion } from './validacion.js';

export interface SupabaseAuthUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  recovery_sent_at?: string | null;
  app_metadata?: { provider?: string; providers?: string[] };
  user_metadata?: { email_verified?: boolean };
  identities?: Array<{ provider?: string }>;
}

function supabaseUrl(): string {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Fallback para valores parciales.
  }
  return raw.replace(/\/(rest|auth)\/v1\/?$/i, '').replace(/\/$/, '');
}

function esClaveNuevaSupabase(key: string): boolean {
  return key.startsWith('sb_publishable_') || key.startsWith('sb_secret_');
}

function supabaseAnonKey(): string {
  return process.env.SUPABASE_ANON_KEY?.trim() || '';
}

function supabaseServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
}

function frontendUrl(): string {
  return process.env.FRONTEND_URL?.trim().replace(/\/$/, '') || 'http://localhost:5173';
}

function origenesPermitidos(): Set<string> {
  const origenes = new Set<string>(['http://localhost:5173', 'http://127.0.0.1:5173']);
  const candidatos = [frontendUrl(), ...(process.env.CORS_ORIGIN ?? '').split(',')];
  for (const candidato of candidatos) {
    const limpio = candidato.trim();
    if (!limpio) continue;
    try {
      origenes.add(new URL(limpio).origin);
    } catch {
      // Ignorar orígenes mal formados en configuración.
    }
  }
  return origenes;
}

/** Indica si las variables públicas mínimas de Supabase Auth están configuradas. */
export function supabaseAuthConfigurado(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}

/** Valida que el destino de redirección pertenezca a un origen autorizado del frontend. */
export function resolverRedirectPermitido(redirectTo: string | undefined, rutaDefecto: string): string {
  const destino = redirectTo?.trim();
  if (!destino) return `${frontendUrl()}${rutaDefecto}`;

  let parsed: URL;
  try {
    parsed = new URL(destino);
  } catch {
    throw new ErrorOperacion('URL de redirección no permitida.', 400);
  }

  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !origenesPermitidos().has(parsed.origin)) {
    throw new ErrorOperacion('URL de redirección no permitida.', 400);
  }

  return parsed.toString();
}

/** Genera la URL de Supabase Auth para iniciar sesión con Google OAuth. */
export function urlOAuthGoogle(redirectTo?: string): string {
  if (!supabaseAuthConfigurado()) {
    throw new ErrorOperacion(
      'El inicio de sesión con Google no está configurado en el servidor. Definí SUPABASE_URL y SUPABASE_ANON_KEY.',
      503
    );
  }

  const destino = resolverRedirectPermitido(redirectTo, '/auth/callback');
  return `${supabaseUrl()}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(destino)}&prompt=select_account`;
}

/** Obtiene el usuario autenticado en Supabase verificando el access token contra /auth/v1/user. */
export async function obtenerUsuarioSupabase(accessToken: string): Promise<SupabaseAuthUser> {
  if (!supabaseAuthConfigurado()) {
    throw new ErrorOperacion(
      'La autenticación con Supabase no está configurada en el servidor. Definí SUPABASE_URL y SUPABASE_ANON_KEY.',
      503
    );
  }

  const token = accessToken.trim();
  if (!token) {
    throw new ErrorOperacion('Token de autenticación inválido.', 401);
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey(),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new ErrorOperacion('No se pudo verificar la identidad con Supabase.', 502);
  }

  if (!response.ok) {
    throw new ErrorOperacion('El enlace o token de autenticación es inválido o venció.', 401);
  }

  let data: SupabaseAuthUser | null = null;
  try {
    data = (await response.json()) as SupabaseAuthUser;
  } catch {
    data = null;
  }

  if (!data || typeof data.email !== 'string' || !data.email.trim()) {
    throw new ErrorOperacion('El enlace o token de autenticación es inválido o venció.', 401);
  }

  return data;
}

/** Verifica que el usuario de Supabase provenga del proveedor Google y tenga correo verificado. */
export function esUsuarioGoogle(usuario: SupabaseAuthUser): boolean {
  const tieneProveedorGoogle =
    usuario.app_metadata?.provider === 'google' ||
    Boolean(usuario.app_metadata?.providers?.includes('google')) ||
    Boolean(usuario.identities?.some(identidad => identidad?.provider === 'google'));

  if (!tieneProveedorGoogle) return false;

  const emailConfirmado =
    Boolean(usuario.email_confirmed_at) || usuario.user_metadata?.email_verified === true;
  return emailConfirmado && usuario.user_metadata?.email_verified !== false;
}

function metodosDeAmr(accessToken: string): string[] {
  const segmentos = accessToken.split('.');
  if (segmentos.length !== 3 || !segmentos[1]) return [];
  try {
    const json = Buffer.from(segmentos[1], 'base64url').toString('utf8');
    const payload = JSON.parse(json) as { amr?: unknown };
    if (!Array.isArray(payload.amr)) return [];

    const metodos: string[] = [];
    for (const entrada of payload.amr) {
      if (typeof entrada === 'string') {
        metodos.push(entrada);
      } else if (entrada && typeof entrada === 'object' && typeof (entrada as { method?: unknown }).method === 'string') {
        metodos.push((entrada as { method: string }).method);
      }
    }
    return metodos;
  } catch {
    return [];
  }
}

/** Verifica que el token corresponda a un flujo de recuperación de contraseña. */
export function esTokenDeRecuperacion(accessToken: string, usuario: SupabaseAuthUser): boolean {
  const metodos = metodosDeAmr(accessToken);
  if (metodos.length > 0) {
    return metodos.some(m => m === 'recovery' || m === 'otp' || m === 'magiclink');
  }
  return Boolean(usuario.recovery_sent_at);
}

/** Sincroniza en Supabase Auth (Admin API) un usuario existente para habilitar el envío de recovery. */
export async function asegurarUsuarioEnSupabase(datos: {
  email: string;
  nombre: string;
  apellido: string;
  rol: string;
}): Promise<void> {
  const url = supabaseUrl();
  const serviceRoleKey = supabaseServiceRoleKey();
  if (!url || !serviceRoleKey) return;

  try {
    const headers: Record<string, string> = {
      apikey: serviceRoleKey,
      'Content-Type': 'application/json',
    };
    if (!esClaveNuevaSupabase(serviceRoleKey)) {
      headers.Authorization = `Bearer ${serviceRoleKey}`;
    }

    const response = await fetch(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: datos.email,
        password: `${randomUUID()}Aa1!`,
        email_confirm: true,
        user_metadata: {
          nombre: datos.nombre,
          apellido: datos.apellido,
          rol: datos.rol,
        },
      }),
    });

    if (!response.ok && response.status !== 422) {
      const detalle = await response.text().catch(() => '');
      if (!detalle.toLowerCase().includes('already') && !detalle.toLowerCase().includes('exists')) {
        console.warn('No se pudo sincronizar el usuario en Supabase Auth:', response.status, detalle);
      }
    }
  } catch (error) {
    console.warn('Error al sincronizar el usuario en Supabase Auth:', error);
  }
}

/** Solicita a Supabase Auth el envío del correo de recuperación de contraseña. */
export async function enviarCorreoRecuperacionSupabase(email: string, redirectTo?: string): Promise<void> {
  if (!supabaseAuthConfigurado()) {
    throw new ErrorOperacion(
      'La recuperación de contraseña por correo no está configurada en el servidor. Definí SUPABASE_URL y SUPABASE_ANON_KEY.',
      503
    );
  }

  const destino = resolverRedirectPermitido(redirectTo, '/restablecer-contrasena');
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl()}/auth/v1/recover?redirect_to=${encodeURIComponent(destino)}`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new ErrorOperacion(
      'No se pudo enviar el correo de recuperación. Revisá la configuración de correo en Supabase.',
      502
    );
  }

  if (response.status === 429) {
    throw new ErrorOperacion(
      'Se alcanzó el límite temporal de envíos de correo. Esperá unos minutos e intentá nuevamente.',
      429
    );
  }

  if (!response.ok) {
    const detalle = await response.text().catch(() => '');
    console.error('Error al solicitar recuperación en Supabase:', response.status, detalle);
    throw new ErrorOperacion(
      'No se pudo enviar el correo de recuperación. Revisá la configuración de correo en Supabase.',
      502
    );
  }
}

/** Actualiza la contraseña en Supabase Auth usando el token de recuperación (best-effort). */
export async function actualizarPasswordEnSupabase(accessToken: string, password: string): Promise<void> {
  if (!supabaseAuthConfigurado()) return;
  const token = accessToken.trim();
  if (!token) return;

  try {
    const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: supabaseAnonKey(),
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      console.warn('No se pudo actualizar la contraseña en Supabase Auth:', response.status);
    }
  } catch (error) {
    console.warn('Error al actualizar la contraseña en Supabase Auth:', error);
  }
}

/** Cierra la sesión temporal en Supabase Auth (best-effort). */
export async function cerrarSesionSupabase(accessToken: string): Promise<void> {
  if (!supabaseAuthConfigurado()) return;
  const token = accessToken.trim();
  if (!token) return;

  try {
    await fetch(`${supabaseUrl()}/auth/v1/logout?scope=global`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey(),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Best-effort: el cierre local ya fue procesado o se abortó por error de autorización.
  }
}
