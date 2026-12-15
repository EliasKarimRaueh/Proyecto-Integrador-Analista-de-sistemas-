import { apiRequest } from './api'

export type PeriodoReporte = 'DIA' | 'SEMANA' | 'MES' | 'TRIMESTRE' | 'ANIO'
export type ComparacionReporte = '' | 'PERIODO_ANTERIOR' | 'ANIO_ANTERIOR'

export interface FiltrosReporteQuery {
  periodo?: PeriodoReporte
  desde?: string
  hasta?: string
  compararCon?: ComparacionReporte
  proveedorId?: number
  productoId?: number
  limite?: number
}

// ============================================================
// US 45: Reporte de Estado de Inventario y Alertas
// ============================================================

export interface ResumenStockReporte {
  totalProductos: number
  stockNormal: number
  stockCritico: number
  sinStock: number
  stockNegativo: number
}

export interface ProductoValorizadoReporte {
  productoId: number
  nombre: string
  tipoProductoNombre?: string
  unidadVenta: string
  stockActual: number
  costoUnitario: number
  valorTotal: number
  porcentajeValorTotal: number
}

export interface ValorizacionInventarioReporte {
  valorTotalInventario: number
  cantidadProductos: number
  cantidadProductosConStock: number
  cantidadProductosStockNegativo: number
  productos?: ProductoValorizadoReporte[]
}

export interface ValorizacionPorTipoReporte {
  tipoProductoId: number
  nombre: string
  cantidadProductos: number
  valorTotal: number
  porcentajeValorTotal: number
}

export interface CoberturaProductoReporte {
  productoId: number
  nombre: string
  unidadVenta: string
  tipoReposicion?: string
  stockActual: number
  consumoTotalPeriodo: number
  consumoPromedioDiario: number
  diasCobertura: number | null
  riesgoQuiebre: string | null
}

export interface RiesgoQuiebreProductoReporte {
  productoId: number
  nombre: string
  unidadVenta?: string
  tipoReposicion?: string
  stockActual: number
  consumoPromedioDiario: number
  diasCobertura: number | null
  cicloReposicionDias?: number
  nivelRiesgo?: string | null
  riesgoQuiebre?: string | null
}

export interface EvolucionMovimientoReporte {
  fecha: string
  cantidadMovimientos?: number
  ingresos?: number
  egresos?: number
  cantidadIngresos?: number
  cantidadEgresos?: number
}

export type SeveridadAlerta = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA'

export interface AlertaOperativaReporte {
  id: string
  categoria: string
  tipo: string
  severidad: SeveridadAlerta
  titulo: string
  mensaje: string
  entidadId?: number
  entidadNombre?: string
  valorActual?: number
  valorReferencia?: number
  unidad?: string
  fechaDeteccion: string
}

export interface PanelAlertasReporte {
  resumen: {
    total: number
    criticas: number
    altas: number
    medias: number
    bajas: number
  }
  alertas: AlertaOperativaReporte[]
}

export interface ReporteInventarioResponse {
  periodo?: { desde: string; hasta: string }
  resumenStock: ResumenStockReporte
  valorizacion: ValorizacionInventarioReporte
  valorizacionPorTipo: ValorizacionPorTipoReporte[]
  productosSinMovimiento?: Array<{ productoId: number; nombre: string; stockActual: number; unidadVenta: string }>
  cobertura: {
    datos: CoberturaProductoReporte[]
    total: number
  } | CoberturaProductoReporte[]
  riesgoQuiebre: RiesgoQuiebreProductoReporte[]
  evolucionMovimientos: EvolucionMovimientoReporte[]
  alertas: PanelAlertasReporte
}

// ============================================================
// US 46: Reporte de Compras y Evolución de Costos
// ============================================================

export interface ResumenComprasReporte {
  cantidadCompras: number
  importeTotal: number
  promedioPorCompra: number
  comprasPendientesRecepcion: number
  comprasRecibidas: number
  comprasPagadas: number
  comprasACuenta: number
}

export interface EvolucionCompraDiariaReporte {
  fecha: string
  cantidadCompras: number
  importeTotal: number
}

export interface CompraPorProveedorReporte {
  proveedorId: number
  proveedorNombre?: string
  nombreProveedor?: string
  cantidadCompras: number
  importeTotal: number
  porcentajeGasto: number
}

export interface ProductoMasCompradoReporte {
  productoId: number
  productoNombre?: string
  nombreProducto?: string
  unidadCompra: string
  cantidadTotal: number
  importeTotal: number
  cantidadCompras: number
}

export interface RegistroEvolucionCosto {
  compraId?: number
  proveedorId?: number
  proveedorNombre?: string
  fecha: string
  costoUnitario: number
  variacionPorcentual: number | null
}

