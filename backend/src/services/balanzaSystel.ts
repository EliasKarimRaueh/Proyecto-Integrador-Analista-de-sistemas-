import { SerialPort } from 'serialport';
import { ErrorOperacion } from './validacion.js';

export type ProtocoloBalanza =
  | 'SYSTEL_CROMA_0707'
  | 'SYSTEL_CROMA_07'
  | 'SYSTEL_PASSER'
  | 'ASCII_CONTINUO';

export interface DefinicionProtocoloBalanza {
  id: ProtocoloBalanza;
  nombre: string;
  descripcion: string;
  baudRateDefecto: number;
  comandoHex: string | null;
  soportaCeroRemoto: boolean;
}

export interface PuertoSerialInfo {
  path: string;
  friendlyName: string;
  manufacturer: string | null;
  serialNumber: string | null;
  pnpId: string | null;
  esVirtual: boolean;
}

export interface TramaBalanzaParseada {
  pesoKg: number;
  pesoOriginal: number;
  unidadOriginal: 'kg' | 'lb';
  estable: boolean;
  negativo: boolean;
  sobrecarga: boolean;
  protocoloDetectado: ProtocoloBalanza;
  tramaCruda: string;
  tramaHex: string;
}

export interface ConfiguracionConexionSerial {
  puerto: string;
  protocolo: ProtocoloBalanza;
  baudRate?: number;
  timeoutMs?: number;
}

export interface PuertoSerieLike {
  readonly isOpen: boolean;
  open(callback: (err: Error | null) => void): void;
  close(callback: (err: Error | null) => void): void;
  write(data: Buffer, callback: (err: Error | null | undefined) => void): boolean;
  drain(callback: (err: Error | null) => void): void;
  flush?(callback: (err: Error | null) => void): void;
  on(event: 'data', listener: (chunk: Buffer) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'close', listener: () => void): this;
  off?(event: 'data' | 'error' | 'close', listener: (...args: any[]) => void): this;
  removeListener(event: 'data' | 'error' | 'close', listener: (...args: any[]) => void): this;
}

export type FabricaPuertoSerie = (opciones: {
  path: string;
  baudRate: number;
  dataBits: 8;
  parity: 'none';
  stopBits: 1;
  autoOpen: false;
}) => PuertoSerieLike;

const LIBRA_A_KG = 0.45359237;
const TIMEOUT_DEFECTO_MS = 1500;
const QUIET_MS_POLL = 85;
const QUIET_MS_FAST = 25;

export const PROTOCOLOS_BALANZA: readonly DefinicionProtocoloBalanza[] = [
  {
    id: 'SYSTEL_CROMA_0707',
    nombre: 'Protocolo 1 - Systel Croma / Clipse / Bumer (07 07)',
    descripcion: 'Consulta con dos bytes 07 07 a 9600 8N1 (ej. 000018eX).',
    baudRateDefecto: 9600,
    comandoHex: '07 07',
    soportaCeroRemoto: false
  },
  {
    id: 'SYSTEL_CROMA_07',
    nombre: 'Protocolo 2 - Systel Croma / Clipse / Bumer (07)',
    descripcion: 'Consulta con un byte 07 a 9600 8N1 (ej. 00018e).',
    baudRateDefecto: 9600,
    comandoHex: '07',
    soportaCeroRemoto: false
  },
  {
    id: 'SYSTEL_PASSER',
    nombre: 'Protocolo 3 - Systel Passer (BA / Z · 115200)',
    descripcion: 'Consulta con BA y puesta a cero con Z a 115200 8N1.',
    baudRateDefecto: 115200,
    comandoHex: '42 41 (BA)',
    soportaCeroRemoto: true
  },
  {
    id: 'ASCII_CONTINUO',
    nombre: 'ASCII Continuo genérico (Kretz / Systel)',
    descripcion: 'Escucha pasiva de tramas continuas a 9600 8N1 (ej. ST,GS,+002.450kg).',
    baudRateDefecto: 9600,
    comandoHex: null,
    soportaCeroRemoto: false
  }
];

const PROTOCOLOS_SET = new Set<string>(PROTOCOLOS_BALANZA.map(p => p.id));

