
import type { Transaction } from 'sequelize';

import Producto from '../../models/Producto.js';
import MovimientoStock from '../../models/MovimientoStock.js';

import ProductoRepository from '../productoRepository.js';
import MovimientoStockRepository from '../movimientoStockRepository.js';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';
import { obtenerRangoFechas } from './utils/filtrosReportes.js';

// =====================================================
// TIPOS
// =====================================================

export type EstadoStockReporte =
    | 'STOCK_NEGATIVO'
    | 'SIN_STOCK'
    | 'STOCK_CRITICO'
    | 'STOCK_NORMAL';

export interface ProductoStockReporte {
    productoId: number;
    codigo: string;
    nombre: string;
    tipoProductoId: number;
    stockActual: number;
    unidadVenta: Producto['unidadVenta'];
    tipoReposicion: Producto['tipoReposicion'];
    stockMinimo: number | null;
    estado: EstadoStockReporte;
}

export interface ProductoCoberturaReporte
    extends ProductoStockReporte {
    consumoPeriodo: number;
    consumoDiarioPromedio: number;
    diasCobertura: number | null;
    riesgoQuiebre: boolean | null;
}

export interface ResumenStockReporte {
    cantidadProductos: number;
    productosSinStock: number;
    productosConStockNegativo: number;
    productosConStockCritico: number;
    productosConStockNormal: number;
    productosReposicionSemanal: number;
}

export interface EvolucionMovimientosStock {
    fecha: string;
    ingresos: number;
    egresos: number;
    cantidadMovimientosIngreso: number;
    cantidadMovimientosEgreso: number;
}

export interface ValorizacionProducto {
    productoId: number;
    codigo: string;
    nombre: string;
    tipoProductoId: number;
    stockActual: number;
    unidadVenta: Producto['unidadVenta'];
    costoActual: number;
    valorInventario: number;
    tieneStockNegativo: boolean;
}

export interface ValorizacionTipoProducto {
    tipoProductoId: number;
    cantidadProductos: number;
    valorInventario: number;
}

export interface ValorizacionInventario {
    valorTotal: number;
    cantidadProductos: number;
    cantidadProductosConStock: number;
    cantidadProductosStockNegativo: number;
    detallePorProducto: ValorizacionProducto[];
    porTipoProducto: ValorizacionTipoProducto[];
}

export interface ResultadoPaginadoStock<T> {
    rows: T[];
    count: number;
    page: number;
    limit: number;
    totalPaginas: number;
}

type RangoFechasReporte = {
    desde?: Date;
    hastaExclusivo?: Date;
};

// =====================================================
// CONSTANTES
// =====================================================

const LIMITE_CONSULTA = 500;

const DIAS_HISTORICOS_POR_DEFECTO = 28;

const DIAS_CICLO_REPOSICION_SEMANAL = 7;

const MILISEGUNDOS_POR_DIA = 24 * 60 * 60 * 1000;

// =====================================================
// REPOSITORIO
// =====================================================

class StockReportesRepository {

    private productoRepository: ProductoRepository;

    private movimientoStockRepository: MovimientoStockRepository;

    constructor(
        productoRepository = new ProductoRepository(),
        movimientoStockRepository = new MovimientoStockRepository()
    ) {
        this.productoRepository = productoRepository;
        this.movimientoStockRepository = movimientoStockRepository;
    }

    // =====================================================
    // MÉTODOS PRIVADOS
    // =====================================================

    /**
     * Obtiene todos los productos activos recorriendo
     * las páginas disponibles en ProductoRepository.
     */
    private async obtenerTodosLosProductosActivos(
        transaction?: Transaction
    ): Promise<Producto[]> {

        const productos: Producto[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado =
                await this.productoRepository.findAllActivos(
                    pagina,
                    LIMITE_CONSULTA,
                    'id',
                    'ASC',
                    transaction
                );

            productos.push(...resultado.rows);

            cantidadTotal = resultado.count;

            pagina++;

        } while (productos.length < cantidadTotal);

        return productos;
    }

    /**
     * Obtiene todos los movimientos registrados mediante
     * MovimientoStockRepository.consultarMovimientos().
     */
    private async obtenerTodosLosMovimientos(
        transaction?: Transaction
    ): Promise<MovimientoStock[]> {

        const movimientos: MovimientoStock[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado =
                await this.movimientoStockRepository.consultarMovimientos(
                    pagina,
                    LIMITE_CONSULTA,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    transaction
                );

            movimientos.push(...resultado.rows);

            cantidadTotal = resultado.count;

            pagina++;

        } while (movimientos.length < cantidadTotal);

        return movimientos;
    }

