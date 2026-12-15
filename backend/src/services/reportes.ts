import { Op } from 'sequelize';
import Producto from 'polleria-database/models/Producto';
import MovimientoStock from 'polleria-database/models/MovimientoStock';
import ReportesRepository from 'polleria-database/repositories/reportesRepository';
import { obtenerRangoFechas } from 'polleria-database/repositories/reportes/utils/filtrosReportes';
import { AlertaService } from 'polleria-database/services/alertaServices';
import type { FiltrosPeriodo } from 'polleria-database/types/reportes.types';
import { ErrorOperacion, id } from './validacion.js';

export type PeriodoReporte = NonNullable<FiltrosPeriodo['periodo']>;
export type ComparacionReporte = NonNullable<FiltrosPeriodo['compararCon']>;

export interface FiltrosReporteRequest {
  filtros: FiltrosPeriodo;
  proveedorId?: number;
  productoId?: number;
  limite: number;
}

export type CategoriaMerma =
  | 'MERMA_DESPOSTE'
  | 'MERMA_OPERATIVA'
  | 'PERDIDA'
  | 'VENCIMIENTO'
  | 'ROTURA'
  | 'AJUSTE_NEGATIVO'
  | 'OTRO_EGRESO';

export interface MermaPorCategoria {
  categoria: CategoriaMerma;
  etiqueta: string;
  cantidadMovimientos: number;
  kilos: number;
  unidades: number;
  costoEstimado: number;
  porcentajeCosto: number;
}

export interface EvolucionDiariaMerma {
  fecha: string;
  cantidadMovimientos: number;
  kilos: number;
  unidades: number;
  costoEstimado: number;
}

export interface RankingProductoMerma {
  productoId: number;
  nombre: string;
  unidadVenta: string;
  cantidadMovimientos: number;
  cantidadPerdida: number;
  costoEstimado: number;
}

export interface EstadisticasMermas {
  totalMovimientos: number;
  totalKilosPerdidos: number;
  totalUnidadesPerdidas: number;
  costoTotalEstimado: number;
  porCategoria: MermaPorCategoria[];
  evolucionDiaria: EvolucionDiariaMerma[];
  rankingProductos: RankingProductoMerma[];
}

export interface ReporteInventarioResponse {
  resumenStock: unknown;
  valorizacion: unknown;
  valorizacionPorTipo: unknown[];
  cobertura: unknown;
  productosSinMovimiento: unknown[];
  riesgoQuiebre: unknown[];
  evolucionMovimientos: unknown[];
  alertas: Awaited<ReturnType<AlertaService['obtenerAlertasActivas']>>;
}

export interface ReporteComprasResponse {
  resumenCompras: {
    cantidadCompras: number;
    importeTotal: number;
    promedioPorCompra: number;
    comprasPendientesRecepcion: number;
    comprasRecibidas: number;
    comprasPagadas: number;
    comprasAcuenta: number;
  };
  evolucionCompras: Array<{
    fecha: string;
    cantidadCompras: number;
    importeTotal: number;
  }>;
  comprasPorProveedor: Array<{
    proveedorId: number;
    proveedor: string;
    cantidadCompras: number;
    importeTotal: number;
    porcentajeDelGasto: number;
  }>;
  productosMasComprados: Array<{
    productoId: number;
    producto: string;
    unidad: string;
    cantidadTotal: number;
    importeTotal: number;
    cantidadCompras: number;
  }>;
  evolucionCostos: Array<{
    productoId: number;
    producto: string;
    unidad: string;
    fecha: Date;
    importeUnitario: number;
    variacionPorcentual: number | null;
  }>;
  cumplimientoPedidos: unknown[];
  resumenProveedores: {
    cantidadProveedores: number;
    cantidadProveedoresConCuentaCorriente: number;
    cantidadProveedoresConDeuda: number;
    deudaTotal: number;
    pagosRegistrados: number;
    importePagosRegistrados: number;
    importeAplicadoADeudas: number;
    importePendienteDeAplicacion: number;
  };
  deudaPorProveedor: Array<{
    proveedorId: number;
    proveedor: string;
    cantidadCuentasPendientes: number;
    deudaPendiente: number;
  }>;
  recepciones: unknown;
}

