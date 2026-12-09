import { ErrorOperacion, objeto } from './validacion.js';
import {
  ControladorSerialBalanza,
  PROTOCOLOS_BALANZA,
  listarPuertosSerie,
  normalizarProtocolo,
  obtenerDefinicionProtocolo,
  type DefinicionProtocoloBalanza,
  type FabricaPuertoSerie,
  type ProtocoloBalanza,
  type PuertoSerialInfo
} from './balanzaSystel.js';

export type ModoBalanza = 'SERIE_SYSTEL' | 'SERIE_LOCAL' | 'SIMULADO';

export interface LecturaBalanza {
  peso: number;
  pesoNeto: number;
  pesoBruto: number;
  tara: number;
  ultimoPeso: number;
  unidad: 'kg';
  unidadOriginal: 'kg' | 'lb';
  estable: boolean;
  negativo: boolean;
  conectada: boolean;
  modo: ModoBalanza;
  puerto: string;
  baudRate: number;
  protocolo: string;
  soportaCeroRemoto: boolean;
  tramaCruda: string | null;
  tramaHex: string | null;
  ultimoError: string | null;
  advertencia: string | null;
  timestamp: string;
}

export interface ListadoPuertosBalanza {
  puertos: PuertoSerialInfo[];
  protocolos: readonly DefinicionProtocoloBalanza[];
  conexionActual: {
    conectada: boolean;
    puerto: string;
    protocolo: string;
    baudRate: number;
    modo: ModoBalanza;
  };
}

interface EstadoInternoBalanza {
  pesoBruto: number;
  tara: number;
  estable: boolean;
  negativo: boolean;
  conectada: boolean;
  modo: ModoBalanza;
  unidadOriginal: 'kg' | 'lb';
  tramaCruda: string | null;
  tramaHex: string | null;
  ultimoError: string | null;
  advertencia: string | null;
}

const PESO_POR_DEFECTO = 2.45;
const PESO_MAXIMO_KG = 500;

const controladorSerial = new ControladorSerialBalanza();

const estadoInterno: EstadoInternoBalanza = {
  pesoBruto: PESO_POR_DEFECTO,
  tara: 0,
  estable: true,
  negativo: false,
  conectada: true,
  modo: 'SERIE_LOCAL',
  unidadOriginal: 'kg',
  tramaCruda: null,
  tramaHex: null,
  ultimoError: null,
  advertencia: null
};

controladorSerial.registrarOnDesconexion(motivo => {
  if (estadoInterno.modo === 'SERIE_SYSTEL') {
    estadoInterno.conectada = false;
    estadoInterno.estable = false;
    estadoInterno.ultimoError = motivo;
  }
});

function redondearPeso(valor: number): number {
  const redondeado = Number(valor.toFixed(3));
  return Object.is(redondeado, -0) ? 0 : redondeado;
}

function obtenerPuerto(): string {
  const cfg = controladorSerial.obtenerConfiguracion();
  if (estadoInterno.modo === 'SERIE_SYSTEL' && cfg.puerto) {
    return cfg.puerto;
  }
  return process.env.BALANZA_PUERTO?.trim() || 'COM1';
}

function obtenerBaudRate(): number {
  const cfg = controladorSerial.obtenerConfiguracion();
  if (estadoInterno.modo === 'SERIE_SYSTEL' && cfg.baudRate) {
    return cfg.baudRate;
  }
  const configurado = Number(process.env.BALANZA_BAUDRATE);
  return Number.isFinite(configurado) && configurado > 0 ? configurado : 9600;
}

function obtenerProtocolo(): string {
  const cfg = controladorSerial.obtenerConfiguracion();
  if (estadoInterno.modo === 'SERIE_SYSTEL' && cfg.protocolo) {
    return cfg.protocolo;
  }
  return process.env.BALANZA_PROTOCOLO?.trim() || 'KRETZ_SYSTEL_CONTINUO';
}

function soportaCeroRemotoActual(): boolean {
  if (estadoInterno.modo !== 'SERIE_SYSTEL' || !controladorSerial.estaAbierto()) {
    return false;
  }
  const cfg = controladorSerial.obtenerConfiguracion();
  return obtenerDefinicionProtocolo(cfg.protocolo).soportaCeroRemoto;
}

function validarPesoKg(valor: unknown, campo: string): number {
  if (
    (typeof valor !== 'number' && typeof valor !== 'string') ||
    String(valor).trim() === ''
  ) {
    throw new ErrorOperacion(`El campo ${campo} debe ser numérico.`);
  }
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || numero > PESO_MAXIMO_KG) {
    throw new ErrorOperacion(
      `El campo ${campo} debe estar entre 0 y ${PESO_MAXIMO_KG} kg.`
    );
  }
  return redondearPeso(numero);
}

