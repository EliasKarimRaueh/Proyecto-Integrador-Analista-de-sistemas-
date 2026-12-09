import { apiRequest } from './api'

export type ModoBalanza = 'SERIE_SYSTEL' | 'SERIE_LOCAL' | 'SERIE' | 'SIMULADO' | 'SIMULADA' | 'TCP' | 'LOCAL'

export type ProtocoloBalanza =
  | 'SYSTEL_CROMA_0707'
  | 'SYSTEL_CROMA_07'
  | 'SYSTEL_PASSER'
  | 'ASCII_CONTINUO'

export type DefinicionProtocoloBalanza = {
  id: ProtocoloBalanza
  nombre: string
  descripcion: string
  baudRateDefecto: number
  comandoHex: string | null
  soportaCeroRemoto: boolean
}

export type PuertoSerialInfo = {
  path: string
  friendlyName: string
  manufacturer: string | null
  serialNumber: string | null
  pnpId: string | null
  esVirtual: boolean
}

export type ListadoPuertosBalanza = {
  puertos: PuertoSerialInfo[]
  protocolos: DefinicionProtocoloBalanza[]
  conexionActual: {
    conectada: boolean
    puerto: string
    protocolo: string
    baudRate: number
    modo: ModoBalanza
  }
}

export type LecturaBalanza = {
  peso: number
  pesoBruto: number
  tara: number
  unidad: 'kg'
  unidadOriginal?: 'kg' | 'lb'
  estable: boolean
  negativo?: boolean
  modo: ModoBalanza
  conectada: boolean
  puerto: string
  baudRate?: number
  protocolo?: string
  soportaCeroRemoto?: boolean
  tramaCruda?: string | null
  tramaHex?: string | null
  ultimoError?: string | null
  advertencia?: string | null
  timestamp: string
}

export type EstadoBalanza = LecturaBalanza & {
  marca?: string
}

export const PROTOCOLOS_SYSTEL_DEFECTO: readonly DefinicionProtocoloBalanza[] = [
  {
    id: 'SYSTEL_CROMA_0707',
    nombre: 'Protocolo 1 - Systel Croma / Clipse / Bumer (07 07)',
    descripcion: 'Consulta con dos bytes 07 07 a 9600 8N1 (ej. 000018eX).',
    baudRateDefecto: 9600,
    comandoHex: '07 07',
    soportaCeroRemoto: false,
  },
  {
    id: 'SYSTEL_CROMA_07',
    nombre: 'Protocolo 2 - Systel Croma / Clipse / Bumer (07)',
    descripcion: 'Consulta con un byte 07 a 9600 8N1 (ej. 00018e).',
    baudRateDefecto: 9600,
    comandoHex: '07',
    soportaCeroRemoto: false,
  },
  {
    id: 'SYSTEL_PASSER',
    nombre: 'Protocolo 3 - Systel Passer (BA / Z · 115200)',
    descripcion: 'Consulta con BA y puesta a cero con Z a 115200 8N1.',
    baudRateDefecto: 115200,
    comandoHex: '42 41 (BA)',
    soportaCeroRemoto: true,
  },
  {
    id: 'ASCII_CONTINUO',
    nombre: 'ASCII Continuo genérico (Kretz / Systel)',
    descripcion: 'Escucha pasiva de tramas continuas a 9600 8N1.',
    baudRateDefecto: 9600,
    comandoHex: null,
    soportaCeroRemoto: false,
  },
]

const LIBRA_A_KG = 0.45359237
const PESO_INICIAL_DEFECTO = 2.45

let estadoLocal: EstadoBalanza = {
  peso: PESO_INICIAL_DEFECTO,
  pesoBruto: PESO_INICIAL_DEFECTO,
  tara: 0,
  unidad: 'kg',
  unidadOriginal: 'kg',
  estable: true,
  negativo: false,
  modo: 'SIMULADA',
  conectada: true,
  puerto: 'COM1 (Kretz / Systel)',
  baudRate: 9600,
  protocolo: 'SYSTEL_CROMA_0707',
  soportaCeroRemoto: false,
  tramaCruda: null,
  tramaHex: null,
  ultimoError: null,
  advertencia: null,
  marca: 'Systel Croma / Clipse / Bumer',
  timestamp: new Date().toISOString(),
}