export function esProtocoloBalanza(valor: unknown): valor is ProtocoloBalanza {
  return typeof valor === 'string' && PROTOCOLOS_SET.has(valor.trim().toUpperCase());
}

export function normalizarProtocolo(valor: unknown, defecto: ProtocoloBalanza = 'SYSTEL_CROMA_0707'): ProtocoloBalanza {
  if (typeof valor !== 'string' || !valor.trim()) return defecto;
  const limpio = valor.trim().toUpperCase();
  if (limpio === 'PROTOCOLO_1' || limpio === 'P1' || limpio === '0707' || limpio === 'SYSTEL_CROMA_0707') {
    return 'SYSTEL_CROMA_0707';
  }
  if (limpio === 'PROTOCOLO_2' || limpio === 'P2' || limpio === '07' || limpio === 'SYSTEL_CROMA_07') {
    return 'SYSTEL_CROMA_07';
  }
  if (limpio === 'PROTOCOLO_3' || limpio === 'P3' || limpio === 'PASSER' || limpio === 'SYSTEL_PASSER') {
    return 'SYSTEL_PASSER';
  }
  if (limpio === 'ASCII_CONTINUO' || limpio === 'KRETZ_SYSTEL_CONTINUO' || limpio === 'CONTINUO') {
    return 'ASCII_CONTINUO';
  }
  throw new ErrorOperacion(
    `Protocolo de balanza no soportado: "${valor}". Valores válidos: SYSTEL_CROMA_0707, SYSTEL_CROMA_07, SYSTEL_PASSER, ASCII_CONTINUO.`
  );
}

export function obtenerDefinicionProtocolo(protocolo: ProtocoloBalanza): DefinicionProtocoloBalanza {
  return PROTOCOLOS_BALANZA.find(p => p.id === protocolo) ?? PROTOCOLOS_BALANZA[0]!;
}

export function obtenerComandoConsulta(protocolo: ProtocoloBalanza): Buffer | null {
  switch (protocolo) {
    case 'SYSTEL_CROMA_0707':
      return Buffer.from([0x07, 0x07]);
    case 'SYSTEL_CROMA_07':
      return Buffer.from([0x07]);
    case 'SYSTEL_PASSER':
      return Buffer.from('BA', 'ascii');
    case 'ASCII_CONTINUO':
      return null;
  }
}