export interface EvolucionCostoProductoReporte {
  productoId: number
  productoNombre?: string
  nombreProducto?: string
  unidadCompra: string
  registros?: RegistroEvolucionCosto[]
  historial?: RegistroEvolucionCosto[]
  // Soporte en caso de que el backend envíe ítems planos:
  compraId?: number
  proveedorId?: number
  proveedorNombre?: string
  fecha?: string
  costoUnitario?: number
  variacionPorcentual?: number | null
}

export interface CumplimientoPedidoReporte {
  cantidadPedidos: number
  evaluados: number
  proveedorId: number
  proveedorNombre?: string
  nombreProveedor?: string
  fechaPedido?: string
  fechaHora?: string
  estadoPedido?: string
  estado?: string
  porcentajeCumplimientoGlobal?: number | null
  porcentajeCumplimiento?: number | null
  detalles?: Array<unknown>
}

export interface ResumenProveedoresReporte {
  cantidadProveedores: number
  proveedoresConCuentaCorriente?: number
  cantidadConCuentaCorriente?: number
  proveedoresConDeuda?: number
  cantidadConDeuda?: number
  deudaTotalActual: number
  cantidadPagosRegistrados: number
  importeTotalPagosRegistrados?: number
  importeTotalRegistradoPagos?: number
  importeAplicadoDeudas?: number
}

export interface DeudaPorProveedorReporte {
  proveedorId: number
  proveedorNombre?: string
  nombreProveedor?: string
  cantidadCuentasPendientes: number
  deudaPendiente: number
}

export interface ResumenRecepcionesReporte {
  entregasPorProveedor?: Array<{ proveedorId: number; proveedorNombre: string; cantidad: number; promedioHoras: number }>
  totalRecepciones: number
  recepcionesCompletas: number
  recepcionesConDiferencias: number
  porcentajeCompletas?: number
  porcentajeConformidad?: number
  tiempoPromedioHoras?: number | null
  tiempoPromedioDias?: number | null
}

export interface ReporteComprasResponse {
  periodo?: { desde: string; hasta: string }
  resumenCompras: ResumenComprasReporte
  evolucionCompras: EvolucionCompraDiariaReporte[]
  comprasPorProveedor: CompraPorProveedorReporte[]
  productosMasComprados: ProductoMasCompradoReporte[]
  evolucionCostos: EvolucionCostoProductoReporte[]
  cumplimientoPedidos: CumplimientoPedidoReporte[]
  resumenProveedores: ResumenProveedoresReporte
  deudaPorProveedor: DeudaPorProveedorReporte[]
  recepciones: ResumenRecepcionesReporte
}

// ============================================================
// US 47: Estadísticas de Ventas y Mermas
// ============================================================

export interface ResumenVentasReporte {
  cantidadVentas: number
  facturacionTotal: number
  ticketPromedio: number
  unidadesVendidas: number
  ofertasVendidas?: number
  cantidadOfertasVendidas?: number
}

export interface FacturacionDiariaReporte {
  fecha: string
  cantidadVentas: number
  facturacion: number
  unidadesVendidas: number
  ofertasVendidas?: number
}

export interface HitoVentaDiaReporte {
  fecha: string
  facturacion: number
  cantidadVentas: number
}

export interface FacturacionPorHoraReporte {
  hora: number
  cantidadVentas: number
  facturacion: number
}

export interface RankingItemVentaReporte {
  id?: number
  productoId?: number
  ofertaId?: number
  nombre: string
  cantidadVendida: number
  facturacion: number
}

export interface ComparacionVentasReporte {
  actual: {
    cantidadVentas: number
    facturacionTotal: number
    ticketPromedio: number
  }
  anterior: {
    cantidadVentas: number
    facturacionTotal: number
    ticketPromedio: number
  }
  variacionPorcentual: {
    cantidadVentas: number | null
    facturacionTotal: number | null
    ticketPromedio: number | null
  }
}

export interface RentabilidadResumenReporte {
  ingresosTotales: number
  costoTotal: number
  margenBruto: number
  margenPorcentual: number | null
  cantidadVentas: number
  lineasSinCostoHistorico?: number
}

export interface RentabilidadPorProductoReporte {
  productoId: number
  nombre?: string
  productoNombre?: string
  cantidadVendida: number
  ingresos: number
  costoTotal?: number
  costo?: number
  margenBruto: number
  margenPorcentual: number | null
  lineasSinCostoHistorico?: number
}

export interface MermaPorCategoriaReporte {
  categoria: string
  etiqueta: string
  cantidadMovimientos: number
  kilos: number
  unidades: number
  costoEstimado: number
  porcentajeCosto: number
}

export interface EvolucionMermaDiariaReporte {
  fecha: string
  cantidadMovimientos: number
  kilos: number
  unidades: number
  costoEstimado: number
}

export interface RankingProductoMermaReporte {
  productoId: number
  nombre: string
  unidadVenta: string
  cantidadMovimientos: number
  cantidadPerdida: number
  costoEstimado: number
}

