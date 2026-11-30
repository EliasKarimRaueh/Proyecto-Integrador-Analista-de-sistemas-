import type { Transaction } from 'sequelize';
import ReportesRepository from '../repositories/reportesRepository.js';

export type SeveridadAlerta = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';
export type CategoriaAlerta = 'STOCK' | 'COBERTURA' | 'PROVEEDOR' | 'RECEPCION';
export type TipoAlerta =
  | 'STOCK_NEGATIVO'
  | 'SIN_STOCK'
  | 'STOCK_CRITICO'
  | 'RIESGO_QUIEBRE'
  | 'DEUDA_PROVEEDOR'
  | 'DIFERENCIA_RECEPCION';

export interface AlertaSistema {
  id: string;
  categoria: CategoriaAlerta;
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  titulo: string;
  mensaje: string;
  entidadId?: number;
  entidadNombre?: string;
  valorActual?: number;
  valorReferencia?: number;
  unidad?: string;
  fechaDeteccion: string;
}

export interface ResumenAlertas {
  total: number;
  criticas: number;
  altas: number;
  medias: number;
  bajas: number;
}

export interface ResultadoAlertasActivas {
  resumen: ResumenAlertas;
  alertas: AlertaSistema[];
}

const PRIORIDAD_SEVERIDAD: Record<SeveridadAlerta, number> = {
  CRITICA: 1,
  ALTA: 2,
  MEDIA: 3,
  BAJA: 4
};

export class AlertaService {
  private readonly reportesRepository: ReportesRepository;

  constructor(reportesRepository = new ReportesRepository()) {
    this.reportesRepository = reportesRepository;
  }

  private async obtenerTodosLosProductosEstado(transaction?: Transaction) {
    const limite = 500;
    let pagina = 1;
    let totalPaginas = 1;
    const filas = [];

    do {
      const resultado = await this.reportesRepository.stock.obtenerProductosPorEstado(
        undefined,
        pagina,
        limite,
        transaction
      );
      if (!resultado || !Array.isArray(resultado.rows)) {
        break;
      }
      filas.push(...resultado.rows);
      totalPaginas = Number(resultado.totalPaginas ?? 1);
      pagina++;
    } while (pagina <= totalPaginas);

    return filas;
  }