    /**
     * Determina el estado actual del stock.
     */
    private determinarEstadoStock(
        producto: Producto
    ): EstadoStockReporte {

        const stockActual = Number(producto.stockActual);

        if (stockActual < 0) {
            return 'STOCK_NEGATIVO';
        }

        if (stockActual === 0) {
            return 'SIN_STOCK';
        }

        if (
            producto.tipoReposicion === 'stockMinimo' &&
            producto.stockMinimo !== null &&
            stockActual <= Number(producto.stockMinimo)
        ) {
            return 'STOCK_CRITICO';
        }

        return 'STOCK_NORMAL';
    }

    /**
     * Convierte un producto al formato utilizado por los reportes.
     */
    private mapearProducto(
        producto: Producto
    ): ProductoStockReporte {

        return {
            productoId: producto.id,
            codigo: producto.codigo,
            nombre: producto.nombre,
            tipoProductoId: producto.tipoProductoId,
            stockActual: Number(producto.stockActual),
            unidadVenta: producto.unidadVenta,
            tipoReposicion: producto.tipoReposicion,
            stockMinimo:
                producto.stockMinimo === null
                    ? null
                    : Number(producto.stockMinimo),
            estado: this.determinarEstadoStock(producto)
        };
    }

    /**
     * Aplica los límites temporales del filtro.
     * La fecha hasta se interpreta como exclusiva.
     */
    private filtrarMovimientosPorFecha(
        movimientos: MovimientoStock[],
        rango: RangoFechasReporte
    ): MovimientoStock[] {

        return movimientos.filter(movimiento => {

            const fecha = new Date(movimiento.fechaHora);

            if (
                rango.desde &&
                fecha < rango.desde
            ) {
                return false;
            }

            if (
                rango.hastaExclusivo &&
                fecha >= rango.hastaExclusivo
            ) {
                return false;
            }

            return true;
        });
    }

    /**
     * Obtiene el rango para analizar el consumo.
     *
     * Sin filtros utiliza los últimos 28 días.
     * Si se especifica solamente una fecha límite,
     * completa el otro extremo con el horizonte histórico.
     */
    private obtenerRangoConsumo(
        filtros: FiltrosPeriodo
    ): {
        desde: Date;
        hastaExclusivo: Date;
        diasAnalizados: number;
    } {

        const ahora = new Date();

        const rango = obtenerRangoFechas(filtros);

        const hastaExclusivo =
            rango.hastaExclusivo &&
            rango.hastaExclusivo < ahora
                ? rango.hastaExclusivo
                : ahora;

        const desde =
            rango.desde ??
            new Date(
                hastaExclusivo.getTime() -
                DIAS_HISTORICOS_POR_DEFECTO * MILISEGUNDOS_POR_DIA
            );

        if (desde >= hastaExclusivo) {
            throw new Error(
                'El rango de fechas para calcular la cobertura no es válido.'
            );
        }

        const diferencia =
            hastaExclusivo.getTime() - desde.getTime();

        const diasAnalizados =
            diferencia / MILISEGUNDOS_POR_DIA;

        return {
            desde,
            hastaExclusivo,
            diasAnalizados
        };
    }

    /**
     * Pagina un conjunto de resultados ya obtenido.
     */
    private paginar<T>(
        registros: T[],
        page: number,
        limit: number
    ): ResultadoPaginadoStock<T> {

        if (
            !Number.isInteger(page) ||
            page < 1
        ) {
            throw new Error(
                'La página debe ser un entero mayor que cero.'
            );
        }

        if (
            !Number.isInteger(limit) ||
            limit < 1
        ) {
            throw new Error(
                'El límite debe ser un entero mayor que cero.'
            );
        }

        const inicio = (page - 1) * limit;

        const rows = registros.slice(
            inicio,
            inicio + limit
        );

        return {
            rows,
            count: registros.length,
            page,
            limit,
            totalPaginas: Math.ceil(registros.length / limit)
        };
    }

