import { ErrorOperacion, objeto } from './validacion.js';

export type ModoBalanza = 'SERIE_LOCAL' | 'SIMULADO';

export interface LecturaBalanza {
  peso: number;
  pesoNeto: number;
  pesoBruto: number;
  tara: number;
  ultimoPeso: number;
  unidad: 'kg';
  estable: boolean;
  conectada: boolean;
  modo: ModoBalanza;
  puerto: string;
  baudRate: number;
  protocolo: string;
  timestamp: string;
}

interface EstadoInternoBalanza {
  pesoBruto: number;
  tara: number;
  estable: boolean;
  conectada: boolean;
  modo: ModoBalanza;
}

const PESO_POR_DEFECTO = 2.45;
const PESO_MAXIMO_KG = 500;

const estadoInterno: EstadoInternoBalanza = {
  pesoBruto: PESO_POR_DEFECTO,
  tara: 0,
  estable: true,
  conectada: true,
  modo: 'SERIE_LOCAL'
};

function redondearPeso(valor: number): number {
  return Number(valor.toFixed(3));
}

function obtenerPuerto(): string {
  return process.env.BALANZA_PUERTO?.trim() || 'COM1';
}

function obtenerBaudRate(): number {
  const configurado = Number(process.env.BALANZA_BAUDRATE);
  return Number.isFinite(configurado) && configurado > 0 ? configurado : 9600;
}

function obtenerProtocolo(): string {
  return process.env.BALANZA_PROTOCOLO?.trim() || 'KRETZ_SYSTEL_CONTINUO';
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
    estable: estadoInterno.estable,
    conectada: estadoInterno.conectada,
    modo: estadoInterno.modo,
    puerto: obtenerPuerto(),
    baudRate: obtenerBaudRate(),
    protocolo: obtenerProtocolo(),
    timestamp: new Date().toISOString()
  };
}

export function reiniciarBalanza(): LecturaBalanza {
  estadoInterno.pesoBruto = PESO_POR_DEFECTO;
  estadoInterno.tara = 0;
  estadoInterno.estable = true;
  estadoInterno.conectada = true;
  estadoInterno.modo = 'SERIE_LOCAL';
  return construirLectura();
}

export async function obtenerEstadoBalanza(): Promise<LecturaBalanza> {
  return construirLectura();
}

export async function leerPesoBalanza(pesoQuery?: unknown): Promise<LecturaBalanza> {
  if (pesoQuery !== undefined && pesoQuery !== null && pesoQuery !== '') {
    estadoInterno.pesoBruto = validarPesoKg(pesoQuery, 'peso');
    estadoInterno.estable = true;
    estadoInterno.conectada = true;
    return construirLectura();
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
  if (body === undefined || body === null) {
    estadoInterno.tara = estadoInterno.pesoBruto;
    return construirLectura();
  }

  const b = objeto(body);
  if (b.tara === undefined || b.tara === null || b.tara === '') {
    estadoInterno.tara = estadoInterno.pesoBruto;
  } else {
    estadoInterno.tara = validarPesoKg(b.tara, 'tara');
  }

  return construirLectura();
}

export async function simularLecturaBalanza(body: unknown): Promise<LecturaBalanza> {
  const b = objeto(body);
  const valorBruto = b.pesoBruto !== undefined ? b.pesoBruto : b.peso;
  if (valorBruto === undefined) {
    throw new ErrorOperacion('Debe indicar el campo pesoBruto para simular la lectura.');
  }

  estadoInterno.pesoBruto = validarPesoKg(valorBruto, 'pesoBruto');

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

  estadoInterno.modo = 'SIMULADO';
  return construirLectura();
}