type ListenerBalanza = (lectura: EstadoBalanza) => void
const listeners = new Set<ListenerBalanza>()

function redondearPeso(valor: number): number {
  const limpio = Math.round(Math.max(0, valor) * 1000) / 1000
  return Object.is(limpio, -0) ? 0 : limpio
}

function redondearConSigno(valor: number): number {
  const limpio = Math.round(valor * 1000) / 1000
  return Object.is(limpio, -0) ? 0 : limpio
}

function notificarCambio() {
  for (const listener of listeners) {
    listener({ ...estadoLocal })
  }
}

export function esModoSerialReal(modo: ModoBalanza): boolean {
  return modo === 'SERIE_SYSTEL' || modo === 'SERIE'
}

export function suscribirBalanza(listener: ListenerBalanza): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function obtenerLecturaActualBalanza(): EstadoBalanza {
  return { ...estadoLocal }
}

export function reiniciarBalanzaLocal(pesoInicial = PESO_INICIAL_DEFECTO): EstadoBalanza {
  const limpio = redondearPeso(pesoInicial)
  estadoLocal = {
    peso: limpio,
    pesoBruto: limpio,
    tara: 0,
    unidad: 'kg',
    unidadOriginal: 'kg',
    estable: true,
    negativo: false,
    modo: 'SIMULADA',
    conectada: true,
    puerto: 'COM1 (Kretz / Systel)',
    baudRate: 9600,
    protocolo: 'SYSTEL_CROMA_0707',
    soportaCeroRemoto: false,
    tramaCruda: null,
    tramaHex: null,
    ultimoError: null,
    advertencia: null,
    marca: 'Systel Croma / Clipse / Bumer',
    timestamp: new Date().toISOString(),
  }
  notificarCambio()
  return { ...estadoLocal }
}

export function formatearPesoBalanza(peso: number): string {
  const limpio = redondearPeso(peso)
  return String(limpio).replace('.', ',')
}

/**
 * Interpreta tramas de balanzas Systel (Protocolo 1 `000018eX`, Protocolo 2 `00018e`,
 * Protocolo 3 Passer `0000900kg0000000e`) y tramas ASCII estándar (Kretz / Toledo).
 */
export function parsearTramaBalanza(trama: string): { peso: number; estable: boolean } | null {
  const segmentos: string[] = []
  let actual = ''
  for (const char of trama) {
    const code = char.charCodeAt(0)
    if (code === 0 || code === 2 || code === 3 || code === 10 || code === 13) {
      if (actual.trim()) segmentos.push(actual.trim())
      actual = ''
    } else if (code >= 32 && code !== 127) {
      actual += char
    }
  }
  if (actual.trim()) segmentos.push(actual.trim())

  for (let i = segmentos.length - 1; i >= 0; i--) {
    const texto = segmentos[i]!
    // Sobrecarga / fuera de rango Passer
    if (/^-{4,}\s*(kg|lb)?$/i.test(texto)) return null

    // Protocolo 3 (Passer): "0000900kg0000000e", "0000900kg0000000i", "0001000lb0000000e"
    const matchPasser = texto.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(kg|lb)\s*\d*\s*([ei])$/i)
    if (matchPasser) {
      const crudo = matchPasser[1]!
      const unidad = matchPasser[2]!.toLowerCase()
      const estable = matchPasser[3]!.toLowerCase() === 'e'
      const numero = Number(crudo.replace(',', '.'))
      if (!Number.isFinite(numero) || numero < 0) return null
      const valorUnidad = /[.,]/.test(crudo) ? numero : numero / 1000
      const pesoKg = unidad === 'lb' ? valorUnidad * LIBRA_A_KG : valorUnidad
      return { peso: redondearPeso(pesoKg), estable }
    }

    // Protocolos 1 y 2 (Systel Croma / Clipse / Bumer): "000018eX", "00018e", "001250iX"
    const matchCroma = texto.match(/^([+-]?\s*\d{1,7}|[+-]?\s*\d+[.,]\d+)\s*([ei])(.{0,2})?$/i)
    if (matchCroma) {
      const crudo = matchCroma[1]!.replace(/\s+/g, '')
      const estable = matchCroma[2]!.toLowerCase() === 'e'
      const numero = Number(crudo.replace(',', '.'))
      if (!Number.isFinite(numero) || numero < 0) return null
      const pesoKg = /[.,]/.test(crudo) ? numero : numero / 1000
      return { peso: redondearPeso(pesoKg), estable }
    }

    // ASCII estándar (Kretz / Toledo): "ST,GS,+002.450kg", "US,NT,+001.125kg", "2,450"
    const inestable = /\bUS\b|INESTABLE/i.test(texto)
    const match = texto.match(/([+-]?\d+(?:[.,]\d+)?)\s*(kg|lb|g)?/i)
    if (match) {
      const numero = Number(match[1]!.replace(',', '.'))
      if (!Number.isFinite(numero) || numero < 0) return null
      const unidad = match[2]?.toLowerCase()
      const pesoKg =
        unidad === 'g' ? numero / 1000 : unidad === 'lb' ? numero * LIBRA_A_KG : numero
      return {
        peso: redondearPeso(pesoKg),
        estable: !inestable,
      }
    }
  }

  return null
}