export interface ReporteVentasMermasResponse {
  ventas: unknown;
  rentabilidadResumen: {
    ingresos: number;
    costo: number;
    margenBruto: number;
    margenPorcentual: number;
    cantidadVentas: number;
    cantidadProductos: number;
    cantidadOfertas: number;
    lineasSinCostoHistorico: number;
  };
  rentabilidadPorProducto: Array<{
    productoId: number;
    nombre: string;
    cantidadVendida: number;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    lineasSinCostoHistorico: number;
  }>;
  rentabilidadEvolucion: Array<{
    fecha: string;
    ingresos: number;
    costo: number | null;
    margenBruto: number | null;
    margenPorcentual: number | null;
    lineasSinCostoHistorico: number;
  }>;
  productosVendidosJuntos: unknown[];
  mermas: EstadisticasMermas;
}

const PERIODOS_VALIDOS: readonly PeriodoReporte[] = [
  'DIA',
  'SEMANA',
  'MES',
  'TRIMESTRE',
  'ANIO'
];

const COMPARACIONES_VALIDAS: readonly ComparacionReporte[] = [
  'PERIODO_ANTERIOR',
  'ANIO_ANTERIOR'
];

const ETIQUETAS_MERMA: Record<CategoriaMerma, string> = {
  MERMA_DESPOSTE: 'Merma por desposte',
  MERMA_OPERATIVA: 'Merma operativa',
  PERDIDA: 'Pérdida',
  VENCIMIENTO: 'Vencimiento',
  ROTURA: 'Rotura',
  AJUSTE_NEGATIVO: 'Ajuste negativo',
  OTRO_EGRESO: 'Otro egreso'
};

let reportesRepositoryInstance: ReportesRepository | null = null;
let alertaServiceInstance: AlertaService | null = null;

export function obtenerReportesRepository(): ReportesRepository {
  if (!reportesRepositoryInstance) {
    reportesRepositoryInstance = new ReportesRepository();
  }
  return reportesRepositoryInstance;
}

export function obtenerAlertaService(): AlertaService {
  if (!alertaServiceInstance) {
    alertaServiceInstance = new AlertaService(obtenerReportesRepository());
  }
  return alertaServiceInstance;
}

export function configurarDependenciasReportes(deps: {
  reportesRepository?: ReportesRepository | null;
  alertaService?: AlertaService | null;
}): void {
  if (deps.reportesRepository !== undefined) {
    reportesRepositoryInstance = deps.reportesRepository;
  }
  if (deps.alertaService !== undefined) {
    alertaServiceInstance = deps.alertaService;
  }
}

function redondear(valor: number, decimales = 2): number {
  return Number(valor.toFixed(decimales));
}

function obtenerFechaArgentina(fecha: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Cordoba',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(fecha);

  const anio = partes.find(p => p.type === 'year')?.value ?? '1970';
  const mes = partes.find(p => p.type === 'month')?.value ?? '01';
  const dia = partes.find(p => p.type === 'day')?.value ?? '01';
  return `${anio}-${mes}-${dia}`;
}

function parsearFechaQuery(valor: unknown, campo: string): Date | undefined {
  if (valor === undefined || valor === null || valor === '') {
    return undefined;
  }
  if (
    typeof valor !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(valor.trim()) ||
    Number.isNaN(Date.parse(valor.trim()))
  ) {
    throw new ErrorOperacion(`El filtro ${campo} debe ser una fecha ISO 8601 válida.`);
  }
  const textoFecha = valor.trim();
  const soloFecha = textoFecha.slice(0, 10);
  const calendario = new Date(`${soloFecha}T00:00:00.000Z`);
  if (
    Number.isNaN(calendario.getTime()) ||
    calendario.toISOString().slice(0, 10) !== soloFecha
  ) {
    throw new ErrorOperacion(`El filtro ${campo} contiene una fecha de calendario inválida.`);
  }
  // Si viene solo YYYY-MM-DD, usamos las 03:00 UTC (medianoche de Argentina) para que obtenerPartesFecha conserve el día exacto.
  if (textoFecha.length === 10) {
    return new Date(`${soloFecha}T03:00:00.000Z`);
  }
  return new Date(textoFecha);
}

