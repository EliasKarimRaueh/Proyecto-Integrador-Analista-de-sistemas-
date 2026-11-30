
import type { Transaction } from 'sequelize';

import Compra from '../../models/Compra.js';
import DetalleCompra from '../../models/DetalleCompra.js';
import DetallePedido from '../../models/DetallePedido.js';
import DetalleRecepcion from '../../models/DetalleRecepcion.js';
import Pedido from '../../models/Pedido.js';

import CompraRepository from '../compraRepository.js';
import DetalleCompraRepository from '../detalleCompraRepository.js';
import MovimientoStockRepository from '../movimientoStockRepository.js';
import CuentaProveedorRepository from '../cuentaProveedorRepository.js';
import ProductoRepository from '../productoRepository.js';

import DetallePedidoRepository from '../detallePedidoRepository.js';
import PedidoRepository from '../pedidoRepository.js';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';
import { obtenerRangoFechas } from './utils/filtrosReportes.js';

interface FiltrosComprasReporte extends FiltrosPeriodo {
    proveedorId?: number;
}

interface CompraCompletaReporte extends Compra {
    proveedor?: {
        id: number;
        nombre: string;
    };
    detalles?: DetalleCompra[];
    recepcion?: {
        detalles?: DetalleRecepcion[];
    } | null;
}

interface PedidoCompletoReporte extends Pedido {
    detalles?: DetallePedido[];
}

interface RangoCompras {
    desde?: Date;
    hasta?: Date;
}

interface ResumenComprasReporte {
    cantidadCompras: number;
    importeTotal: number;
    promedioPorCompra: number;
    comprasPendientesRecepcion: number;
    comprasRecibidas: number;
    comprasPagadas: number;
    comprasAcuenta: number;
}

interface EvolucionComprasReporte {
    fecha: string;
    cantidadCompras: number;
    importeTotal: number;
}

interface ComprasPorProveedorReporte {
    proveedorId: number;
    proveedor: string;
    cantidadCompras: number;
    importeTotal: number;
    porcentajeDelGasto: number;
}

interface ProductoCompradoReporte {
    productoId: number;
    producto: string;
    unidad: string;
    cantidadTotal: number;
    importeTotal: number;
    cantidadCompras: number;
}

interface EvolucionCostoAdquisicionReporte {
    productoId: number;
    producto: string;
    unidad: string;
    fecha: Date;
    importeUnitario: number;
    variacionPorcentual: number | null;
}

interface DetalleCumplimientoPedidoReporte {
    productoId: number;
    producto: string;
    unidadSolicitada: string;
    cantidadSolicitada: number;
    cantidadRecibidaBase: number;
    cantidadSolicitadaBase: number | null;
    diferenciaBase: number | null;
    porcentajeCumplimiento: number | null;
    comparable: boolean;
}

interface CumplimientoPedidoReporte {
    pedidoId: number;
    compraId: number;
    proveedorId: number;
    proveedor: string;
    fechaPedido: Date;
    fechaCompra: Date;
    detalles: DetalleCumplimientoPedidoReporte[];
    cantidadProductosComparables: number;
    porcentajeCumplimientoGeneral: number | null;
}

class ComprasReportesRepository {

    private compraRepository: CompraRepository;
    private detalleCompraRepository: DetalleCompraRepository;
    private pedidoRepository: PedidoRepository;

    constructor() {
        const productoRepository = new ProductoRepository();

        this.detalleCompraRepository = new DetalleCompraRepository(
            productoRepository
        );

        const cuentaProveedorRepository = new CuentaProveedorRepository();

        this.compraRepository = new CompraRepository(
            this.detalleCompraRepository,
            new MovimientoStockRepository(),
            cuentaProveedorRepository,
            productoRepository
        );

        const detallePedidoRepository = new DetallePedidoRepository(
            productoRepository
        );

        this.pedidoRepository = new PedidoRepository(
            detallePedidoRepository,
            this.compraRepository
        );

        this.compraRepository.setPedidoRepository(
            this.pedidoRepository
        );
    }

    // =====================================================
    // UTILIDADES
    // =====================================================

    private redondear(valor: number, decimales = 2): number {
        return Number(valor.toFixed(decimales));
    }

    private obtenerNumero(valor: unknown): number {
        const numero = Number(valor);

        return Number.isFinite(numero) ? numero : 0;
    }

