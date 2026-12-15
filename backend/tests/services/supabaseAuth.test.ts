import {
  asegurarUsuarioEnSupabase,
  enviarCorreoRecuperacionSupabase,
  esTokenDeRecuperacion,
  esUsuarioGoogle,
  obtenerUsuarioSupabase,
  urlOAuthGoogle,
  type SupabaseAuthUser
} from '../../src/services/supabaseAuth.js';
import { ErrorOperacion } from '../../src/services/validacion.js';

function crearJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.firma`;
}

describe('supabaseAuth service', () => {
  const envOriginal = { ...process.env };
  const fetchOriginal = globalThis.fetch;

  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://proyecto-test.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-test';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.FRONTEND_URL = 'http://localhost:5173';
    delete process.env.CORS_ORIGIN;
  });

  afterEach(() => {
    process.env = { ...envOriginal };
    globalThis.fetch = fetchOriginal;
    jest.restoreAllMocks();
  });

  describe('urlOAuthGoogle', () => {
    it('lanza 503 si falta configurar SUPABASE_URL o SUPABASE_ANON_KEY', () => {
      delete process.env.SUPABASE_URL;
      expect(() => urlOAuthGoogle()).toThrow(ErrorOperacion);
      try {
        urlOAuthGoogle();
      } catch (error) {
        expect((error as ErrorOperacion).status).toBe(503);
      }
    });

    it('genera URL con provider=google, prompt=select_account y redirect permitido', () => {
      const url = new URL(urlOAuthGoogle('http://localhost:5173/auth/callback'));
      expect(url.origin).toBe('https://proyecto-test.supabase.co');
      expect(url.pathname).toBe('/auth/v1/authorize');
      expect(url.searchParams.get('provider')).toBe('google');
      expect(url.searchParams.get('prompt')).toBe('select_account');
      expect(url.searchParams.get('redirect_to')).toBe('http://localhost:5173/auth/callback');
    });

    it('normaliza SUPABASE_URL cuando incluye la ruta /rest/v1/', () => {
      process.env.SUPABASE_URL = 'https://proyecto-test.supabase.co/rest/v1/';
      const url = new URL(urlOAuthGoogle());
      expect(url.origin).toBe('https://proyecto-test.supabase.co');
      expect(url.pathname).toBe('/auth/v1/authorize');
      expect(url.searchParams.get('provider')).toBe('google');
    });

    it('rechaza redirectTo de un origen no permitido con 400', () => {
      try {
        urlOAuthGoogle('https://sitio-malicioso.example.com/auth/callback');
        throw new Error('Debió rechazar origen no permitido');
      } catch (error) {
        expect(error).toBeInstanceOf(ErrorOperacion);
        expect((error as ErrorOperacion).status).toBe(400);
      }
    });
  });

  describe('obtenerUsuarioSupabase', () => {
    it('devuelve el usuario cuando Supabase responde 200', async () => {
      const usuarioEsperado: SupabaseAuthUser = {
        id: 'uuid-1',
        email: 'dueno@gmail.com',
        email_confirmed_at: '2026-12-01T00:00:00Z',
        app_metadata: { provider: 'google', providers: ['google'] }
      };
      const fetchMock = jest.fn().mockResolvedValue(
        new Response(JSON.stringify(usuarioEsperado), { status: 200 })
      );
      globalThis.fetch = fetchMock as typeof fetch;

      const res = await obtenerUsuarioSupabase('token-valido');
      expect(res.email).toBe('dueno@gmail.com');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://proyecto-test.supabase.co/auth/v1/user',
        expect.objectContaining({
          method: 'GET',
          headers: { apikey: 'anon-key-test', Authorization: 'Bearer token-valido' }
        })
      );
    });

    it('lanza 401 cuando el token es inválido', async () => {
      globalThis.fetch = jest.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'invalid JWT' }), { status: 401 })
      ) as typeof fetch;

      await expect(obtenerUsuarioSupabase('token-vencido')).rejects.toMatchObject({ status: 401 });
    });

    it('lanza 502 ante error de red', async () => {
      globalThis.fetch = jest.fn().mockRejectedValue(new Error('ENOTFOUND')) as typeof fetch;

      await expect(obtenerUsuarioSupabase('token-valido')).rejects.toMatchObject({ status: 502 });
    });
  });

  describe('esUsuarioGoogle', () => {
    it('acepta proveedor google con correo verificado', () => {
      expect(
        esUsuarioGoogle({
          id: '1',
          email: 'dueno@gmail.com',
          email_confirmed_at: '2026-12-01T00:00:00Z',
          app_metadata: { provider: 'google' }
        })
      ).toBe(true);

      expect(
        esUsuarioGoogle({
          id: '2',
          email: 'empleado@gmail.com',
          user_metadata: { email_verified: true },
          identities: [{ provider: 'google' }]
        })
      ).toBe(true);
    });

    it('rechaza usuarios sin proveedor google o sin verificación de correo', () => {
      expect(
        esUsuarioGoogle({
          id: '3',
          email: 'otro@gmail.com',
          email_confirmed_at: '2026-12-01T00:00:00Z',
          app_metadata: { provider: 'email', providers: ['email'] }
        })
      ).toBe(false);

      expect(
        esUsuarioGoogle({
          id: '4',
          email: 'no-verificado@gmail.com',
          app_metadata: { provider: 'google' },
          user_metadata: { email_verified: false }
        })
      ).toBe(false);
    });
  });

  describe('esTokenDeRecuperacion', () => {
    const baseUser: SupabaseAuthUser = { id: '1', email: 'dueno@gmail.com' };

    it('acepta JWT con amr recovery, otp o magiclink en ambos formatos', () => {
      expect(esTokenDeRecuperacion(crearJwt({ amr: [{ method: 'recovery' }] }), baseUser)).toBe(true);
      expect(esTokenDeRecuperacion(crearJwt({ amr: ['otp'] }), baseUser)).toBe(true);
      expect(esTokenDeRecuperacion(crearJwt({ amr: [{ method: 'magiclink' }] }), baseUser)).toBe(true);
    });

    it('rechaza JWT puramente oauth o password', () => {
      expect(esTokenDeRecuperacion(crearJwt({ amr: [{ method: 'oauth' }] }), { ...baseUser, recovery_sent_at: '2026-12-01T00:00:00Z' })).toBe(false);
      expect(esTokenDeRecuperacion(crearJwt({ amr: ['password'] }), baseUser)).toBe(false);
    });

    it('usa recovery_sent_at como respaldo cuando no hay amr', () => {
      expect(esTokenDeRecuperacion('token-opaco', { ...baseUser, recovery_sent_at: '2026-12-01T00:00:00Z' })).toBe(true);
      expect(esTokenDeRecuperacion('token-opaco', baseUser)).toBe(false);
    });
  });

  describe('enviarCorreoRecuperacionSupabase', () => {
    it('envía POST a /auth/v1/recover con redirect_to', async () => {
      const fetchMock = jest.fn().mockResolvedValue(new Response('{}', { status: 200 }));
      globalThis.fetch = fetchMock as typeof fetch;

      await enviarCorreoRecuperacionSupabase('empleado@gmail.com', 'http://localhost:5173/restablecer-contrasena');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://proyecto-test.supabase.co/auth/v1/recover?redirect_to=http%3A%2F%2Flocalhost%3A5173%2Frestablecer-contrasena',
        expect.objectContaining({
          method: 'POST',
          headers: { apikey: 'anon-key-test', 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'empleado@gmail.com' })
        })
      );
    });

    it('lanza 429 ante límite de envíos', async () => {
      globalThis.fetch = jest.fn().mockResolvedValue(new Response('{}', { status: 429 })) as typeof fetch;
      await expect(enviarCorreoRecuperacionSupabase('empleado@gmail.com')).rejects.toMatchObject({ status: 429 });
    });

    it('lanza 502 si falla la respuesta SMTP/Supabase', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      globalThis.fetch = jest.fn().mockResolvedValue(new Response('SMTP error', { status: 500 })) as typeof fetch;
      await expect(enviarCorreoRecuperacionSupabase('empleado@gmail.com')).rejects.toMatchObject({ status: 502 });
    });
  });

  describe('asegurarUsuarioEnSupabase', () => {
    it('omite el llamado si falta SUPABASE_SERVICE_ROLE_KEY', async () => {
      const fetchMock = jest.fn();
      globalThis.fetch = fetchMock as typeof fetch;
      await asegurarUsuarioEnSupabase({ email: 'a@b.com', nombre: 'Ana', apellido: 'Pérez', rol: 'PROPIETARIO' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('crea o ignora 422 cuando existe service role key', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret';
      const fetchMock = jest.fn().mockResolvedValue(new Response('{"msg":"User already registered"}', { status: 422 }));
      globalThis.fetch = fetchMock as typeof fetch;

      await expect(
        asegurarUsuarioEnSupabase({ email: 'a@b.com', nombre: 'Ana', apellido: 'Pérez', rol: 'PROPIETARIO' })
      ).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledWith(
        'https://proyecto-test.supabase.co/auth/v1/admin/users',
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('omite Authorization Bearer cuando se usa sb_secret_ y lo envía para claves JWT clásicas', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_prueba123';
      const fetchMock = jest.fn().mockResolvedValue(new Response('{}', { status: 200 }));
      globalThis.fetch = fetchMock as typeof fetch;

      await asegurarUsuarioEnSupabase({ email: 'a@b.com', nombre: 'Ana', apellido: 'Pérez', rol: 'PROPIETARIO' });
      const headersNueva = fetchMock.mock.calls[0][1].headers as Record<string, string>;
      expect(headersNueva.apikey).toBe('sb_secret_prueba123');
      expect(headersNueva.Authorization).toBeUndefined();

      process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiJ9.clasica';
      await asegurarUsuarioEnSupabase({ email: 'b@b.com', nombre: 'Juan', apellido: 'López', rol: 'EMPLEADO' });
      const headersClasica = fetchMock.mock.calls[1][1].headers as Record<string, string>;
      expect(headersClasica.apikey).toBe('eyJhbGciOiJIUzI1NiJ9.clasica');
      expect(headersClasica.Authorization).toBe('Bearer eyJhbGciOiJIUzI1NiJ9.clasica');
    });
  });
});