function construirLectura(): LecturaBalanza {
  const pesoBruto = redondearPeso(estadoInterno.pesoBruto);
  const tara = redondearPeso(estadoInterno.tara);
  const pesoNeto = Math.max(0, redondearPeso(pesoBruto - tara));

  return {
    peso: pesoNeto,
    pesoNeto,
    pesoBruto,
    tara,
    ultimoPeso: pesoNeto,
    unidad: 'kg',
    unidadOriginal: estadoInterno.unidadOriginal,
    estable: estadoInterno.estable,
    negativo: estadoInterno.negativo || pesoBruto < 0,
    conectada: estadoInterno.conectada,
    modo: estadoInterno.modo,
    puerto: obtenerPuerto(),
    baudRate: obtenerBaudRate(),
    protocolo: obtenerProtocolo(),
    soportaCeroRemoto: soportaCeroRemotoActual(),
    tramaCruda: estadoInterno.tramaCruda,
    tramaHex: estadoInterno.tramaHex,
    ultimoError: estadoInterno.ultimoError,
    advertencia: estadoInterno.advertencia,
    timestamp: new Date().toISOString()
  };
}

export function configurarFabricaSerialParaPruebas(fabrica: FabricaPuertoSerie): void {
  controladorSerial.configurarFabrica(fabrica);
}

export function reiniciarBalanza(): LecturaBalanza {
  void controladorSerial.desconectar();
  estadoInterno.pesoBruto = PESO_POR_DEFECTO;
  estadoInterno.tara = 0;
  estadoInterno.estable = true;
  estadoInterno.negativo = false;
  estadoInterno.conectada = true;
  estadoInterno.modo = 'SERIE_LOCAL';
  estadoInterno.unidadOriginal = 'kg';
  estadoInterno.tramaCruda = null;
  estadoInterno.tramaHex = null;
  estadoInterno.ultimoError = null;
  estadoInterno.advertencia = null;
  return construirLectura();
}

export async function cerrarBalanzaSerial(): Promise<void> {
  await controladorSerial.desconectar();
}

export async function listarPuertosBalanza(): Promise<ListadoPuertosBalanza> {
  const puertos = await listarPuertosSerie();
  return {
    puertos,
    protocolos: PROTOCOLOS_BALANZA,
    conexionActual: {
      conectada: estadoInterno.modo === 'SERIE_SYSTEL' && controladorSerial.estaAbierto(),
      puerto: obtenerPuerto(),
      protocolo: obtenerProtocolo(),
      baudRate: obtenerBaudRate(),
      modo: estadoInterno.modo
    }
  };
}

export async function conectarBalanzaSerial(body: unknown): Promise<LecturaBalanza> {
  const b = objeto(body);
  const puerto = typeof b.puerto === 'string' ? b.puerto.trim() : '';
  if (!puerto) {
    throw new ErrorOperacion('Debe indicar el puerto COM (por ejemplo COM11).', 400);
  }

  const protocolo: ProtocoloBalanza = normalizarProtocolo(
    b.protocolo ?? process.env.BALANZA_PROTOCOLO,
    'SYSTEL_CROMA_0707'
  );
  const baudRate =
    b.baudRate !== undefined && b.baudRate !== null && b.baudRate !== ''
      ? Number(b.baudRate)
      : undefined;
  if (baudRate !== undefined && (!Number.isFinite(baudRate) || baudRate <= 0)) {
    throw new ErrorOperacion('El campo baudRate debe ser un número positivo.', 400);
  }

  const timeoutEnv = Number(process.env.BALANZA_TIMEOUT_MS);
  const timeoutMs =
    b.timeoutMs !== undefined && Number.isFinite(Number(b.timeoutMs))
      ? Number(b.timeoutMs)
      : Number.isFinite(timeoutEnv) && timeoutEnv >= 200
        ? timeoutEnv
        : undefined;

  await controladorSerial.conectar({ puerto, protocolo, baudRate, timeoutMs });

  estadoInterno.modo = 'SERIE_SYSTEL';
  estadoInterno.conectada = true;
  estadoInterno.tara = 0;
  estadoInterno.pesoBruto = 0;
  estadoInterno.estable = false;
  estadoInterno.negativo = false;
  estadoInterno.tramaCruda = null;
  estadoInterno.tramaHex = null;
  estadoInterno.ultimoError = null;
  estadoInterno.advertencia = null;

  // Intenta una primera lectura inmediata para validar la comunicación con la balanza / emulador
  try {
    const lectura = await controladorSerial.consultarPeso();
    estadoInterno.pesoBruto = lectura.pesoKg;
    estadoInterno.estable = lectura.estable;
    estadoInterno.negativo = lectura.negativo;
    estadoInterno.unidadOriginal = lectura.unidadOriginal;
    estadoInterno.tramaCruda = lectura.tramaCruda;
    estadoInterno.tramaHex = lectura.tramaHex;
  } catch (err) {
    // El puerto COM quedó abierto correctamente, pero la balanza o el emulador aún no respondió
    estadoInterno.advertencia =
      err instanceof Error
        ? `Puerto ${puerto} abierto, pero todavía no responde: ${err.message}`
        : `Puerto ${puerto} abierto, esperando respuesta de la balanza.`;
  }

  return construirLectura();
}