function normalizarLectura(raw: unknown): EstadoBalanza {
  const datos = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const tara = Number.isFinite(Number(datos.tara)) ? redondearPeso(Number(datos.tara)) : estadoLocal.tara
  const brutoCandidato = datos.pesoBruto ?? datos.peso ?? datos.pesoNeto
  const pesoBruto = Number.isFinite(Number(brutoCandidato))
    ? redondearConSigno(Number(brutoCandidato))
    : estadoLocal.pesoBruto
  const netoCandidato = datos.peso ?? datos.pesoNeto
  const peso = Number.isFinite(Number(netoCandidato))
    ? redondearPeso(Number(netoCandidato))
    : redondearPeso(Math.max(0, pesoBruto - tara))

  estadoLocal = {
    ...estadoLocal,
    peso,
    pesoBruto,
    tara,
    unidad: 'kg',
    unidadOriginal: datos.unidadOriginal === 'lb' ? 'lb' : 'kg',
    estable: datos.estable !== undefined ? Boolean(datos.estable) : estadoLocal.estable,
    negativo: datos.negativo !== undefined ? Boolean(datos.negativo) : pesoBruto < 0,
    modo: (typeof datos.modo === 'string' ? (datos.modo as ModoBalanza) : estadoLocal.modo) || 'SIMULADA',
    conectada: datos.conectada !== undefined ? Boolean(datos.conectada) : true,
    puerto: typeof datos.puerto === 'string' && datos.puerto ? datos.puerto : estadoLocal.puerto,
    baudRate: Number.isFinite(Number(datos.baudRate)) ? Number(datos.baudRate) : estadoLocal.baudRate,
    protocolo: typeof datos.protocolo === 'string' && datos.protocolo ? datos.protocolo : estadoLocal.protocolo,
    soportaCeroRemoto:
      datos.soportaCeroRemoto !== undefined
        ? Boolean(datos.soportaCeroRemoto)
        : estadoLocal.soportaCeroRemoto,
    tramaCruda:
      datos.tramaCruda === null || typeof datos.tramaCruda === 'string'
        ? datos.tramaCruda
        : estadoLocal.tramaCruda,
    tramaHex:
      datos.tramaHex === null || typeof datos.tramaHex === 'string'
        ? datos.tramaHex
        : estadoLocal.tramaHex,
    ultimoError:
      datos.ultimoError === null || typeof datos.ultimoError === 'string'
        ? datos.ultimoError
        : null,
    advertencia:
      datos.advertencia === null || typeof datos.advertencia === 'string'
        ? datos.advertencia
        : null,
    timestamp:
      typeof datos.timestamp === 'string'
        ? datos.timestamp
        : typeof datos.fechaHora === 'string'
          ? datos.fechaHora
          : new Date().toISOString(),
  }
  notificarCambio()
  return { ...estadoLocal }
}

export async function listarPuertosBalanza(): Promise<ListadoPuertosBalanza> {
  const respuesta = await apiRequest<ListadoPuertosBalanza>('balanza/puertos')
  return {
    puertos: Array.isArray(respuesta?.puertos) ? respuesta.puertos : [],
    protocolos:
      Array.isArray(respuesta?.protocolos) && respuesta.protocolos.length > 0
        ? respuesta.protocolos
        : [...PROTOCOLOS_SYSTEL_DEFECTO],
    conexionActual: respuesta?.conexionActual ?? {
      conectada: false,
      puerto: estadoLocal.puerto,
      protocolo: estadoLocal.protocolo ?? 'SYSTEL_CROMA_0707',
      baudRate: estadoLocal.baudRate ?? 9600,
      modo: estadoLocal.modo,
    },
  }
}