    private obtenerFechaArgentina(fecha: Date): string {
        const partes = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Argentina/Cordoba',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(fecha);

        const anio = partes.find(p => p.type === 'year')?.value;
        const mes = partes.find(p => p.type === 'month')?.value;
        const dia = partes.find(p => p.type === 'day')?.value;

        return `${anio}-${mes}-${dia}`;
    }

    private obtenerRango(
        filtros: FiltrosComprasReporte
    ): RangoCompras {

        const rango = obtenerRangoFechas(filtros);

        return {
            desde: rango.desde,
            // CompraRepository utiliza fechaHasta inclusiva.
            // El filtro de reportes utiliza hastaExclusivo.
            hasta: rango.hastaExclusivo
                ? new Date(rango.hastaExclusivo.getTime() - 1)
                : undefined
        };
    }

    private obtenerNombreProveedor(
        compra: CompraCompletaReporte
    ): string {
        return compra.proveedor?.nombre ?? 'Proveedor sin nombre';
    }

    // =====================================================
    // OBTENER COMPRAS
    // =====================================================

    /**
     * Obtiene las compras que corresponden al período solicitado.
     *
     * Reutiliza CompraRepository.listarConFiltros() para aplicar
     * los filtros y CompraRepository.buscarDetalleCompleto()
     * para recuperar los detalles completos de cada compra.
     */
    private async obtenerComprasCompletas(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<CompraCompletaReporte[]> {

        const rango = this.obtenerRango(filtros);

        const compras: CompraCompletaReporte[] = [];

        const limite = 500;
        let pagina = 1;
        let cantidadTotal = 0;

        do {
            const resultado = await this.compraRepository.listarConFiltros(
                {
                    proveedorId: filtros.proveedorId,
                    desde: rango.desde,
                    hasta: rango.hasta
                },
                pagina,
                limite,
                transaction
            );

            cantidadTotal = resultado.count;

            if (resultado.rows.length === 0) {
                break;
            }

            for (const compra of resultado.rows) {
                const compraCompleta =
                    await this.compraRepository.buscarDetalleCompleto(
                        compra.id,
                        transaction
                    );

                if (compraCompleta) {
                    compras.push(
                        compraCompleta as CompraCompletaReporte
                    );
                }
            }

            pagina++;
        } while (compras.length < cantidadTotal);

        return compras;
    }

    // =====================================================
    // RESUMEN GENERAL
    // =====================================================

    async obtenerResumenCompras(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<ResumenComprasReporte> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const importeTotal = compras.reduce(
            (total, compra) => total + this.obtenerNumero(compra.total),
            0
        );

        return {
            cantidadCompras: compras.length,

            importeTotal: this.redondear(importeTotal),

            promedioPorCompra: compras.length > 0
                ? this.redondear(importeTotal / compras.length)
                : 0,

            comprasPendientesRecepcion: compras.filter(
                compra => compra.estado === 'PENDIENTE_RECEPCION'
            ).length,

            comprasRecibidas: compras.filter(
                compra => compra.estado === 'RECIBIDA'
            ).length,

            comprasPagadas: compras.filter(
                compra => compra.formaPago === 'PAGADO'
            ).length,

            comprasAcuenta: compras.filter(
                compra => compra.formaPago === 'A CUENTA'
            ).length
        };
    }

    // =====================================================
    // EVOLUCIÓN DE COMPRAS
    // =====================================================

    async obtenerEvolucionCompras(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<EvolucionComprasReporte[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const agrupacion = new Map<string, EvolucionComprasReporte>();

        for (const compra of compras) {
            const fecha = this.obtenerFechaArgentina(
                new Date(compra.fechaHora)
            );

            const registro = agrupacion.get(fecha) ?? {
                fecha,
                cantidadCompras: 0,
                importeTotal: 0
            };

            registro.cantidadCompras++;
            registro.importeTotal += this.obtenerNumero(compra.total);

            agrupacion.set(fecha, registro);
        }

        return Array.from(agrupacion.values())
            .map(registro => ({
                ...registro,
                importeTotal: this.redondear(registro.importeTotal)
            }))
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
    }

    // =====================================================
    // COMPRAS POR PROVEEDOR
    // =====================================================

    async obtenerComprasPorProveedor(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<ComprasPorProveedorReporte[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const agrupacion = new Map<
            number,
            ComprasPorProveedorReporte
        >();

        const importeGeneral = compras.reduce(
            (total, compra) => total + this.obtenerNumero(compra.total),
            0
        );

        for (const compra of compras) {
            const proveedorId = compra.proveedorId;

            const registro = agrupacion.get(proveedorId) ?? {
                proveedorId,
                proveedor: this.obtenerNombreProveedor(compra),
                cantidadCompras: 0,
                importeTotal: 0,
                porcentajeDelGasto: 0
            };

            registro.cantidadCompras++;
            registro.importeTotal += this.obtenerNumero(compra.total);

            agrupacion.set(proveedorId, registro);
        }

        return Array.from(agrupacion.values())
            .map(registro => ({
                ...registro,
                importeTotal: this.redondear(registro.importeTotal),
                porcentajeDelGasto: importeGeneral > 0
                    ? this.redondear(
                        registro.importeTotal / importeGeneral * 100
                    )
                    : 0
            }))
            .sort((a, b) => b.importeTotal - a.importeTotal);
    }

    // =====================================================
    // PRODUCTOS MÁS COMPRADOS
    // =====================================================

    /**
     * Agrupa por producto y unidad de compra.
     *
     * No suma cantidades expresadas en unidades diferentes.
     * Por ejemplo, no mezcla kilos con cajones.
     */
    async obtenerProductosMasComprados(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<ProductoCompradoReporte[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const agrupacion = new Map<string, ProductoCompradoReporte>();

        for (const compra of compras) {
            for (const detalle of compra.detalles ?? []) {
                const clave = `${detalle.productoId}-${detalle.unidadCompra}`;

                const registro = agrupacion.get(clave) ?? {
                    productoId: detalle.productoId,
                    producto: detalle.nombre,
                    unidad: detalle.unidadCompra,
                    cantidadTotal: 0,
                    importeTotal: 0,
                    cantidadCompras: 0
                };

                registro.cantidadTotal += this.obtenerNumero(
                    detalle.cantidad
                );

                registro.importeTotal += this.obtenerNumero(
                    detalle.subtotal
                );

                registro.cantidadCompras++;

                agrupacion.set(clave, registro);
            }
        }

        return Array.from(agrupacion.values())
            .map(registro => ({
                ...registro,
                cantidadTotal: this.redondear(registro.cantidadTotal, 3),
                importeTotal: this.redondear(registro.importeTotal)
            }))
            .sort((a, b) => b.cantidadTotal - a.cantidadTotal);
    }

    // =====================================================
    // EVOLUCIÓN DE COSTOS DE ADQUISICIÓN
    // =====================================================

    /**
     * Compara importes unitarios de compras históricas.
     *
     * La comparación se realiza por producto y unidad de compra.
     * No utiliza Producto.costoActual para reconstruir costos históricos.
     */
    async obtenerEvolucionCostosAdquisicion(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<EvolucionCostoAdquisicionReporte[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const registros: Array<{
            productoId: number;
            producto: string;
            unidad: string;
            fecha: Date;
            importeUnitario: number;
        }> = [];

        for (const compra of compras) {
            for (const detalle of compra.detalles ?? []) {
                registros.push({
                    productoId: detalle.productoId,
                    producto: detalle.nombre,
                    unidad: detalle.unidadCompra,
                    fecha: new Date(compra.fechaHora),
                    importeUnitario: this.obtenerNumero(
                        detalle.importeUnitario
                    )
                });
            }
        }

        registros.sort(
            (a, b) => a.fecha.getTime() - b.fecha.getTime()
        );

        const ultimoCosto = new Map<string, number>();

        return registros.map(registro => {
            const clave = `${registro.productoId}-${registro.unidad}`;

            const costoAnterior = ultimoCosto.get(clave);

            const variacionPorcentual =
                costoAnterior !== undefined && costoAnterior > 0
                    ? this.redondear(
                        (
                            registro.importeUnitario - costoAnterior
                        ) / costoAnterior * 100
                    )
                    : null;

            ultimoCosto.set(clave, registro.importeUnitario);

            return {
                ...registro,
                importeUnitario: this.redondear(
                    registro.importeUnitario
                ),
                variacionPorcentual
            };
        });
    }

    // =====================================================
    // CUMPLIMIENTO DE PEDIDOS
    // =====================================================

    /**
     * Compara cantidades solicitadas en un pedido con cantidades
     * efectivamente aceptadas en su recepción.
     *
     * DetalleRecepcion.cantidadBase representa la cantidad aceptada
     * en unidad base.
     *
     * Para comparar contra el pedido se necesita el factorConversion
     * registrado en DetallePedido. Si no existe, se informa el dato
     * recibido, pero no se calcula una diferencia artificial.
     */
    async obtenerCumplimientoPedidos(
        filtros: FiltrosComprasReporte = {},
        transaction?: Transaction
    ): Promise<CumplimientoPedidoReporte[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const resultado: CumplimientoPedidoReporte[] = [];

        const pedidosProcesados = new Set<number>();

        for (const compra of compras) {
            if (compra.pedidoId == null) {
                continue;
            }

            if (pedidosProcesados.has(compra.pedidoId)) {
                continue;
            }

            pedidosProcesados.add(compra.pedidoId);

            const pedido = await this.pedidoRepository.findPedidoConDetalles(
                compra.pedidoId,
                transaction
            );

            if (!pedido) {
                continue;
            }

            const pedidoCompleto = pedido as PedidoCompletoReporte;

            const detallesRecepcion =
                compra.recepcion?.detalles ?? [];

            const detalles: DetalleCumplimientoPedidoReporte[] = [];

            for (const detallePedido of pedidoCompleto.detalles ?? []) {
                const productoId = detallePedido.productoId;

                if (productoId == null) {
                    continue;
                }

                const recepcionesProducto = detallesRecepcion.filter(
                    detalle => detalle.productoId === productoId
                );

                const cantidadRecibidaBase = recepcionesProducto.reduce(
                    (total, detalle) => (
                        total + this.obtenerNumero(detalle.cantidadBase)
                    ),
                    0
                );

                const factorConversion = this.obtenerNumero(
                    detallePedido.factorConversion
                );

                const comparable =
                    factorConversion > 0;

                const cantidadSolicitadaBase = comparable
                    ? this.redondear(
                        this.obtenerNumero(detallePedido.cantidad) *
                        factorConversion,
                        3
                    )
                    : null;

                const diferenciaBase = comparable
                    ? this.redondear(
                        cantidadRecibidaBase -
                        cantidadSolicitadaBase!,
                        3
                    )
                    : null;

                const porcentajeCumplimiento =
                    comparable && cantidadSolicitadaBase! > 0
                        ? this.redondear(
                            cantidadRecibidaBase /
                            cantidadSolicitadaBase! * 100
                        )
                        : null;

                detalles.push({
                    productoId,
                    producto: detallePedido.nombre,
                    unidadSolicitada: detallePedido.unidadPedido,
                    cantidadSolicitada: this.obtenerNumero(
                        detallePedido.cantidad
                    ),
                    cantidadRecibidaBase: this.redondear(
                        cantidadRecibidaBase,
                        3
                    ),
                    cantidadSolicitadaBase,
                    diferenciaBase,
                    porcentajeCumplimiento,
                    comparable
                });
            }

            const detallesComparables = detalles.filter(
                detalle => detalle.comparable
            );

            const totalSolicitado = detallesComparables.reduce(
                (total, detalle) => (
                    total + (detalle.cantidadSolicitadaBase ?? 0)
                ),
                0
            );

            const totalRecibido = detallesComparables.reduce(
                (total, detalle) => total + detalle.cantidadRecibidaBase,
                0
            );

            resultado.push({
                pedidoId: pedidoCompleto.id,
                compraId: compra.id,
                proveedorId: compra.proveedorId,
                proveedor: this.obtenerNombreProveedor(compra),
                fechaPedido: new Date(pedidoCompleto.fechaHora),
                fechaCompra: new Date(compra.fechaHora),
                detalles,
                cantidadProductosComparables: detallesComparables.length,
                porcentajeCumplimientoGeneral: totalSolicitado > 0
                    ? this.redondear(
                        totalRecibido / totalSolicitado * 100
                    )
                    : null
            });
        }

        return resultado.sort(
            (a, b) => (
                b.fechaPedido.getTime() - a.fechaPedido.getTime()
            )
        );
    }
}

export default ComprasReportesRepository;