    /**
     * Obtiene el consumo vendido por producto.
     *
     * Solo se consideran egresos asociados a ventas.
     */
    private obtenerConsumoPorProducto(
        movimientos: MovimientoStock[]
    ): Map<number, number> {

        const consumo = new Map<number, number>();

        for (const movimiento of movimientos) {

            if (
                movimiento.tipo !== 'EGRESO' ||
                movimiento.ventaId === null
            ) {
                continue;
            }

            const cantidad =
                Math.abs(Number(movimiento.cantMovimiento));

            const acumulado =
                consumo.get(movimiento.productoId) ?? 0;

            consumo.set(
                movimiento.productoId,
                acumulado + cantidad
            );
        }

        return consumo;
    }

    /**
     * Devuelve una fecha en formato YYYY-MM-DD
     * utilizando la zona horaria argentina.
     */
    private obtenerFechaArgentina(fecha: Date): string {

        const partes = new Intl.DateTimeFormat(
            'en-CA',
            {
                timeZone: 'America/Argentina/Cordoba',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            }
        ).formatToParts(fecha);

        const obtener = (tipo: string) =>
            partes.find(parte => parte.type === tipo)?.value ?? '';

        return `${obtener('year')}-${obtener('month')}-${obtener('day')}`;
    }

    // =====================================================
    // RESUMEN DE STOCK
    // =====================================================

    /**
     * Obtiene los principales indicadores del inventario.
     */
    async obtenerResumenStock(
        transaction?: Transaction
    ): Promise<ResumenStockReporte> {

        const productos =
            await this.obtenerTodosLosProductosActivos(transaction);

        const resultado: ResumenStockReporte = {
            cantidadProductos: productos.length,
            productosSinStock: 0,
            productosConStockNegativo: 0,
            productosConStockCritico: 0,
            productosConStockNormal: 0,
            productosReposicionSemanal: 0
        };

        for (const producto of productos) {

            const estado =
                this.determinarEstadoStock(producto);

            switch (estado) {

                case 'STOCK_NEGATIVO':
                    resultado.productosConStockNegativo++;
                    break;

                case 'SIN_STOCK':
                    resultado.productosSinStock++;
                    break;

                case 'STOCK_CRITICO':
                    resultado.productosConStockCritico++;
                    break;

                case 'STOCK_NORMAL':
                    resultado.productosConStockNormal++;
                    break;
            }

            if (producto.tipoReposicion === 'semanal') {
                resultado.productosReposicionSemanal++;
            }
        }

        return resultado;
    }

    // =====================================================
    // PRODUCTOS POR ESTADO DE STOCK
    // =====================================================

    /**
     * Lista productos según su situación actual de stock.
     */
    async obtenerProductosPorEstado(
        estado?: EstadoStockReporte,
        page = 1,
        limit = 20,
        transaction?: Transaction
    ): Promise<ResultadoPaginadoStock<ProductoStockReporte>> {

        const productos =
            await this.obtenerTodosLosProductosActivos(transaction);

        const prioridad: Record<EstadoStockReporte, number> = {
            STOCK_NEGATIVO: 1,
            SIN_STOCK: 2,
            STOCK_CRITICO: 3,
            STOCK_NORMAL: 4
        };

        const resultado = productos
            .map(producto => this.mapearProducto(producto))
            .filter(producto =>
                estado === undefined ||
                producto.estado === estado
            )
            .sort((a, b) => {

                const diferencia =
                    prioridad[a.estado] - prioridad[b.estado];

                if (diferencia !== 0) {
                    return diferencia;
                }

                return a.stockActual - b.stockActual;
            });

        return this.paginar(
            resultado,
            page,
            limit
        );
    }

    // =====================================================
    // PRODUCTOS SIN MOVIMIENTO
    // =====================================================

    /**
     * Identifica productos que no registraron movimientos
     * dentro del período seleccionado.
     *
     * Sin filtros considera todo el historial disponible.
     */
    async obtenerProductosSinMovimiento(
        filtros: FiltrosPeriodo = {},
        page = 1,
        limit = 20,
        transaction?: Transaction
    ): Promise<ResultadoPaginadoStock<ProductoStockReporte>> {

        const productos =
            await this.obtenerTodosLosProductosActivos(transaction);

        const movimientos =
            await this.obtenerTodosLosMovimientos(transaction);

        const rango =
            obtenerRangoFechas(filtros);

        const movimientosFiltrados =
            this.filtrarMovimientosPorFecha(
                movimientos,
                rango
            );

        const productosConMovimiento = new Set(
            movimientosFiltrados.map(
                movimiento => movimiento.productoId
            )
        );

        const resultado = productos
            .filter(producto =>
                !productosConMovimiento.has(producto.id)
            )
            .map(producto => this.mapearProducto(producto))
            .sort((a, b) =>
                a.nombre.localeCompare(b.nombre)
            );

        return this.paginar(
            resultado,
            page,
            limit
        );
    }