export async function desconectarBalanzaSerial(): Promise<LecturaBalanza> {
  await controladorSerial.desconectar();
  estadoInterno.modo = 'SIMULADO';
  estadoInterno.conectada = true;
  estadoInterno.estable = true;
  estadoInterno.negativo = false;
  estadoInterno.tara = 0;
  estadoInterno.tramaCruda = null;
  estadoInterno.tramaHex = null;
  estadoInterno.ultimoError = null;
  estadoInterno.advertencia = null;
  return construirLectura();
}

export async function inicializarBalanzaDesdeEntorno(): Promise<void> {
  const autoConectar = String(process.env.BALANZA_AUTO_CONECTAR ?? '').trim().toLowerCase() === 'true';
  const puerto = process.env.BALANZA_PUERTO?.trim();
  if (!autoConectar || !puerto) return;

  try {
    const lectura = await conectarBalanzaSerial({
      puerto,
      protocolo: process.env.BALANZA_PROTOCOLO || 'SYSTEL_CROMA_0707',
      baudRate: process.env.BALANZA_BAUDRATE ? Number(process.env.BALANZA_BAUDRATE) : undefined
    });
    if (lectura.advertencia) {
      console.warn(`[Balanza] ${lectura.advertencia}`);
    } else {
      console.log(
        `[Balanza] Conectada en ${lectura.puerto} (${lectura.protocolo} · ${lectura.baudRate} bps) -> ${lectura.peso} kg`
      );
    }
  } catch (err) {
    console.warn(
      `[Balanza] No se pudo autoconectar a ${puerto}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export async function obtenerEstadoBalanza(): Promise<LecturaBalanza> {
  return construirLectura();
}

export async function leerPesoBalanza(pesoQuery?: unknown): Promise<LecturaBalanza> {
  if (pesoQuery !== undefined && pesoQuery !== null && pesoQuery !== '') {
    estadoInterno.pesoBruto = validarPesoKg(pesoQuery, 'peso');
    estadoInterno.estable = true;
    estadoInterno.negativo = false;
    estadoInterno.conectada = true;
    estadoInterno.ultimoError = null;
    estadoInterno.advertencia = null;
    return construirLectura();
  }

  // Si hay una conexión serie real activa (Systel Croma / Passer / Emulador via com0com), consulta el puerto COM
  if (estadoInterno.modo === 'SERIE_SYSTEL' && controladorSerial.estaAbierto()) {
    try {
      const trama = await controladorSerial.consultarPeso();
      if (Math.abs(trama.pesoKg) > PESO_MAXIMO_KG) {
        throw new ErrorOperacion(
          `Peso fuera de rango permitido (${trama.pesoKg} kg). Máximo soportado: ${PESO_MAXIMO_KG} kg.`,
          422
        );
      }
      estadoInterno.pesoBruto = trama.pesoKg;
      estadoInterno.estable = trama.estable;
      estadoInterno.negativo = trama.negativo;
      estadoInterno.unidadOriginal = trama.unidadOriginal;
      estadoInterno.tramaCruda = trama.tramaCruda;
      estadoInterno.tramaHex = trama.tramaHex;
      estadoInterno.conectada = true;
      estadoInterno.ultimoError = null;
      estadoInterno.advertencia = null;
      return construirLectura();
    } catch (err) {
      estadoInterno.estable = false;
      estadoInterno.ultimoError = err instanceof Error ? err.message : String(err);
      throw err;
    }
  }

  if (estadoInterno.modo === 'SERIE_SYSTEL' && !controladorSerial.estaAbierto()) {
    const msg = 'El puerto COM de la balanza se desconectó. Volvé a conectarla desde el panel de balanza.';
    estadoInterno.conectada = false;
    estadoInterno.estable = false;
    estadoInterno.ultimoError = msg;
    throw new ErrorOperacion(msg, 503);
  }

  const urlBridge = process.env.BALANZA_URL?.trim();
  const fetchFn = (globalThis as unknown as {
    fetch?: (url: string) => Promise<{ ok: boolean; json: () => Promise<Record<string, unknown>> }>;
  }).fetch;

  if (urlBridge && typeof fetchFn === 'function') {
    try {
      const respuesta = await fetchFn(urlBridge);
      if (respuesta.ok) {
        const datos = await respuesta.json();
        const brutoExterno = Number(datos.pesoBruto ?? datos.peso);
        if (Number.isFinite(brutoExterno) && brutoExterno >= 0 && brutoExterno <= PESO_MAXIMO_KG) {
          estadoInterno.pesoBruto = redondearPeso(brutoExterno);
        }
        if (datos.tara !== undefined) {
          const taraExterna = Number(datos.tara);
          if (Number.isFinite(taraExterna) && taraExterna >= 0 && taraExterna <= PESO_MAXIMO_KG) {
            estadoInterno.tara = redondearPeso(taraExterna);
          }
        }
        if (typeof datos.estable === 'boolean') {
          estadoInterno.estable = datos.estable;
        }
        estadoInterno.conectada = datos.conectada !== false;
        estadoInterno.modo = 'SERIE_LOCAL';
      }
    } catch {
      // Si el puente local no responde, mantiene la última lectura del conector local
    }
  }

  return construirLectura();
}

export async function aplicarTaraBalanza(body?: unknown): Promise<LecturaBalanza> {
  const sinValorExplicito =
    body === undefined ||
    body === null ||
    (typeof body === 'object' &&
      !Array.isArray(body) &&
      ((body as Record<string, unknown>).tara === undefined ||
        (body as Record<string, unknown>).tara === null ||
        (body as Record<string, unknown>).tara === ''));

  // Si está conectada por puerto serie real y pide tarar el plato actual, refresca el peso primero
  if (sinValorExplicito && estadoInterno.modo === 'SERIE_SYSTEL' && controladorSerial.estaAbierto()) {
    try {
      const trama = await controladorSerial.consultarPeso();
      estadoInterno.pesoBruto = trama.pesoKg;
      estadoInterno.estable = trama.estable;
      estadoInterno.negativo = trama.negativo;
      estadoInterno.tramaCruda = trama.tramaCruda;
      estadoInterno.tramaHex = trama.tramaHex;
    } catch {
      // Si falla la lectura puntual, usa el último pesoBruto conocido
    }
  }

  if (body === undefined || body === null) {
    estadoInterno.tara = Math.max(0, estadoInterno.pesoBruto);
    return construirLectura();
  }

  const b = objeto(body);
  if (b.tara === undefined || b.tara === null || b.tara === '') {
    estadoInterno.tara = Math.max(0, estadoInterno.pesoBruto);
  } else {
    estadoInterno.tara = validarPesoKg(b.tara, 'tara');
  }

  return construirLectura();
}

export async function ponerCeroBalanza(): Promise<LecturaBalanza> {
  if (
    estadoInterno.modo === 'SERIE_SYSTEL' &&
    controladorSerial.estaAbierto() &&
    soportaCeroRemotoActual()
  ) {
    const res = await controladorSerial.enviarCeroRemoto();
    if (!res.ok) {
      throw new ErrorOperacion(`La balanza no confirmó el cero remoto (respuesta: "${res.respuesta}").`, 502);
    }
    estadoInterno.pesoBruto = 0;
    estadoInterno.tara = 0;
    estadoInterno.estable = true;
    estadoInterno.negativo = false;
    estadoInterno.ultimoError = null;
    estadoInterno.advertencia = null;
    return construirLectura();
  }

  return aplicarTaraBalanza({});
}

export async function simularLecturaBalanza(body: unknown): Promise<LecturaBalanza> {
  const b = objeto(body);
  const valorBruto = b.pesoBruto !== undefined ? b.pesoBruto : b.peso;
  if (valorBruto === undefined) {
    throw new ErrorOperacion('Debe indicar el campo pesoBruto para simular la lectura.');
  }

  if (controladorSerial.estaAbierto()) {
    await controladorSerial.desconectar();
  }

  estadoInterno.pesoBruto = validarPesoKg(valorBruto, 'pesoBruto');
  estadoInterno.negativo = false;

  if (b.tara !== undefined && b.tara !== null && b.tara !== '') {
    estadoInterno.tara = validarPesoKg(b.tara, 'tara');
  }

  if (b.estable !== undefined) {
    if (typeof b.estable !== 'boolean') {
      throw new ErrorOperacion('El campo estable debe ser booleano.');
    }
    estadoInterno.estable = b.estable;
  } else {
    estadoInterno.estable = true;
  }

  if (b.conectada !== undefined) {
    if (typeof b.conectada !== 'boolean') {
      throw new ErrorOperacion('El campo conectada debe ser booleano.');
    }
    estadoInterno.conectada = b.conectada;
  } else {
    estadoInterno.conectada = true;
  }

  estadoInterno.tramaCruda = null;
  estadoInterno.tramaHex = null;
  estadoInterno.ultimoError = null;
  estadoInterno.advertencia = null;
  estadoInterno.modo = 'SIMULADO';
  return construirLectura();
}