export interface ResumenMermasReporte {
  totalMovimientos: number
  totalKilosPerdidos: number
  totalUnidadesPerdidas: number
  costoTotalEstimado: number
  porCategoria: MermaPorCategoriaReporte[]
  evolucionDiaria: EvolucionMermaDiariaReporte[]
  rankingProductos: RankingProductoMermaReporte[]
}

export interface ReporteVentasMermasResponse {
  periodo?: { desde: string; hasta: string }
  ventas: {
    resumen: ResumenVentasReporte
    facturacionDiaria: FacturacionDiariaReporte[]
    mejorYPeorDia?: {
      mejorDia: HitoVentaDiaReporte | null
      peorDia: HitoVentaDiaReporte | null
    }
    mejorDia?: HitoVentaDiaReporte | null
    peorDia?: HitoVentaDiaReporte | null
    facturacionPorHora: FacturacionPorHoraReporte[]
    rankingProductos: RankingItemVentaReporte[]
    rankingOfertas: RankingItemVentaReporte[]
    comparacion: ComparacionVentasReporte | null
  }
  rentabilidadResumen?: RentabilidadResumenReporte
  rentabilidadPorProducto?: RentabilidadPorProductoReporte[]
  rentabilidad?: {
    resumen: RentabilidadResumenReporte
    porProducto: RentabilidadPorProductoReporte[]
  }
  mermas: ResumenMermasReporte
}

// ============================================================
// Helpers & API Client Functions
// ============================================================

function construirQueryReportes(filtros?: FiltrosReporteQuery): string {
  if (!filtros) return ''
  const params = new URLSearchParams()
  if (filtros.periodo) params.set('periodo', filtros.periodo)
  if (filtros.desde) params.set('desde', filtros.desde)
  if (filtros.hasta) params.set('hasta', filtros.hasta)
  if (filtros.compararCon) params.set('compararCon', filtros.compararCon)
  if (filtros.proveedorId !== undefined && Number.isFinite(filtros.proveedorId) && filtros.proveedorId > 0) {
    params.set('proveedorId', String(filtros.proveedorId))
  }
  if (filtros.productoId !== undefined && Number.isFinite(filtros.productoId) && filtros.productoId > 0) {
    params.set('productoId', String(filtros.productoId))
  }
  if (filtros.limite !== undefined && Number.isFinite(filtros.limite) && filtros.limite > 0) {
    params.set('limite', String(filtros.limite))
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export async function fetchReporteInventario(
  filtros?: FiltrosReporteQuery,
): Promise<ReporteInventarioResponse> {
  return apiRequest<ReporteInventarioResponse>(`reportes/inventario${construirQueryReportes(filtros)}`)
}

export async function fetchReporteCompras(
  filtros?: FiltrosReporteQuery,
): Promise<ReporteComprasResponse> {
  return apiRequest<ReporteComprasResponse>(`reportes/compras${construirQueryReportes(filtros)}`)
}

export async function fetchReporteVentasMermas(
  filtros?: FiltrosReporteQuery,
): Promise<ReporteVentasMermasResponse> {
  return apiRequest<ReporteVentasMermasResponse>(`reportes/ventas-mermas${construirQueryReportes(filtros)}`)
}

export interface EvolucionCostoProductoNormalizado {
  productoId: number
  productoNombre: string
  unidadCompra: string
  registros: RegistroEvolucionCosto[]
}

/**
 * Normaliza la estructura de evolución de costos ya sea que venga agrupada
 * con `registros` o `historial`, o como lista plana de eventos de compra.
 */
export function normalizarEvolucionCostos(
  items: EvolucionCostoProductoReporte[] | undefined | null,
): EvolucionCostoProductoNormalizado[] {
  if (!Array.isArray(items) || items.length === 0) return []

  const porProducto = new Map<number, EvolucionCostoProductoNormalizado>()

  for (const item of items) {
    const nombre = item.productoNombre ?? item.nombreProducto ?? `Producto #${item.productoId}`
    const unidad = item.unidadCompra || 'UNIDADES'
    const listaAnidada = item.registros ?? item.historial

    if (Array.isArray(listaAnidada)) {
      porProducto.set(item.productoId, {
        productoId: item.productoId,
        productoNombre: nombre,
        unidadCompra: unidad,
        registros: listaAnidada,
      })
    } else if (item.fecha !== undefined && item.costoUnitario !== undefined) {
      const existente = porProducto.get(item.productoId) ?? {
        productoId: item.productoId,
        productoNombre: nombre,
        unidadCompra: unidad,
        registros: [],
      }
      existente.registros.push({
        compraId: item.compraId,
        proveedorId: item.proveedorId,
        proveedorNombre: item.proveedorNombre,
        fecha: item.fecha,
        costoUnitario: item.costoUnitario,
        variacionPorcentual: item.variacionPorcentual ?? null,
      })
      porProducto.set(item.productoId, existente)
    }
  }

  return Array.from(porProducto.values())
}