export function formatearHex(buffer: Buffer): string {
  if (!buffer.length) return '';
  return Array.from(buffer, byte => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

function redondear3(valor: number): number {
  const redondeado = Math.round(valor * 1000) / 1000;
  return Object.is(redondeado, -0) ? 0 : redondeado;
}

function convertirAKg(valor: number, unidad: 'kg' | 'lb'): number {
  return redondear3(unidad === 'lb' ? valor * LIBRA_A_KG : valor);
}

function textoVisibleTrama(buffer: Buffer): string {
  return Array.from(buffer, byte => (byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ' '))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function extraerSegmentos(raw: Buffer): string[] {
  // Decodifica en latin1 para preservar 1 byte = 1 caracter (incluyendo checksums >= 0x80)
  // y separa por caracteres de control habituales (\r, \n, STX 0x02, ETX 0x03, NUL 0x00).
  const latin1 = raw.toString('latin1');
  const segmentos = latin1
    .split(/[\x00\x02\x03\r\n]+/)
    .map(seg =>
      Array.from(seg, ch => {
        const code = ch.charCodeAt(0);
        return code < 32 || code === 127 ? '' : ch;
      })
        .join('')
        .trim()
    )
    .filter(Boolean);

  if (segmentos.length > 0) return segmentos;
  const fallback = textoVisibleTrama(raw);
  return fallback ? [fallback] : [];
}

function parsearSegmento(
  segmento: string,
  tramaCruda: string,
  tramaHex: string,
  protocoloPreferido?: ProtocoloBalanza
): TramaBalanzaParseada | null {
  // 1. Protocolo 3 (Passer): fuera de rango / sobrecarga ("------kg" / "------lb")
  const matchSobrecarga = segmento.match(/^-{4,}\s*(kg|lb)?$/i);
  if (matchSobrecarga) {
    const unidad = (matchSobrecarga[1]?.toLowerCase() === 'lb' ? 'lb' : 'kg') as 'kg' | 'lb';
    return {
      pesoKg: 0,
      pesoOriginal: 0,
      unidadOriginal: unidad,
      estable: false,
      negativo: false,
      sobrecarga: true,
      protocoloDetectado: 'SYSTEL_PASSER',
      tramaCruda,
      tramaHex
    };
  }

  // 2. Protocolo 3 (Passer): ej. "0000900kg0000000e", "0000900kg0000000i", "-000020kg0000000e", "0001000lb0000000e"
  const matchPasser = segmento.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(kg|lb)\s*\d*\s*([ei])$/i);
  if (matchPasser) {
    const crudoNum = matchPasser[1]!;
    const unidad = matchPasser[2]!.toLowerCase() as 'kg' | 'lb';
    const estado = matchPasser[3]!.toLowerCase();
    const tieneDecimal = /[.,]/.test(crudoNum);
    const numero = Number(crudoNum.replace(',', '.'));
    if (!Number.isFinite(numero)) return null;
    const pesoOriginal = redondear3(tieneDecimal ? numero : numero / 1000);
    const pesoKg = convertirAKg(pesoOriginal, unidad);
    return {
      pesoKg,
      pesoOriginal,
      unidadOriginal: unidad,
      estable: estado === 'e',
      negativo: pesoKg < 0,
      sobrecarga: false,
      protocoloDetectado: 'SYSTEL_PASSER',
      tramaCruda,
      tramaHex
    };
  }

  // 3. Protocolos 1 y 2 (Systel Croma / Clipse / Bumer):
  //    Protocolo 1 (07 07): "000018eX", "-00018eX", "001250iK" (6 dígitos + e/i + 1 byte checksum/X)
  //    Protocolo 2 (07):    "00018e", "-0018i" (5 dígitos + e/i)
  //    También admite variante con separador decimal (ej. "002.450eX").
  const matchCroma = segmento.match(/^([+-]?\s*\d{1,7}|[+-]?\s*\d+[.,]\d+)\s*([ei])(.{0,2})?$/i);
  if (matchCroma) {
    const crudoNum = matchCroma[1]!.replace(/\s+/g, '');
    const estado = matchCroma[2]!.toLowerCase();
    const cola = matchCroma[3] ?? '';
    const tieneDecimal = /[.,]/.test(crudoNum);
    const numero = Number(crudoNum.replace(',', '.'));
    if (!Number.isFinite(numero)) return null;

    const pesoOriginal = redondear3(tieneDecimal ? numero : numero / 1000);
    const digitosSinSigno = crudoNum.replace(/^[+-]/, '').length;
    const protocoloDetectado: ProtocoloBalanza =
      protocoloPreferido === 'SYSTEL_CROMA_0707' || protocoloPreferido === 'SYSTEL_CROMA_07'
        ? protocoloPreferido
        : cola.length > 0 || digitosSinSigno >= 6
          ? 'SYSTEL_CROMA_0707'
          : 'SYSTEL_CROMA_07';

    return {
      pesoKg: pesoOriginal,
      pesoOriginal,
      unidadOriginal: 'kg',
      estable: estado === 'e',
      negativo: pesoOriginal < 0,
      sobrecarga: false,
      protocoloDetectado,
      tramaCruda,
      tramaHex
    };
  }

  // 4. Tramas ASCII estándar continuas (Kretz, Toledo, Systel continuo):
  //    Ej. "ST,GS,+002.450kg", "US,NT,+001.125kg", "02.450", "2,450"
  const inestable = /\bUS\b|INESTABLE/i.test(segmento);
  const matchGenerico = segmento.match(/([+-]?\d+(?:[.,]\d+)?)\s*(kg|lb|g)?/i);
  if (matchGenerico) {
    const crudoNum = matchGenerico[1]!;
    const unidadRaw = matchGenerico[2]?.toLowerCase();
    const numero = Number(crudoNum.replace(',', '.'));
    if (!Number.isFinite(numero)) return null;

    let pesoOriginal = numero;
    let unidadOriginal: 'kg' | 'lb' = 'kg';
    if (unidadRaw === 'g') {
      pesoOriginal = redondear3(numero / 1000);
    } else if (unidadRaw === 'lb') {
      unidadOriginal = 'lb';
      pesoOriginal = redondear3(numero);
    } else {
      pesoOriginal = redondear3(numero);
    }
    const pesoKg = convertirAKg(pesoOriginal, unidadOriginal);

    return {
      pesoKg,
      pesoOriginal,
      unidadOriginal,
      estable: !inestable,
      negativo: pesoKg < 0,
      sobrecarga: false,
      protocoloDetectado: 'ASCII_CONTINUO',
      tramaCruda,
      tramaHex
    };
  }

  return null;
}

/**
 * Interpreta una trama cruda proveniente de una balanza Systel (Croma/Clipse/Bumer/Passer)
 * o una balanza ASCII continua genérica.
 */
export function parsearTramaSystel(
  raw: Buffer | string,
  protocoloPreferido?: ProtocoloBalanza
): TramaBalanzaParseada | null {
  const buffer = typeof raw === 'string' ? Buffer.from(raw, 'latin1') : raw;
  if (!buffer.length) return null;

  const tramaHex = formatearHex(buffer);
  const tramaCruda = textoVisibleTrama(buffer);
  const segmentos = extraerSegmentos(buffer);

  // Recorre desde el último segmento hacia atrás para quedarse con la lectura más reciente
  for (let i = segmentos.length - 1; i >= 0; i--) {
    const segmento = segmentos[i]!;
    const resultado = parsearSegmento(segmento, segmento, tramaHex, protocoloPreferido);
    if (resultado) return resultado;
  }

  if (tramaCruda) {
    return parsearSegmento(tramaCruda, tramaCruda, tramaHex, protocoloPreferido);
  }

  return null;
}

function esTramaListaParaResolver(buffer: Buffer, protocolo: ProtocoloBalanza): 'inmediata' | 'rapida' | 'incompleta' {
  if (!buffer.length) return 'incompleta';
  const texto = buffer.toString('latin1');

  if (protocolo === 'SYSTEL_PASSER') {
    if (/^[\x00-\x1f]*-{4,}\s*(kg|lb)/i.test(texto)) return 'inmediata';
    if (/[+-]?\d+(?:[.,]\d+)?\s*(kg|lb)\s*\d*\s*[ei]/i.test(texto)) return 'inmediata';
    return 'incompleta';
  }

  if (protocolo === 'SYSTEL_CROMA_0707') {
    // Respuesta típica: 000018eX (8 bytes: 6 dígitos + e/i + 1 byte checksum/X)
    if (/[+-]?\s*\d{1,7}[ei][\r\n]/i.test(texto)) return 'inmediata';
    if (/[+-]?\s*\d{1,7}[ei]./is.test(texto)) return 'rapida';
    return 'incompleta';
  }

  if (protocolo === 'SYSTEL_CROMA_07') {
    // Respuesta típica: 00018e (6 bytes: 5 dígitos + e/i)
    if (/[+-]?\s*\d{1,7}[ei][\r\n]/i.test(texto)) return 'inmediata';
    if (/[+-]?\s*\d{1,7}[ei]/i.test(texto)) return 'rapida';
    return 'incompleta';
  }

  // ASCII_CONTINUO: esperar delimitador de fin de línea o ETX con trama válida
  if (/[\r\n\x03]/.test(texto) && parsearTramaSystel(buffer, protocolo)) {
    return 'inmediata';
  }
  return 'incompleta';
}

function traducirErrorPuerto(err: unknown, puerto: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/access is denied|eacces|ebusy|locked/i.test(msg)) {
    return `El puerto ${puerto} está ocupado por otra aplicación. Si usás com0com y el emulador Systel, asegurate de elegir el puerto opuesto del par (ej. Emulador en COM10 y AvixSoft en COM11).`;
  }
  if (/file not found|cannot find|enoent|no such file/i.test(msg)) {
    return `No se encontró el puerto ${puerto}. Verificá que el par virtual de com0com esté creado o que el cable USB-Serie esté conectado.`;
  }
  return `Error de comunicación con el puerto ${puerto}: ${msg}`;
}

function ordenarPuertos(a: PuertoSerialInfo, b: PuertoSerialInfo): number {
  const numA = /^COM(\d+)$/i.exec(a.path);
  const numB = /^COM(\d+)$/i.exec(b.path);
  if (numA && numB) return Number(numA[1]) - Number(numB[1]);
  return a.path.localeCompare(b.path);
}

export async function listarPuertosSerie(): Promise<PuertoSerialInfo[]> {
  try {
    const lista = await SerialPort.list();
    return lista
      .map(info => {
        const friendlyName =
          (info as { friendlyName?: string }).friendlyName ||
          [info.path, info.manufacturer].filter(Boolean).join(' · ') ||
          info.path;
        const descripcion = `${friendlyName} ${info.manufacturer ?? ''} ${info.pnpId ?? ''}`;
        return {
          path: info.path,
          friendlyName,
          manufacturer: info.manufacturer ?? null,
          serialNumber: info.serialNumber ?? null,
          pnpId: info.pnpId ?? null,
          esVirtual: /com0com|virtual|cn[ca]/i.test(descripcion)
        };
      })
      .sort(ordenarPuertos);
  } catch (err) {
    throw new ErrorOperacion(
      `No se pudieron listar los puertos COM del sistema: ${err instanceof Error ? err.message : String(err)}`,
      500
    );
  }
}

const fabricaSerialPorDefecto: FabricaPuertoSerie = opciones =>
  new SerialPort({
    path: opciones.path,
    baudRate: opciones.baudRate,
    dataBits: opciones.dataBits,
    parity: opciones.parity,
    stopBits: opciones.stopBits,
    autoOpen: false
  }) as unknown as PuertoSerieLike;

export class ControladorSerialBalanza {
  private puertoInstancia: PuertoSerieLike | null = null;
  private puertoActual = '';
  private protocoloActual: ProtocoloBalanza = 'SYSTEL_CROMA_0707';
  private baudRateActual = 9600;
  private timeoutMsActual = TIMEOUT_DEFECTO_MS;
  private ultimoError: string | null = null;
  private cola: Promise<unknown> = Promise.resolve();
  private fabrica: FabricaPuertoSerie;
  private onDesconexionExterna?: (motivo: string) => void;

  constructor(fabrica: FabricaPuertoSerie = fabricaSerialPorDefecto) {
    this.fabrica = fabrica;
  }

  configurarFabrica(fabrica: FabricaPuertoSerie): void {
    this.fabrica = fabrica;
  }

  registrarOnDesconexion(cb: (motivo: string) => void): void {
    this.onDesconexionExterna = cb;
  }

  estaAbierto(): boolean {
    return Boolean(this.puertoInstancia?.isOpen);
  }

  obtenerConfiguracion() {
    return {
      abierto: this.estaAbierto(),
      puerto: this.puertoActual,
      protocolo: this.protocoloActual,
      baudRate: this.baudRateActual,
      timeoutMs: this.timeoutMsActual,
      ultimoError: this.ultimoError
    };
  }

  private encolar<T>(tarea: () => Promise<T>): Promise<T> {
    const siguiente = this.cola.then(tarea, tarea);
    this.cola = siguiente.then(
      () => undefined,
      () => undefined
    );
    return siguiente;
  }

  async conectar(config: ConfiguracionConexionSerial): Promise<void> {
    const puerto = config.puerto.trim();
    if (!puerto) {
      throw new ErrorOperacion('Debe especificar un puerto COM válido (por ejemplo COM11).', 400);
    }
    const protocolo = normalizarProtocolo(config.protocolo);
    const def = obtenerDefinicionProtocolo(protocolo);
    const baudRate =
      config.baudRate && Number.isFinite(config.baudRate) && config.baudRate > 0
        ? Math.round(config.baudRate)
        : def.baudRateDefecto;
    const timeoutMs =
      config.timeoutMs && Number.isFinite(config.timeoutMs) && config.timeoutMs >= 200
        ? Math.round(config.timeoutMs)
        : TIMEOUT_DEFECTO_MS;

    return this.encolar(async () => {
      await this.cerrarInterno();

      const instancia = this.fabrica({
        path: puerto,
        baudRate,
        dataBits: 8,
        parity: 'none',
        stopBits: 1,
        autoOpen: false
      });

      await new Promise<void>((resolve, reject) => {
        instancia.open(err => {
          if (err) {
            reject(new ErrorOperacion(traducirErrorPuerto(err, puerto), 503));
            return;
          }
          resolve();
        });
      });

      instancia.on('error', err => {
        this.ultimoError = traducirErrorPuerto(err, puerto);
      });

      instancia.on('close', () => {
        if (this.puertoInstancia === instancia) {
          this.puertoInstancia = null;
          this.onDesconexionExterna?.(`El puerto ${puerto} se cerró.`);
        }
      });

      this.puertoInstancia = instancia;
      this.puertoActual = puerto;
      this.protocoloActual = protocolo;
      this.baudRateActual = baudRate;
      this.timeoutMsActual = timeoutMs;
      this.ultimoError = null;
    });
  }

  async desconectar(): Promise<void> {
    return this.encolar(() => this.cerrarInterno());
  }

  private async cerrarInterno(): Promise<void> {
    const instancia = this.puertoInstancia;
    this.puertoInstancia = null;
    if (!instancia || !instancia.isOpen) return;

    await new Promise<void>(resolve => {
      instancia.close(() => resolve());
    });
  }

  async consultarPeso(): Promise<TramaBalanzaParseada> {
    return this.encolar(async () => {
      const instancia = this.puertoInstancia;
      if (!instancia || !instancia.isOpen) {
        throw new ErrorOperacion(
          'La balanza no está conectada a ningún puerto COM. Conectala desde el panel de balanza.',
          503
        );
      }

      const protocolo = this.protocoloActual;
      const puerto = this.puertoActual;
      const timeoutMs = this.timeoutMsActual;
      const comando = obtenerComandoConsulta(protocolo);

      // Limpia bytes residuales del buffer antes de consultar
      if (comando && typeof instancia.flush === 'function') {
        await new Promise<void>(resolve => instancia.flush!(() => resolve()));
      }

      const bufferRecibido = await new Promise<Buffer>((resolve, reject) => {
        let acumulado = Buffer.alloc(0);
        let finalizado = false;
        let quietTimer: ReturnType<typeof setTimeout> | null = null;
        let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

        const limpiar = () => {
          if (quietTimer) clearTimeout(quietTimer);
          if (timeoutTimer) clearTimeout(timeoutTimer);
          instancia.removeListener('data', onData);
          instancia.removeListener('error', onError);
          instancia.removeListener('close', onClose);
        };

        const terminarOk = () => {
          if (finalizado) return;
          finalizado = true;
          limpiar();
          resolve(acumulado);
        };

        const terminarError = (error: Error) => {
          if (finalizado) return;
          finalizado = true;
          limpiar();
          reject(error);
        };

        const onData = (chunk: Buffer) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          acumulado = Buffer.concat([acumulado, buf]);

          const estadoTrama = esTramaListaParaResolver(acumulado, protocolo);
          if (estadoTrama === 'inmediata') {
            terminarOk();
            return;
          }

          if (quietTimer) clearTimeout(quietTimer);
          const espera = estadoTrama === 'rapida' ? QUIET_MS_FAST : QUIET_MS_POLL;
          quietTimer = setTimeout(() => {
            if (parsearTramaSystel(acumulado, protocolo)) {
              terminarOk();
            }
          }, espera);
        };

        const onError = (err: Error) => {
          terminarError(new ErrorOperacion(traducirErrorPuerto(err, puerto), 503));
        };

        const onClose = () => {
          terminarError(
            new ErrorOperacion(`Se perdió la conexión con el puerto ${puerto}.`, 503)
          );
        };

        instancia.on('data', onData);
        instancia.on('error', onError);
        instancia.on('close', onClose);

        timeoutTimer = setTimeout(() => {
          if (acumulado.length > 0 && parsearTramaSystel(acumulado, protocolo)) {
            terminarOk();
            return;
          }
          const def = obtenerDefinicionProtocolo(protocolo);
          const detalleParcial =
            acumulado.length > 0
              ? ` Datos recibidos sin formato válido: "${textoVisibleTrama(acumulado)}" (HEX: ${formatearHex(acumulado)}).`
              : '';
          terminarError(
            new ErrorOperacion(
              `Sin respuesta de la balanza en ${puerto} (${def.nombre}). Verificá que el emulador o la balanza estén iniciados con el mismo protocolo y velocidad.${detalleParcial}`,
              504
            )
          );
        }, timeoutMs);

        if (comando) {
          instancia.write(comando, err => {
            if (err) {
              terminarError(new ErrorOperacion(traducirErrorPuerto(err, puerto), 503));
              return;
            }
            instancia.drain(drainErr => {
              if (drainErr) {
                terminarError(new ErrorOperacion(traducirErrorPuerto(drainErr, puerto), 503));
              }
            });
          });
        }
      });

      const parseada = parsearTramaSystel(bufferRecibido, protocolo);
      if (!parseada) {
        const msg = `Trama no reconocida desde ${puerto}: "${textoVisibleTrama(bufferRecibido)}" (HEX: ${formatearHex(bufferRecibido)}). Verificá que el protocolo coincida con la balanza.`;
        this.ultimoError = msg;
        throw new ErrorOperacion(msg, 502);
      }

      if (parseada.sobrecarga) {
        const msg = `La balanza en ${puerto} informó fuera de rango / sobrecarga (${parseada.tramaCruda}).`;
        this.ultimoError = msg;
        throw new ErrorOperacion(msg, 422);
      }

      this.ultimoError = null;
      return parseada;
    });
  }

  async enviarCeroRemoto(): Promise<{ ok: boolean; respuesta: string }> {
    return this.encolar(async () => {
      const instancia = this.puertoInstancia;
      if (!instancia || !instancia.isOpen) {
        throw new ErrorOperacion('La balanza no está conectada a ningún puerto COM.', 503);
      }
      if (this.protocoloActual !== 'SYSTEL_PASSER') {
        throw new ErrorOperacion(
          'El comando remoto de cero (Z) sólo está disponible en Protocolo 3 (Systel Passer). Para Croma usá la función de Tara.',
          400
        );
      }

      const puerto = this.puertoActual;
      const timeoutMs = this.timeoutMsActual;
      if (typeof instancia.flush === 'function') {
        await new Promise<void>(resolve => instancia.flush!(() => resolve()));
      }

      const respuestaBuf = await new Promise<Buffer>((resolve, reject) => {
        let acumulado = Buffer.alloc(0);
        let finalizado = false;
        let quietTimer: ReturnType<typeof setTimeout> | null = null;
        let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

        const limpiar = () => {
          if (quietTimer) clearTimeout(quietTimer);
          if (timeoutTimer) clearTimeout(timeoutTimer);
          instancia.removeListener('data', onData);
          instancia.removeListener('error', onError);
          instancia.removeListener('close', onClose);
        };

        const terminarOk = () => {
          if (finalizado) return;
          finalizado = true;
          limpiar();
          resolve(acumulado);
        };

        const terminarError = (error: Error) => {
          if (finalizado) return;
          finalizado = true;
          limpiar();
          reject(error);
        };

        const onData = (chunk: Buffer) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          acumulado = Buffer.concat([acumulado, buf]);
          if (/OK/i.test(acumulado.toString('latin1'))) {
            terminarOk();
            return;
          }
          if (quietTimer) clearTimeout(quietTimer);
          quietTimer = setTimeout(() => terminarOk(), QUIET_MS_POLL);
        };

        const onError = (err: Error) =>
          terminarError(new ErrorOperacion(traducirErrorPuerto(err, puerto), 503));
        const onClose = () =>
          terminarError(new ErrorOperacion(`Se perdió la conexión con el puerto ${puerto}.`, 503));

        instancia.on('data', onData);
        instancia.on('error', onError);
        instancia.on('close', onClose);

        timeoutTimer = setTimeout(() => {
          terminarError(
            new ErrorOperacion(`La balanza Passer en ${puerto} no confirmó el comando de cero (Z).`, 504)
          );
        }, timeoutMs);

        instancia.write(Buffer.from('Z', 'ascii'), err => {
          if (err) {
            terminarError(new ErrorOperacion(traducirErrorPuerto(err, puerto), 503));
            return;
          }
          instancia.drain(drainErr => {
            if (drainErr) {
              terminarError(new ErrorOperacion(traducirErrorPuerto(drainErr, puerto), 503));
            }
          });
        });
      });

      const respuesta = textoVisibleTrama(respuestaBuf);
      return { ok: /OK/i.test(respuesta), respuesta };
    });
  }
}