    // =====================================================
    // EVOLUCIÓN DE MOVIMIENTOS
    // =====================================================

    /**
     * Agrupa los movimientos de stock por día.
     */
    async obtenerEvolucionMovimientos(
        filtros: FiltrosPeriodo,
        transaction?: Transaction
    ): Promise<EvolucionMovimientosStock[]> {

        const movimientos =
            await this.obtenerTodosLosMovimientos(transaction);

        const rango =
            obtenerRangoFechas(filtros);

        const movimientosFiltrados =
            this.filtrarMovimientosPorFecha(
                movimientos,
                rango
            );

        const agrupados =
            new Map<string, EvolucionMovimientosStock>();

        for (const movimiento of movimientosFiltrados) {

            const fecha =
                this.obtenerFechaArgentina(
                    new Date(movimiento.fechaHora)
                );

            let registro = agrupados.get(fecha);

            if (!registro) {

                registro = {
                    fecha,
                    ingresos: 0,
                    egresos: 0,
                    cantidadMovimientosIngreso: 0,
                    cantidadMovimientosEgreso: 0
                };

                agrupados.set(fecha, registro);
            }

            const cantidad =
                Math.abs(Number(movimiento.cantMovimiento));

            if (movimiento.tipo === 'INGRESO') {

                registro.ingresos += cantidad;
                registro.cantidadMovimientosIngreso++;

            } else {

                registro.egresos += cantidad;
                registro.cantidadMovimientosEgreso++;
            }
        }

        return Array.from(agrupados.values())
            .sort((a, b) =>
                a.fecha.localeCompare(b.fecha)
            );
    }

    // =====================================================
    // VALORIZACIÓN DEL INVENTARIO
    // =====================================================

    /**
     * Calcula la valorización actual del inventario.
     *
     * Fórmula:
     * stockActual * costoActual
     *
     * costoActual representa el costo vigente del producto.
     * No se utiliza para calcular el costo histórico de ventas.
     *
     * Los productos con stock negativo se informan como
     * inconsistencias y no generan valor negativo de inventario.
     */
    async obtenerValorizacionInventario(
        transaction?: Transaction
    ): Promise<ValorizacionInventario> {

        const productos =
            await this.obtenerTodosLosProductosActivos(transaction);

        const detallePorProducto: ValorizacionProducto[] = [];

        const agrupadosPorTipo =
            new Map<number, ValorizacionTipoProducto>();

        let valorTotal = 0;
        let cantidadProductosConStock = 0;
        let cantidadProductosStockNegativo = 0;

        for (const producto of productos) {

            const stockActual =
                Number(producto.stockActual);

            const costoActual =
                Number(producto.costoActual);

            if (
                !Number.isFinite(stockActual) ||
                !Number.isFinite(costoActual)
            ) {
                throw new Error(
                    `No se puede valorizar el producto ${producto.nombre}: stock o costo actual inválido.`
                );
            }

            if (costoActual < 0) {
                throw new Error(
                    `No se puede valorizar el producto ${producto.nombre}: el costo actual es negativo.`
                );
            }

            const tieneStockNegativo =
                stockActual < 0;

            if (tieneStockNegativo) {
                cantidadProductosStockNegativo++;
            }

            if (stockActual > 0) {
                cantidadProductosConStock++;
            }

            // Un stock negativo es una inconsistencia operativa.
            // No debe disminuir artificialmente el valor del inventario.
            const stockValorizable =
                Math.max(stockActual, 0);

            const valorInventario =
                Number(
                    (stockValorizable * costoActual).toFixed(2)
                );

            valorTotal += valorInventario;

            detallePorProducto.push({

                productoId: producto.id,

                codigo: producto.codigo,

                nombre: producto.nombre,

                tipoProductoId: producto.tipoProductoId,

                stockActual,

                unidadVenta: producto.unidadVenta,

                costoActual,

                valorInventario,

                tieneStockNegativo
            });

            let agrupacion =
                agrupadosPorTipo.get(producto.tipoProductoId);

            if (!agrupacion) {

                agrupacion = {
                    tipoProductoId: producto.tipoProductoId,
                    cantidadProductos: 0,
                    valorInventario: 0
                };

                agrupadosPorTipo.set(
                    producto.tipoProductoId,
                    agrupacion
                );
            }

            agrupacion.cantidadProductos++;

            agrupacion.valorInventario += valorInventario;
        }

        const porTipoProducto =
            Array.from(agrupadosPorTipo.values())
                .map(agrupacion => ({
                    ...agrupacion,
                    valorInventario: Number(
                        agrupacion.valorInventario.toFixed(2)
                    )
                }))
                .sort((a, b) =>
                    b.valorInventario - a.valorInventario
                );

        detallePorProducto.sort((a, b) =>
            b.valorInventario - a.valorInventario
        );

        return {
            valorTotal: Number(valorTotal.toFixed(2)),
            cantidadProductos: productos.length,
            cantidadProductosConStock,
            cantidadProductosStockNegativo,
            detallePorProducto,
            porTipoProducto
        };
    }

