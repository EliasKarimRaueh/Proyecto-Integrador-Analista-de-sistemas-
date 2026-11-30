import { apiRequest } from './api'

export type ModoBalanza = 'SIMULADA' | 'SERIE' | 'TCP' | 'LOCAL'

export type LecturaBalanza = {
  peso: number
  pesoBruto: number
  tara: number
  unidad: 'kg'
  estable: boolean
  modo: ModoBalanza
  conectada: boolean
  puerto: string
  timestamp: string
}

export type EstadoBalanza = LecturaBalanza & {
  protocolo?: string
  marca?: string
}

const PESO_INICIAL_DEFECTO = 2.45

let estadoLocal: EstadoBalanza = {
  peso: PESO_INICIAL_DEFECTO,
  pesoBruto: PESO_INICIAL_DEFECTO,
  tara: 0,
  unidad: 'kg',
  estable: true,
  modo: 'SIMULADA',
  conectada: true,
  puerto: 'COM1 (Kretz / Systel)',
  protocolo: 'ASCII Continuo',
  marca: 'Kretz Report / Systel Cuora',
  timestamp: new Date().toISOString(),
}

type ListenerBalanza = (lectura: EstadoBalanza) => void
const listeners = new Set<ListenerBalanza>()

function redondearPeso(valor: number): number {
  return Math.round(Math.max(0, valor) * 1000) / 1000
}

function notificarCambio() {
  for (const listener of listeners) {
    listener({ ...estadoLocal })
  }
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
    estable: true,
    modo: 'SIMULADA',
    conectada: true,
    puerto: 'COM1 (Kretz / Systel)',
    protocolo: 'ASCII Continuo',
    marca: 'Kretz Report / Systel Cuora',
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
 * Interpreta tramas estándar de balanzas comerciales (Kretz, Systel, Toledo)
 * Ejemplos: "ST,GS,+002.450kg", "US,NT,+001.250kg", "\x0202.450\x03", "2,450"
 */
export function parsearTramaBalanza(trama: string): { peso: number; estable: boolean } | null {
  const texto = Array.from(trama, char => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : char
  }).join('').trim()
  if (!texto) return null
  const inestable = /\bUS\b|INESTABLE/i.test(texto)
  const match = texto.match(/([+-]?\d+(?:[.,]\d+)?)\s*(?:kg|g)?/i)
  if (!match) return null
  const numero = Number(match[1].replace(',', '.'))
  if (!Number.isFinite(numero) || numero < 0) return null
  return {
    peso: redondearPeso(numero),
    estable: !inestable,
  }
}

function normalizarLectura(raw: unknown): EstadoBalanza {
  const datos = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const tara = Number.isFinite(Number(datos.tara)) ? redondearPeso(Number(datos.tara)) : estadoLocal.tara
  const brutoCandidato = datos.pesoBruto ?? datos.peso ?? datos.pesoNeto
  const pesoBruto = Number.isFinite(Number(brutoCandidato))
    ? redondearPeso(Number(brutoCandidato))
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
    estable: datos.estable !== undefined ? Boolean(datos.estable) : estadoLocal.estable,
    modo: (typeof datos.modo === 'string' ? (datos.modo as ModoBalanza) : estadoLocal.modo) || 'SIMULADA',
    conectada: datos.conectada !== undefined ? Boolean(datos.conectada) : true,
    puerto: typeof datos.puerto === 'string' && datos.puerto ? datos.puerto : estadoLocal.puerto,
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

export async function leerPesoBalanza(): Promise<LecturaBalanza> {
  try {
    const respuesta = await apiRequest<unknown>('balanza/peso')
    return normalizarLectura(respuesta)
  } catch {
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
  const nuevaTara = tara !== undefined ? redondearPeso(tara) : 0
  try {
    const respuesta = await apiRequest<unknown>('balanza/tara', {
      method: 'POST',
      body: JSON.stringify({ tara: nuevaTara }),
    })
    return normalizarLectura(respuesta)
  } catch {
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
    modo: 'SIMULADA',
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
  open: (options: { baudRate: number }) => Promise<void>
  close: () => Promise<void>
  readable?: {
    getReader: () => {
      read: () => Promise<{ value?: Uint8Array; done: boolean }>
      releaseLock: () => void
    }
  }
}

export function soportaWebSerial(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator
}

export async function leerDesdePuertoSerieWeb(): Promise<LecturaBalanza> {
  if (!soportaWebSerial()) {
    throw new Error('El navegador actual no soporta Web Serial API. Usando conexión de balanza del servidor.')
  }
  const navSerial = (navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }).serial
  const port = await navSerial.requestPort()
  await port.open({ baudRate: 9600 })
  try {
    const reader = port.readable?.getReader()
    if (!reader) throw new Error('No se pudo abrir el flujo de lectura del puerto serie.')
    try {
      const { value } = await reader.read()
      const decoder = new TextDecoder()
      const texto = value ? decoder.decode(value) : ''
      const parseado = parsearTramaBalanza(texto)
      if (!parseado) throw new Error('Trama de balanza no reconocida.')
      estadoLocal = {
        ...estadoLocal,
        pesoBruto: parseado.peso,
        peso: redondearPeso(Math.max(0, parseado.peso - estadoLocal.tara)),
        estable: parseado.estable,
        modo: 'SERIE',
        puerto: 'WebSerial (COM Directo)',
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