  async obtenerAlertasActivas(transaction?: Transaction): Promise<ResultadoAlertasActivas> {
    const fechaDeteccion = new Date().toISOString();
    const mapaAlertas = new Map<string, AlertaSistema>();
    const productosAgotados = new Set<number>();

    const registrar = (alerta: AlertaSistema): void => {
      if (!mapaAlertas.has(alerta.id)) {
        mapaAlertas.set(alerta.id, alerta);
      }
    };

    const [productosEstado, riesgosQuiebre, deudasProveedores, recepcionesMes] =
      await Promise.all([
        this.obtenerTodosLosProductosEstado(transaction),
        this.reportesRepository.estadisticas.obtenerRiesgoQuiebreStock(transaction),
        this.reportesRepository.proveedores.obtenerDeudaPorProveedor({}, transaction),
        this.reportesRepository.estadisticas.obtenerEstadisticasRecepciones(
          { periodo: 'MES' },
          transaction
        )
      ]);

    for (const producto of productosEstado ?? []) {
      if (producto.estado === 'STOCK_NEGATIVO') {
        productosAgotados.add(producto.productoId);
        registrar({
          id: `STOCK:STOCK_NEGATIVO:${producto.productoId}`,
          categoria: 'STOCK',
          tipo: 'STOCK_NEGATIVO',
          severidad: 'CRITICA',
          titulo: `Stock negativo en ${producto.nombre}`,
          mensaje: `El producto ${producto.nombre} (${producto.codigo}) registra stock negativo (${producto.stockActual} ${producto.unidadVenta}).`,
          entidadId: producto.productoId,
          entidadNombre: producto.nombre,
          valorActual: Number(producto.stockActual),
          valorReferencia: 0,
          unidad: producto.unidadVenta,
          fechaDeteccion
        });
      } else if (producto.estado === 'SIN_STOCK') {
        productosAgotados.add(producto.productoId);
        registrar({
          id: `STOCK:SIN_STOCK:${producto.productoId}`,
          categoria: 'STOCK',
          tipo: 'SIN_STOCK',
          severidad: 'CRITICA',
          titulo: `Sin stock de ${producto.nombre}`,
          mensaje: `El producto ${producto.nombre} (${producto.codigo}) se encuentra sin existencias disponibles.`,
          entidadId: producto.productoId,
          entidadNombre: producto.nombre,
          valorActual: 0,
          valorReferencia: producto.stockMinimo ?? 0,
          unidad: producto.unidadVenta,
          fechaDeteccion
        });
      } else if (producto.estado === 'STOCK_CRITICO') {
        registrar({
          id: `STOCK:STOCK_CRITICO:${producto.productoId}`,
          categoria: 'STOCK',
          tipo: 'STOCK_CRITICO',
          severidad: 'ALTA',
          titulo: `Stock crítico en ${producto.nombre}`,
          mensaje: `El stock actual de ${producto.nombre} (${producto.stockActual} ${producto.unidadVenta}) alcanzó o cayó por debajo del mínimo (${producto.stockMinimo ?? 0} ${producto.unidadVenta}).`,
          entidadId: producto.productoId,
          entidadNombre: producto.nombre,
          valorActual: Number(producto.stockActual),
          valorReferencia: Number(producto.stockMinimo ?? 0),
          unidad: producto.unidadVenta,
          fechaDeteccion
        });
      }
    }

    for (const item of riesgosQuiebre ?? []) {
      if (productosAgotados.has(item.productoId)) {
        continue;
      }

      const riesgoValor = item.riesgoQuiebre as unknown;
      const coberturaBaja = item.diasCobertura !== null && Number(item.diasCobertura) <= 2;
      const enRiesgo =
        riesgoValor === true ||
        riesgoValor === 'ALTO' ||
        riesgoValor === 'CRITICO' ||
        coberturaBaja;

      if (!enRiesgo) {
        continue;
      }

      const diasCobertura =
        item.diasCobertura === null || item.diasCobertura === undefined
          ? 0
          : Number(item.diasCobertura);
      const severidad: SeveridadAlerta =
        riesgoValor === 'CRITICO' || (item.diasCobertura !== null && diasCobertura <= 2)
          ? 'ALTA'
          : 'MEDIA';

      registrar({
        id: `COBERTURA:RIESGO_QUIEBRE:${item.productoId}`,
        categoria: 'COBERTURA',
        tipo: 'RIESGO_QUIEBRE',
        severidad,
        titulo: `Riesgo de quiebre en ${item.producto}`,
        mensaje: `El producto ${item.producto} tiene una cobertura estimada de ${diasCobertura} día(s) frente a un ciclo de reposición de ${item.diasUmbralRiesgo ?? 7} día(s).`,
        entidadId: item.productoId,
        entidadNombre: item.producto,
        valorActual: diasCobertura,
        valorReferencia: Number(item.diasUmbralRiesgo ?? 2),
        unidad: 'DIAS',
        fechaDeteccion
      });
    }

    for (const deuda of deudasProveedores ?? []) {
      const montoDeuda = Number(deuda.deudaPendiente ?? 0);
      if (montoDeuda <= 0) {
        continue;
      }

      const cuentasPendientes = Number(deuda.cantidadCuentasPendientes ?? 1);
      const severidad: SeveridadAlerta = cuentasPendientes > 1 ? 'ALTA' : 'MEDIA';

      registrar({
        id: `PROVEEDOR:DEUDA_PROVEEDOR:${deuda.proveedorId}`,
        categoria: 'PROVEEDOR',
        tipo: 'DEUDA_PROVEEDOR',
        severidad,
        titulo: `Deuda pendiente con ${deuda.proveedor}`,
        mensaje: `El proveedor ${deuda.proveedor} registra ${cuentasPendientes} cuenta(s) pendiente(s) por $${montoDeuda.toFixed(2)}.`,
        entidadId: deuda.proveedorId,
        entidadNombre: deuda.proveedor,
        valorActual: montoDeuda,
        valorReferencia: cuentasPendientes,
        unidad: 'ARS',
        fechaDeteccion
      });
    }

    if (recepcionesMes) {
      const recepcionesConDiferencias = Number(
        recepcionesMes.cantidadRecepcionesConDiferencias ??
          (recepcionesMes as unknown as { recepcionesConDiferencias?: number })
            .recepcionesConDiferencias ??
          0
      );

      if (recepcionesConDiferencias > 0) {
        registrar({
          id: 'RECEPCION:DIFERENCIA_RECEPCION:MES',
          categoria: 'RECEPCION',
          tipo: 'DIFERENCIA_RECEPCION',
          severidad: 'MEDIA',
          titulo: 'Recepciones con diferencias en el período',
          mensaje: `Se registraron ${recepcionesConDiferencias} recepción(es) con diferencias respecto a lo solicitado en el mes actual.`,
          valorActual: recepcionesConDiferencias,
          valorReferencia: Number(recepcionesMes.cantidadRecepciones ?? 0),
          unidad: 'RECEPCIONES',
          fechaDeteccion
        });
      }
    }

    const alertas = Array.from(mapaAlertas.values()).sort((a, b) => {
      const diff = PRIORIDAD_SEVERIDAD[a.severidad] - PRIORIDAD_SEVERIDAD[b.severidad];
      if (diff !== 0) {
        return diff;
      }
      return a.id.localeCompare(b.id);
    });

    const resumen: ResumenAlertas = {
      total: alertas.length,
      criticas: alertas.filter(a => a.severidad === 'CRITICA').length,
      altas: alertas.filter(a => a.severidad === 'ALTA').length,
      medias: alertas.filter(a => a.severidad === 'MEDIA').length,
      bajas: alertas.filter(a => a.severidad === 'BAJA').length
    };

    return {
      resumen,
      alertas
    };
  }
}

export default AlertaService;