export function parsearFiltrosReporte(
  query: Record<string, unknown> = {}
): FiltrosReporteRequest {
  const desde = parsearFechaQuery(query.desde ?? query.fechaDesde, 'desde');
  const hasta = parsearFechaQuery(query.hasta ?? query.fechaHasta, 'hasta');

  if (desde && hasta && desde > hasta) {
    throw new ErrorOperacion('La fecha desde no puede ser posterior a la fecha hasta.');
  }

  let periodo: PeriodoReporte | undefined;
  if (query.periodo !== undefined && query.periodo !== null && query.periodo !== '') {
    const p = String(query.periodo).trim().toUpperCase() as PeriodoReporte;
    if (!PERIODOS_VALIDOS.includes(p)) {
      throw new ErrorOperacion(
        'El período debe ser DIA, SEMANA, MES, TRIMESTRE o ANIO.'
      );
    }
    periodo = p;
  } else if (!desde && !hasta) {
    periodo = 'MES';
  }

  let compararCon: ComparacionReporte | undefined;
  if (
    query.compararCon !== undefined &&
    query.compararCon !== null &&
    query.compararCon !== ''
  ) {
    const c = String(query.compararCon).trim().toUpperCase() as ComparacionReporte;
    if (!COMPARACIONES_VALIDAS.includes(c)) {
      throw new ErrorOperacion(
        'El parámetro compararCon debe ser PERIODO_ANTERIOR o ANIO_ANTERIOR.'
      );
    }
    compararCon = c;
  }

  const proveedorId =
    query.proveedorId !== undefined && query.proveedorId !== ''
      ? id(query.proveedorId, 'proveedorId')
      : undefined;

  const productoId =
    query.productoId !== undefined && query.productoId !== ''
      ? id(query.productoId, 'productoId')
      : undefined;

  const limite =
    query.limite !== undefined && query.limite !== ''
      ? id(query.limite, 'limite')
      : 10;

  if (limite > 200) {
    throw new ErrorOperacion('El parámetro limite no puede superar 200.');
  }

  const filtros: FiltrosPeriodo = {
    ...(desde ? { desde } : {}),
    ...(hasta ? { hasta } : {}),
    ...(periodo ? { periodo } : {}),
    ...(compararCon ? { compararCon } : {})
  };

  return {
    filtros,
    proveedorId,
    productoId,
    limite
  };
}

export function clasificarMotivoMerma(motivoRaw: string | null | undefined): CategoriaMerma | null {
  const motivo = (motivoRaw ?? '').trim();

  if (/^DESP:/i.test(motivo)) {
    if (/:E(\b|:|\s|$)/i.test(motivo)) {
      // Egreso de producto origen que se transforma en cortes durante el desposte (no es pérdida)
      return null;
    }
    if (/:M(\b|:|\s|$)/i.test(motivo)) {
      return 'MERMA_DESPOSTE';
    }
  }

  if (/^MERMA:/i.test(motivo)) {
    return 'MERMA_OPERATIVA';
  }
  if (/^PERDIDA:/i.test(motivo)) {
    return 'PERDIDA';
  }
  if (/^VENCIMIENTO:/i.test(motivo)) {
    return 'VENCIMIENTO';
  }
  if (/^ROTURA:/i.test(motivo)) {
    return 'ROTURA';
  }
  if (/^(AJUSTE_NEGATIVO|AJUSTE|INVENTARIO):/i.test(motivo)) {
    return 'AJUSTE_NEGATIVO';
  }

  return 'OTRO_EGRESO';
}

type MovimientoMermaCrudo = {
  id?: number;
  productoId: number;
  fechaHora: Date | string;
  tipo: string;
  cantMovimiento: number | string;
  motivo?: string | null;
  ventaId?: number | null;
  producto?: {
    id?: number;
    nombre?: string;
    unidadVenta?: string;
    costoActual?: number | string;
  } | null;
  get?: (key: string) => unknown;
};

async function consultarMovimientosEgresoEnRango(desde?: Date, hastaExclusivo?: Date): Promise<MovimientoMermaCrudo[]> {
  const where: Record<string, unknown> = {
    tipo: 'EGRESO',
    ventaId: null
  };

  if (desde || hastaExclusivo) {
    where.fechaHora = {
      ...(desde ? { [Op.gte]: desde } : {}),
      ...(hastaExclusivo ? { [Op.lt]: hastaExclusivo } : {})
    };
  }

  const modelo = MovimientoStock as unknown as {
    findAll?: (opts: unknown) => Promise<MovimientoMermaCrudo[]>;
    findAndCountAll?: (opts: unknown) => Promise<{ rows: MovimientoMermaCrudo[]; count: number }>;
  };

  const opciones = {
    where,
    order: [['fechaHora', 'ASC']]
  };

  if (typeof modelo.findAll === 'function') {
    return (await modelo.findAll(opciones)) ?? [];
  }

  if (typeof modelo.findAndCountAll === 'function') {
    const res = await modelo.findAndCountAll(opciones);
    return res?.rows ?? [];
  }

  return [];
}