    /**
     * Devuelve la valorización individual de cada producto.
     */
    async obtenerValorizacionPorProducto(
        page = 1,
        limit = 20,
        transaction?: Transaction
    ): Promise<ResultadoPaginadoStock<ValorizacionProducto>> {

        const valorizacion =
            await this.obtenerValorizacionInventario(transaction);

        return this.paginar(
            valorizacion.detallePorProducto,
            page,
            limit
        );
    }

    /**
     * Devuelve la valorización agrupada por tipo de producto.
     */
    async obtenerValorizacionPorTipoProducto(
        transaction?: Transaction
    ): Promise<ValorizacionTipoProducto[]> {

        const valorizacion =
            await this.obtenerValorizacionInventario(transaction);

        return valorizacion.porTipoProducto;
    }

    // =====================================================
    // COBERTURA Y RIESGO DE QUIEBRE
    // =====================================================

    /**
     * Calcula la cobertura estimada del stock.
     *
     * El riesgo depende del ciclo diario, semanal o del mínimo configurado.
     *
     * El consumo se obtiene de egresos asociados a ventas.
     * Los productos sin ventas en el período no reciben
     * una predicción artificial.
     */
    async obtenerCoberturaStock(
        filtros: FiltrosPeriodo = {},
        page = 1,
        limit = 20,
        transaction?: Transaction
    ): Promise<ResultadoPaginadoStock<ProductoCoberturaReporte>> {

        const productos =
            await this.obtenerTodosLosProductosActivos(transaction);

        const rango =
            this.obtenerRangoConsumo(filtros);

        const movimientos =
            await this.obtenerTodosLosMovimientos(transaction);

        const movimientosFiltrados =
            this.filtrarMovimientosPorFecha(
                movimientos,
                {
                    desde: rango.desde,
                    hastaExclusivo: rango.hastaExclusivo
                }
            );

        const consumoPorProducto =
            this.obtenerConsumoPorProducto(
                movimientosFiltrados
            );

        const resultado: ProductoCoberturaReporte[] = [];

        for (const producto of productos) {

            const consumoPeriodo =
                consumoPorProducto.get(producto.id) ?? 0;

            const consumoDiarioPromedio =
                consumoPeriodo / rango.diasAnalizados;

            const diasCobertura =
                consumoDiarioPromedio > 0
                    ? Number(producto.stockActual) /
                      consumoDiarioPromedio
                    : null;

            const riesgoQuiebre =
                diasCobertura === null
                    ? null
                    : producto.tipoReposicion === 'stockMinimo'
                        ? Number(producto.stockActual) <= Number(producto.stockMinimo)
                        : diasCobertura <= (producto.tipoReposicion === 'diario' ? 1 : DIAS_CICLO_REPOSICION_SEMANAL);

            resultado.push({

                ...this.mapearProducto(producto),

                consumoPeriodo,

                consumoDiarioPromedio,

                diasCobertura,

                riesgoQuiebre
            });
        }

        resultado.sort((a, b) => {

            if (a.diasCobertura === null) {
                return 1;
            }

            if (b.diasCobertura === null) {
                return -1;
            }

            return a.diasCobertura - b.diasCobertura;
        });

        return this.paginar(
            resultado,
            page,
            limit
        );
    }
}

export default StockReportesRepository;