export async function conectarBalanzaSerial(config: {
  puerto: string
  protocolo: ProtocoloBalanza
  baudRate?: number
}): Promise<EstadoBalanza> {
  const respuesta = await apiRequest<unknown>('balanza/conectar', {
    method: 'POST',
    body: JSON.stringify(config),
  })
  return normalizarLectura(respuesta)
}

export async function desconectarBalanzaSerial(): Promise<EstadoBalanza> {
  const respuesta = await apiRequest<unknown>('balanza/desconectar', {
    method: 'POST',
  })
  return normalizarLectura(respuesta)
}

export async function ponerCeroBalanza(): Promise<EstadoBalanza> {
  const respuesta = await apiRequest<unknown>('balanza/cero', {
    method: 'POST',
  })
  return normalizarLectura(respuesta)
}

export async function leerPesoBalanza(opciones?: {
  propagarErrorEnSerie?: boolean
}): Promise<LecturaBalanza> {
  try {
    const respuesta = await apiRequest<unknown>('balanza/peso')
    return normalizarLectura(respuesta)
  } catch (err) {
    if (estadoLocal.modo === 'SERIE_SYSTEL') {
      const msg = err instanceof Error ? err.message : 'No se pudo leer la balanza por puerto COM.'
      estadoLocal = {
        ...estadoLocal,
        estable: false,
        ultimoError: msg,
        timestamp: new Date().toISOString(),
      }
      notificarCambio()
      if (opciones?.propagarErrorEnSerie !== false) {
        throw err
      }
      return { ...estadoLocal }
    }

    estadoLocal = {
      ...estadoLocal,
      timestamp: new Date().toISOString(),
    }
    notificarCambio()
    return { ...estadoLocal }
  }
}

export async function obtenerEstadoBalanza(): Promise<EstadoBalanza> {
  try {
    const respuesta = await apiRequest<unknown>('balanza/estado')
    return normalizarLectura(respuesta)
  } catch {
    return { ...estadoLocal }
  }
}