async function consultarMapaProductos(ids: number[]): Promise<Map<number, { nombre: string; unidadVenta: string; costoActual: number }>> {
  const unicos = [...new Set(ids)].filter(n => Number.isInteger(n) && n > 0);
  const mapa = new Map<number, { nombre: string; unidadVenta: string; costoActual: number }>();

  if (unicos.length === 0) {
    return mapa;
  }

  const modelo = Producto as unknown as {
    findAll?: (opts: unknown) => Promise<Array<{ id: number; nombre: string; unidadVenta: string; costoActual: number | string }>>;
    findAndCountAll?: (opts: unknown) => Promise<{ rows: Array<{ id: number; nombre: string; unidadVenta: string; costoActual: number | string }> }>;
  };

  const opciones = {
    where: { id: { [Op.in]: unicos } }
  };

  let filas: Array<{ id: number; nombre: string; unidadVenta: string; costoActual: number | string }> = [];
  if (typeof modelo.findAll === 'function') {
    filas = (await modelo.findAll(opciones)) ?? [];
  } else if (typeof modelo.findAndCountAll === 'function') {
    const res = await modelo.findAndCountAll(opciones);
    filas = res?.rows ?? [];
  }

  for (const p of filas) {
    mapa.set(Number(p.id), {
      nombre: p.nombre ?? `Producto ${p.id}`,
      unidadVenta: p.unidadVenta ?? 'KILOS',
      costoActual: Number(p.costoActual ?? 0)
    });
  }

  return mapa;
}

