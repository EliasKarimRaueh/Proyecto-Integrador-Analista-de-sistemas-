import type { StockProducto } from '../../shared/services/operaciones'
import { normalize } from '../products/products'

export type CorteEstandarPollo = {
  clave: 'pata_muslo' | 'suprema' | 'alitas' | 'menudo'
  etiqueta: string
  proporcion: number
  keywords: string[]
}

export const MERMA_ESTANDAR_POLLO = 0.05
export const PESO_PROMEDIO_POLLO_KG = 2.5

export const RENDIMIENTO_ESTANDAR_POLLO: CorteEstandarPollo[] = [
  {
    clave: 'pata_muslo',
    etiqueta: 'Pata-muslo',
    proporcion: 0.38,
    keywords: ['pata', 'muslo', 'cuarto'],
  },
  {
    clave: 'suprema',
    etiqueta: 'Suprema / Pechuga',
    proporcion: 0.32,
    keywords: ['suprema', 'pechuga'],
  },
  {
    clave: 'alitas',
    etiqueta: 'Alitas',
    proporcion: 0.1,
    keywords: ['alita', 'ala'],
  },
  {
    clave: 'menudo',
    etiqueta: 'Menudos / Carcasa',
    proporcion: 0.15,
    keywords: ['menudo', 'carcasa', 'espinazo', 'hueso'],
  },
]

export type DerivadoEstimado = {
  productoId: string
  nombre: string
  etiquetaCorte: string
  proporcionAplicada: number
  kilos: number
  cantidadTexto: string
}

export type ResultadoRendimientoPollo = {
  kilosOrigen: number
  derivados: DerivadoEstimado[]
  mermaKg: number
  mermaTexto: string
}

function redondear2(n: number): number {
  return Math.round(n * 100) / 100
}

export function formatearKilosInput(n: number): string {
  const limpio = redondear2(Math.max(0, n))
  return String(limpio).replace('.', ',')
}

export function esProductoPolloEntero(nombre: string): boolean {
  const norm = normalize(nombre)
  return norm.includes('pollo') || norm.includes('entero') || norm.includes('cajon')
}

export function calcularKilosDesdeUnidades(unidades: number, pesoPromedioKg = PESO_PROMEDIO_POLLO_KG): number {
  if (!Number.isFinite(unidades) || unidades <= 0) return 0
  const promedio = Number.isFinite(pesoPromedioKg) && pesoPromedioKg > 0 ? pesoPromedioKg : PESO_PROMEDIO_POLLO_KG
  return redondear2(unidades * promedio)
}

/**
 * Calcula los pesos estimados de cada corte derivado y la merma estándar
 * a partir de los kilos de pollo entero a fraccionar y los productos de catálogo disponibles.
 */
export function calcularRendimientoEstimado(
  kilosOrigen: number,
  productosDisponibles: Pick<StockProducto, 'id' | 'nombre' | 'unidadVenta'>[],
  productoOrigenId?: number,
): ResultadoRendimientoPollo {
  const candidatos = productosDisponibles.filter(
    p => p.unidadVenta === 'KILOS' && (productoOrigenId === undefined || p.id !== productoOrigenId),
  )

  if (!Number.isFinite(kilosOrigen) || kilosOrigen <= 0 || candidatos.length === 0) {
    return {
      kilosOrigen: 0,
      derivados: [],
      mermaKg: 0,
      mermaTexto: '0',
    }
  }

  const usados = new Set<number>()
  const emparejados: {
    producto: Pick<StockProducto, 'id' | 'nombre' | 'unidadVenta'>
    corte: CorteEstandarPollo
  }[] = []

  for (const corte of RENDIMIENTO_ESTANDAR_POLLO) {
    const encontrado = candidatos.find(p => {
      if (usados.has(p.id)) return false
      const norm = normalize(p.nombre)
      return corte.keywords.some(kw => norm.includes(kw))
    })
    if (encontrado) {
      usados.add(encontrado.id)
      emparejados.push({ producto: encontrado, corte })
    }
  }

  // Si ningún producto coincidió por palabra clave, tomamos hasta 4 productos disponibles
  const baseCortes =
    emparejados.length > 0
      ? emparejados
      : candidatos.slice(0, 4).map((producto, idx) => ({
          producto,
          corte: RENDIMIENTO_ESTANDAR_POLLO[idx] ?? {
            clave: 'pata_muslo' as const,
            etiqueta: producto.nombre,
            proporcion: 1 / Math.min(candidatos.length, 4),
            keywords: [],
          },
        }))

  const todosLosCuatroPresentes = emparejados.length === RENDIMIENTO_ESTANDAR_POLLO.length
  const sumaProporcionesCortes = baseCortes.reduce((acc, item) => acc + item.corte.proporcion, 0)
  const proporcionAprovechableTotal = 1 - MERMA_ESTANDAR_POLLO // 0.95

  const mermaIdeal = redondear2(kilosOrigen * MERMA_ESTANDAR_POLLO)
  const kilosParaCortes = redondear2(Math.max(0, kilosOrigen - mermaIdeal))

  let acumuladoCortes = 0
  const derivados: DerivadoEstimado[] = baseCortes.map((item, idx) => {
    const esUltimo = idx === baseCortes.length - 1
    const proporcionEfectiva = todosLosCuatroPresentes
      ? item.corte.proporcion
      : redondear2((item.corte.proporcion / sumaProporcionesCortes) * proporcionAprovechableTotal)

    const kilos = esUltimo
      ? redondear2(Math.max(0, kilosParaCortes - acumuladoCortes))
      : redondear2(
          todosLosCuatroPresentes
            ? kilosOrigen * item.corte.proporcion
            : kilosParaCortes * (item.corte.proporcion / sumaProporcionesCortes),
        )
    acumuladoCortes = redondear2(acumuladoCortes + kilos)

    return {
      productoId: String(item.producto.id),
      nombre: item.producto.nombre,
      etiquetaCorte: item.corte.etiqueta,
      proporcionAplicada: proporcionEfectiva,
      kilos,
      cantidadTexto: formatearKilosInput(kilos),
    }
  })

  const mermaKg = redondear2(Math.max(0, kilosOrigen - acumuladoCortes))

  return {
    kilosOrigen,
    derivados,
    mermaKg,
    mermaTexto: formatearKilosInput(mermaKg),
  }
}