export async function configurarTaraBalanza(tara?: number): Promise<LecturaBalanza> {
  const payload = tara !== undefined ? { tara: redondearPeso(tara) } : {}
  try {
    const respuesta = await apiRequest<unknown>('balanza/tara', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    return normalizarLectura(respuesta)
  } catch {
    const nuevaTara = tara !== undefined ? redondearPeso(tara) : redondearPeso(Math.max(0, estadoLocal.pesoBruto))
    const pesoNeto = redondearPeso(Math.max(0, estadoLocal.pesoBruto - nuevaTara))
    estadoLocal = {
      ...estadoLocal,
      tara: nuevaTara,
      peso: pesoNeto,
      timestamp: new Date().toISOString(),
    }
    notificarCambio()
    return { ...estadoLocal }
  }
}

export async function simularPesoBalanza(datos: {
  pesoBruto: number
  tara?: number
  estable?: boolean
}): Promise<LecturaBalanza> {
  const pesoBruto = redondearPeso(datos.pesoBruto)
  const tara = datos.tara !== undefined ? redondearPeso(datos.tara) : estadoLocal.tara
  const estable = datos.estable ?? true
  const peso = redondearPeso(Math.max(0, pesoBruto - tara))

  // Actualizamos primero en memoria para respuesta inmediata en UI
  estadoLocal = {
    ...estadoLocal,
    pesoBruto,
    tara,
    peso,
    estable,
    negativo: false,
    modo: 'SIMULADA',
    tramaCruda: null,
    tramaHex: null,
    ultimoError: null,
    advertencia: null,
    timestamp: new Date().toISOString(),
  }
  notificarCambio()

  try {
    const respuesta = await apiRequest<unknown>('balanza/simular', {
      method: 'POST',
      body: JSON.stringify({ pesoBruto, tara, estable }),
    })
    return normalizarLectura(respuesta)
  } catch {
    return { ...estadoLocal }
  }
}

type SerialPortLike = {
  open: (options: { baudRate: number; dataBits?: number; parity?: string; stopBits?: number }) => Promise<void>
  close: () => Promise<void>
  writable?: {
    getWriter: () => {
      write: (data: Uint8Array) => Promise<void>
      releaseLock: () => void
    }
  }
  readable?: {
    getReader: () => {
      read: () => Promise<{ value?: Uint8Array; done: boolean }>
      cancel: () => Promise<void>
      releaseLock: () => void
    }
  }
}

export function soportaWebSerial(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator
}

function comandoWebSerial(protocolo: ProtocoloBalanza): { bytes: Uint8Array | null; baudRate: number } {
  switch (protocolo) {
    case 'SYSTEL_CROMA_0707':
      return { bytes: new Uint8Array([0x07, 0x07]), baudRate: 9600 }
    case 'SYSTEL_CROMA_07':
      return { bytes: new Uint8Array([0x07]), baudRate: 9600 }
    case 'SYSTEL_PASSER':
      return { bytes: new TextEncoder().encode('BA'), baudRate: 115200 }
    case 'ASCII_CONTINUO':
      return { bytes: null, baudRate: 9600 }
  }
}

export async function leerDesdePuertoSerieWeb(
  protocolo: ProtocoloBalanza = 'SYSTEL_CROMA_0707',
): Promise<LecturaBalanza> {
  if (!soportaWebSerial()) {
    throw new Error('El navegador actual no soporta Web Serial API. Usá la conexión Systel COM del servidor.')
  }
  const navSerial = (navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }).serial
  const port = await navSerial.requestPort()
  const { bytes, baudRate } = comandoWebSerial(protocolo)
  await port.open({ baudRate, dataBits: 8, parity: 'none', stopBits: 1 })
  try {
    if (bytes && port.writable) {
      const writer = port.writable.getWriter()
      try {
        await writer.write(bytes)
      } finally {
        writer.releaseLock()
      }
    }

    const reader = port.readable?.getReader()
    if (!reader) throw new Error('No se pudo abrir el flujo de lectura del puerto serie.')
    try {
      const decoder = new TextDecoder('latin1')
      let acumulado = ''
      const limite = Date.now() + 1800

      while (Date.now() < limite) {
        const timeoutRestante = Math.max(50, limite - Date.now())
        const resultado = await Promise.race([
          reader.read(),
          new Promise<{ value?: Uint8Array; done: boolean; timeout?: boolean }>(resolve =>
            setTimeout(() => resolve({ done: true, timeout: true }), timeoutRestante),
          ),
        ])
        if ('timeout' in resultado && resultado.timeout) {
          await reader.cancel().catch(() => {})
          break
        }
        if (resultado.value) {
          acumulado += decoder.decode(resultado.value)
          const parseado = parsearTramaBalanza(acumulado)
          if (parseado) {
            estadoLocal = {
              ...estadoLocal,
              pesoBruto: parseado.peso,
              peso: redondearPeso(Math.max(0, parseado.peso - estadoLocal.tara)),
              estable: parseado.estable,
              negativo: false,
              modo: 'SERIE',
              puerto: 'WebSerial (COM Directo)',
              protocolo,
              baudRate,
              tramaCruda: acumulado.trim(),
              ultimoError: null,
              advertencia: null,
              timestamp: new Date().toISOString(),
            }
            notificarCambio()
            return { ...estadoLocal }
          }
        }
        if (resultado.done) break
      }

      const parseadoFinal = parsearTramaBalanza(acumulado)
      if (!parseadoFinal) {
        throw new Error('Sin respuesta válida de la balanza por WebSerial. Probá conectar desde Systel COM del servidor.')
      }
      estadoLocal = {
        ...estadoLocal,
        pesoBruto: parseadoFinal.peso,
        peso: redondearPeso(Math.max(0, parseadoFinal.peso - estadoLocal.tara)),
        estable: parseadoFinal.estable,
        negativo: false,
        modo: 'SERIE',
        puerto: 'WebSerial (COM Directo)',
        protocolo,
        baudRate,
        tramaCruda: acumulado.trim(),
        ultimoError: null,
        advertencia: null,
        timestamp: new Date().toISOString(),
      }
      notificarCambio()
      return { ...estadoLocal }
    } finally {
      reader.releaseLock()
    }
  } finally {
    await port.close().catch(() => {})
  }
}