export async function obtenerEstadisticasMermas(
  filtros: FiltrosPeriodo = {}
): Promise<EstadisticasMermas> {
  const filtrosEfectivos: FiltrosPeriodo =
    filtros.desde || filtros.hasta || filtros.periodo
      ? filtros
      : { periodo: 'MES' };

  const rango = obtenerRangoFechas(filtrosEfectivos);
  const movimientos = await consultarMovimientosEgresoEnRango(
    rango.desde,
    rango.hastaExclusivo
  );

  // Filtramos defensivamente en memoria por si el mock no aplicó el where de Sequelize
  const candidatos = movimientos.filter(mov => {
    if (mov.tipo !== 'EGRESO') return false;
    if (mov.ventaId !== null && mov.ventaId !== undefined) return false;
    const fecha = new Date(mov.fechaHora);
    if (rango.desde && fecha < rango.desde) return false;
    if (rango.hastaExclusivo && fecha >= rango.hastaExclusivo) return false;
    return true;
  });

  const idsFaltantes: number[] = [];
  for (const mov of candidatos) {
    const prodAsociado =
      mov.producto ??
      (typeof mov.get === 'function'
        ? (mov.get('producto') as MovimientoMermaCrudo['producto'])
        : null);
    if (!prodAsociado) {
      idsFaltantes.push(Number(mov.productoId));
    }
  }

  const productosPorId = await consultarMapaProductos(idsFaltantes);

  let totalMovimientos = 0;
  let totalKilosPerdidos = 0;
  let totalUnidadesPerdidas = 0;
  let costoTotalEstimado = 0;

  const porCategoriaMap = new Map<
    CategoriaMerma,
    {
      categoria: CategoriaMerma;
      etiqueta: string;
      cantidadMovimientos: number;
      kilos: number;
      unidades: number;
      costoEstimado: number;
    }
  >();

  const evolucionMap = new Map<
    string,
    {
      fecha: string;
      cantidadMovimientos: number;
      kilos: number;
      unidades: number;
      costoEstimado: number;
    }
  >();

  const rankingMap = new Map<
    number,
    {
      productoId: number;
      nombre: string;
      unidadVenta: string;
      cantidadMovimientos: number;
      cantidadPerdida: number;
      costoEstimado: number;
    }
  >();

  for (const mov of candidatos) {
    const categoria = clasificarMotivoMerma(mov.motivo);
    if (categoria === null) {
      continue;
    }

    const cantidad = Math.abs(Number(mov.cantMovimiento));
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      continue;
    }

    const prodEmb =
      mov.producto ??
      (typeof mov.get === 'function'
        ? (mov.get('producto') as MovimientoMermaCrudo['producto'])
        : null);

    const productoId = Number(mov.productoId);
    const infoProd = prodEmb
      ? {
          nombre: prodEmb.nombre ?? `Producto ${productoId}`,
          unidadVenta: prodEmb.unidadVenta ?? 'KILOS',
          costoActual: Number(prodEmb.costoActual ?? 0)
        }
      : productosPorId.get(productoId) ?? {
          nombre: `Producto ${productoId}`,
          unidadVenta: 'KILOS',
          costoActual: 0
        };

    const esUnidades = infoProd.unidadVenta === 'UNIDADES';
    const kilos = esUnidades ? 0 : cantidad;
    const unidades = esUnidades ? cantidad : 0;
    const costo =
      Number.isFinite(infoProd.costoActual) && infoProd.costoActual > 0
        ? cantidad * infoProd.costoActual
        : 0;

    totalMovimientos++;
    totalKilosPerdidos += kilos;
    totalUnidadesPerdidas += unidades;
    costoTotalEstimado += costo;

    const catEntry = porCategoriaMap.get(categoria) ?? {
      categoria,
      etiqueta: ETIQUETAS_MERMA[categoria],
      cantidadMovimientos: 0,
      kilos: 0,
      unidades: 0,
      costoEstimado: 0
    };
    catEntry.cantidadMovimientos++;
    catEntry.kilos += kilos;
    catEntry.unidades += unidades;
    catEntry.costoEstimado += costo;
    porCategoriaMap.set(categoria, catEntry);

    const fechaClave = obtenerFechaArgentina(new Date(mov.fechaHora));
    const diaEntry = evolucionMap.get(fechaClave) ?? {
      fecha: fechaClave,
      cantidadMovimientos: 0,
      kilos: 0,
      unidades: 0,
      costoEstimado: 0
    };
    diaEntry.cantidadMovimientos++;
    diaEntry.kilos += kilos;
    diaEntry.unidades += unidades;
    diaEntry.costoEstimado += costo;
    evolucionMap.set(fechaClave, diaEntry);

    const prodEntry = rankingMap.get(productoId) ?? {
      productoId,
      nombre: infoProd.nombre,
      unidadVenta: infoProd.unidadVenta,
      cantidadMovimientos: 0,
      cantidadPerdida: 0,
      costoEstimado: 0
    };
    prodEntry.cantidadMovimientos++;
    prodEntry.cantidadPerdida += cantidad;
    prodEntry.costoEstimado += costo;
    rankingMap.set(productoId, prodEntry);
  }

  const porCategoria: MermaPorCategoria[] = Array.from(porCategoriaMap.values())
    .map(item => ({
      categoria: item.categoria,
      etiqueta: item.etiqueta,
      cantidadMovimientos: item.cantidadMovimientos,
      kilos: redondear(item.kilos, 3),
      unidades: redondear(item.unidades, 3),
      costoEstimado: redondear(item.costoEstimado, 2),
      porcentajeCosto:
        costoTotalEstimado > 0
          ? redondear((item.costoEstimado / costoTotalEstimado) * 100, 2)
          : 0
    }))
    .sort(
      (a, b) =>
        b.costoEstimado - a.costoEstimado ||
        b.cantidadMovimientos - a.cantidadMovimientos
    );

  const evolucionDiaria: EvolucionDiariaMerma[] = Array.from(
    evolucionMap.values()
  )
    .map(item => ({
      fecha: item.fecha,
      cantidadMovimientos: item.cantidadMovimientos,
      kilos: redondear(item.kilos, 3),
      unidades: redondear(item.unidades, 3),
      costoEstimado: redondear(item.costoEstimado, 2)
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  const rankingProductos: RankingProductoMerma[] = Array.from(
    rankingMap.values()
  )
    .map(item => ({
      productoId: item.productoId,
      nombre: item.nombre,
      unidadVenta: item.unidadVenta,
      cantidadMovimientos: item.cantidadMovimientos,
      cantidadPerdida: redondear(item.cantidadPerdida, 3),
      costoEstimado: redondear(item.costoEstimado, 2)
    }))
    .sort(
      (a, b) =>
        b.costoEstimado - a.costoEstimado ||
        b.cantidadPerdida - a.cantidadPerdida
    );

  return {
    totalMovimientos,
    totalKilosPerdidos: redondear(totalKilosPerdidos, 3),
    totalUnidadesPerdidas: redondear(totalUnidadesPerdidas, 3),
    costoTotalEstimado: redondear(costoTotalEstimado, 2),
    porCategoria,
    evolucionDiaria,
    rankingProductos
  };
}

export async function obtenerReporteInventario(
  query: Record<string, unknown> = {}
): Promise<ReporteInventarioResponse> {
  const { filtros } = parsearFiltrosReporte(query);
  const repo = obtenerReportesRepository();
  const alertaService = obtenerAlertaService();

  const [
    resumenStockRaw,
    valorizacionRaw,
    valorizacionPorTipoRaw,
    coberturaRaw,
    sinMovimiento,
    riesgoQuiebre,
    evolucionMovimientos,
    alertas
  ] = await Promise.all([
    repo.stock.obtenerResumenStock(),
    repo.stock.obtenerValorizacionInventario(),
    repo.stock.obtenerValorizacionPorTipoProducto(),
    repo.stock.obtenerCoberturaStock(filtros, 1, Number.MAX_SAFE_INTEGER),
    repo.stock.obtenerProductosSinMovimiento(filtros, 1, Number.MAX_SAFE_INTEGER),
    repo.estadisticas.obtenerRiesgoQuiebreStock(),
    repo.stock.obtenerEvolucionMovimientos(filtros),
    alertaService.obtenerAlertasActivas()
  ]);

  const rs = (resumenStockRaw ?? {}) as unknown as Record<string, unknown>;
  const resumenStock = {
    ...rs,
    totalProductos: Number(rs.totalProductos ?? rs.cantidadProductos ?? 0),
    stockNormal: Number(rs.stockNormal ?? rs.productosConStockNormal ?? 0),
    stockCritico: Number(rs.stockCritico ?? rs.productosConStockCritico ?? 0),
    sinStock: Number(rs.sinStock ?? rs.productosSinStock ?? 0),
    stockNegativo: Number(rs.stockNegativo ?? rs.productosConStockNegativo ?? 0)
  };

  const val = (valorizacionRaw ?? {}) as unknown as Record<string, unknown>;
  const valorTotalInv = Number(val.valorTotalInventario ?? val.valorTotal ?? 0);
  const valorizacion = {
    ...val,
    valorTotal: valorTotalInv,
    valorTotalInventario: valorTotalInv,
    cantidadProductos: Number(val.cantidadProductos ?? 0),
    cantidadProductosConStock: Number(val.cantidadProductosConStock ?? 0),
    cantidadProductosStockNegativo: Number(val.cantidadProductosStockNegativo ?? 0)
  };

  const valorizacionPorTipo = (Array.isArray(valorizacionPorTipoRaw) ? valorizacionPorTipoRaw : []).map(item => {
    const cat = item as unknown as Record<string, unknown>;
    const vTotal = Number(cat.valorTotal ?? cat.valorInventario ?? 0);
    const pct = cat.porcentajeValorTotal !== undefined
      ? Number(cat.porcentajeValorTotal)
      : valorTotalInv > 0
        ? redondear((vTotal / valorTotalInv) * 100, 2)
        : 0;
    return {
      ...cat,
      nombre: String(cat.nombre ?? `Categoría #${cat.tipoProductoId ?? ''}`),
      valorTotal: vTotal,
      valorInventario: vTotal,
      porcentajeValorTotal: pct
    };
  });

  const normalizarItemCobertura = (rawItem: unknown) => {
    const item = (rawItem ?? {}) as Record<string, unknown>;
    const dias = item.diasCobertura === null || item.diasCobertura === undefined ? null : Number(item.diasCobertura);
    const rq = item.riesgoQuiebre;
    const riesgoNormalizado =
      typeof rq === 'boolean'
        ? rq
          ? dias !== null && dias <= 2
            ? 'CRITICO'
            : 'ALTO'
          : 'BAJO'
        : rq ?? null;
    return {
      ...item,
      consumoTotalPeriodo: Number(item.consumoTotalPeriodo ?? item.consumoPeriodo ?? 0),
      consumoPromedioDiario: Number(item.consumoPromedioDiario ?? item.consumoDiarioPromedio ?? 0),
      diasCobertura: dias,
      riesgoQuiebre: riesgoNormalizado
    };
  };

  const cobObj = (coberturaRaw ?? {}) as unknown as Record<string, unknown>;
  const cobertura = Array.isArray(coberturaRaw)
    ? coberturaRaw.map(normalizarItemCobertura)
    : {
        total: cobObj.count,
        count: cobObj.count,
        datos: coberturaRaw.rows.map(normalizarItemCobertura)
      };

  return {
    resumenStock,
    valorizacion,
    valorizacionPorTipo,
    cobertura,
    productosSinMovimiento: sinMovimiento.rows,
    riesgoQuiebre,
    evolucionMovimientos,
    alertas
  };
}

export async function obtenerReporteCompras(
  query: Record<string, unknown> = {}
): Promise<ReporteComprasResponse> {
  const { filtros, proveedorId, productoId, limite } = parsearFiltrosReporte(query);
  const filtrosCompras = {
    ...filtros,
    ...(proveedorId !== undefined ? { proveedorId } : {})
  };
  const repo = obtenerReportesRepository();

  const [
    resumenComprasRaw,
    evolucionCompras,
    comprasPorProveedorRaw,
    productosCompradosRaw,
    evolucionCostosRaw,
    cumplimientoPedidosRaw,
    resumenProveedoresRaw,
    deudaPorProveedorRaw,
    recepcionesRaw
  ] = await Promise.all([
    repo.compras.obtenerResumenCompras(filtrosCompras),
    repo.compras.obtenerEvolucionCompras(filtrosCompras),
    repo.compras.obtenerComprasPorProveedor(filtrosCompras),
    repo.compras.obtenerProductosMasComprados(filtrosCompras),
    repo.compras.obtenerEvolucionCostosAdquisicion(filtrosCompras),
    repo.compras.obtenerCumplimientoPedidos(filtrosCompras),
    repo.proveedores.obtenerResumenProveedores(filtrosCompras),
    repo.proveedores.obtenerDeudaPorProveedor(filtrosCompras),
    repo.estadisticas.obtenerEstadisticasRecepciones(filtrosCompras)
  ]);

  const rc = (resumenComprasRaw ?? {}) as unknown as Record<string, unknown>;
  const resumenCompras = {
    ...resumenComprasRaw,
    comprasACuenta: Number(rc.comprasACuenta ?? rc.comprasAcuenta ?? 0)
  };

  const comprasPorProveedor = (Array.isArray(comprasPorProveedorRaw) ? comprasPorProveedorRaw : []).map(item => {
    const p = item as unknown as Record<string, unknown>;
    return {
      ...item,
      proveedorNombre: String(p.proveedorNombre ?? p.proveedor ?? `Proveedor #${p.proveedorId}`),
      porcentajeGasto: Number(p.porcentajeGasto ?? p.porcentajeDelGasto ?? 0)
    };
  });

  const productosMasComprados = (Array.isArray(productosCompradosRaw)
    ? productosCompradosRaw.slice(0, limite)
    : []
  ).map(item => {
    const prod = item as unknown as Record<string, unknown>;
    return {
      ...item,
      productoNombre: String(prod.productoNombre ?? prod.producto ?? `Producto #${prod.productoId}`),
      unidadCompra: String(prod.unidadCompra ?? prod.unidad ?? 'KILOS')
    };
  });

  const evolucionCostos = evolucionCostosRaw
    .filter(item => productoId === undefined || Number(item.productoId) === productoId)
    .map(item => ({
      ...item,
      productoNombre: item.producto,
      unidadCompra: item.unidad,
      costoUnitario: Number(item.importeUnitario)
    }));

  const porProveedor = new Map<number, { proveedorNombre: string; cantidadPedidos: number; evaluados: number; suma: number }>();
  for (const pedido of cumplimientoPedidosRaw) {
    const grupo = porProveedor.get(pedido.proveedorId) ?? {
      proveedorNombre: pedido.proveedor, cantidadPedidos: 0, evaluados: 0, suma: 0
    };
    grupo.cantidadPedidos++;
    if (pedido.porcentajeCumplimientoGeneral != null) {
      grupo.evaluados++;
      grupo.suma += pedido.porcentajeCumplimientoGeneral;
    }
    porProveedor.set(pedido.proveedorId, grupo);
  }
  const cumplimientoPedidos = Array.from(porProveedor, ([proveedorId, grupo]) => ({
    proveedorId,
    proveedorNombre: grupo.proveedorNombre,
    cantidadPedidos: grupo.cantidadPedidos,
    evaluados: grupo.evaluados,
    porcentajeCumplimientoGlobal: grupo.evaluados ? redondear(grupo.suma / grupo.evaluados, 2) : null
  }));

  const rp = (resumenProveedoresRaw ?? {}) as unknown as Record<string, unknown>;
  const resumenProveedores = {
    ...resumenProveedoresRaw,
    deudaTotalActual: Number(rp.deudaTotalActual ?? rp.deudaTotal ?? 0),
    proveedoresConDeuda: Number(rp.proveedoresConDeuda ?? rp.cantidadProveedoresConDeuda ?? 0)
  };

  const deudaPorProveedor = (Array.isArray(deudaPorProveedorRaw) ? deudaPorProveedorRaw : []).map(item => {
    const d = item as unknown as Record<string, unknown>;
    return {
      ...item,
      proveedorNombre: String(d.proveedorNombre ?? d.proveedor ?? `Proveedor #${d.proveedorId}`)
    };
  });

  const rec = (recepcionesRaw ?? {}) as unknown as Record<string, unknown>;
  const recepciones = {
    ...(recepcionesRaw as Record<string, unknown>),
    totalRecepciones: Number(rec.totalRecepciones ?? rec.cantidadRecepciones ?? 0),
    recepcionesCompletas: Number(rec.recepcionesCompletas ?? rec.cantidadRecepcionesCompletas ?? 0),
    recepcionesConDiferencias: Number(rec.recepcionesConDiferencias ?? rec.cantidadRecepcionesConDiferencias ?? 0),
    porcentajeCompletas: Number(rec.porcentajeCompletas ?? rec.porcentajeRecepcionesCompletas ?? rec.porcentajeConformidad ?? 0)
  };

  return {
    resumenCompras,
    evolucionCompras,
    comprasPorProveedor,
    productosMasComprados,
    evolucionCostos,
    cumplimientoPedidos,
    resumenProveedores,
    deudaPorProveedor,
    recepciones
  };
}

export async function obtenerReporteVentasMermas(
  query: Record<string, unknown> = {}
): Promise<ReporteVentasMermasResponse> {
  const { filtros, productoId, limite } = parsearFiltrosReporte(query);
  const repo = obtenerReportesRepository();

  const [
    ventasRaw,
    rentabilidadResumen,
    rentabilidadPorProducto,
    rentabilidadEvolucion,
    productosVendidosJuntos,
    mermas
  ] = await Promise.all([
    repo.ventas.obtenerIndicadoresVentas(filtros, limite),
    repo.rentabilidad.obtenerResumenRentabilidad(filtros),
    repo.rentabilidad.obtenerRentabilidadPorProducto(filtros),
    repo.rentabilidad.obtenerEvolucionRentabilidad(filtros),
    repo.estadisticas.obtenerProductosVendidosJuntos(productoId, filtros, limite),
    obtenerEstadisticasMermas(filtros)
  ]);

  const v = (ventasRaw ?? {}) as unknown as Record<string, unknown>;
  const compRaw = (v.comparacion ?? null) as Record<string, unknown> | null;
  const ventas = {
    ...v,
    facturacionDiaria: Array.isArray(v.facturacionDiaria) ? v.facturacionDiaria : [],
    facturacionPorHora: Array.isArray(v.facturacionPorHora) ? v.facturacionPorHora : [],
    rankingProductos: Array.isArray(v.rankingProductos ?? v.productosMasVendidos)
      ? (v.rankingProductos ?? v.productosMasVendidos)
      : [],
    rankingOfertas: Array.isArray(v.rankingOfertas ?? v.ofertasMasVendidas)
      ? (v.rankingOfertas ?? v.ofertasMasVendidas)
      : [],
    comparacion: compRaw
      ? {
          ...compRaw,
          actual: compRaw.actual ?? compRaw.periodoActual ?? v.resumen,
          anterior: compRaw.anterior ?? compRaw.periodoComparado ?? v.resumen,
          variacionPorcentual: (compRaw.variacionPorcentual as Record<string, unknown> | undefined) ?? {
            facturacionTotal: compRaw.variacionFacturacion ?? null,
            cantidadVentas: compRaw.variacionCantidadVentas ?? null,
            ticketPromedio: null
          }
        }
      : null
  };

  return {
    ventas,
    rentabilidadResumen,
    rentabilidadPorProducto,
    rentabilidadEvolucion,
    productosVendidosJuntos,
    mermas
  };
}

export async function obtenerAlertasSistema() {
  const alertaService = obtenerAlertaService();
  return alertaService.obtenerAlertasActivas();
}
