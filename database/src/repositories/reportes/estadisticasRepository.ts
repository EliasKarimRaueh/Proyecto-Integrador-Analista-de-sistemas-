
import type { Transaction } from 'sequelize';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';

import Producto from '../../models/Producto.js';
import Venta from '../../models/Venta.js';
import DetalleVenta from '../../models/DetalleVenta.js';
import Compra from '../../models/Compra.js';
import DetalleCompra from '../../models/DetalleCompra.js';
import MovimientoStock from '../../models/MovimientoStock.js';
import Recepcion from '../../models/Recepcion.js';
import Pedido from '../../models/Pedido.js';
import CuentaProveedor from '../../models/CuentaProveedor.js';
import PagoPorCuenta from '../../models/PagoPorCuenta.js';
import Proveedor from '../../models/Proveedor.js';

import VentaRepository from '../ventaRepository.js';
import ProductoRepository from '../productoRepository.js';
import MovimientoStockRepository from '../movimientoStockRepository.js';
import CompraRepository from '../compraRepository.js';
import DetalleCompraRepository from '../detalleCompraRepository.js';
import CuentaProveedorRepository from '../cuentaProveedorRepository.js';
import DetallePedidoRepository from '../detallePedidoRepository.js';
import PedidoRepository from '../pedidoRepository.js';
import RecepcionRepository from '../recepcionRepository.js';
import PagoPorCuentaRepository from '../pagoPorCuentaRepository.js';
import ProveedorRepository from '../proveedorRepository.js';

import { obtenerRangoFechas } from './utils/filtrosReportes.js';

// ============================================================
// TIPOS
// ============================================================

type RangoFechasReporte = {
    desde?: Date;
    hastaExclusivo?: Date;
};

type VentaConDetalles = {
    venta: Venta;
    detalles: DetalleVenta[];
};

type DetalleCompraConProducto = DetalleCompra & {
    producto?: Producto | null;
};

type CompraConDetalles = Compra & {
    detalles?: DetalleCompraConProducto[];
};

export type ProductoVendidoJuntoReporte = {
    productoId: number;
    producto: string;

    productoAcompananteId: number;
    productoAcompanante: string;

    ventasConProducto: number;
    ventasJuntas: number;

    porcentajeVentasJuntas: number;
    porcentajeSobreTotalVentas: number;
};

export type ProductoCompradoEstadistica = {
    productoId: number;
    producto: string;

    unidadBase: Producto['unidadVenta'];

    cantidadTotal: number;
    cantidadCompras: number;
    importeTotal: number;
};

export type EstadisticasRecepciones = {
    entregasPorProveedor: Array<{ proveedorId: number; proveedorNombre: string; cantidad: number; promedioHoras: number }>;
    cantidadRecepciones: number;

    cantidadRecepcionesCompletas: number;
    cantidadRecepcionesConDiferencias: number;

    porcentajeRecepcionesCompletas: number;
    porcentajeRecepcionesConDiferencias: number;

    cantidadRecepcionesConPedido: number;
    cantidadTiemposValidos: number;
    cantidadTiemposInvalidos: number;

    tiempoPromedioHoras: number | null;
    tiempoPromedioDias: number | null;
};

export type CuentaProveedorEstadistica = {
    cuentaId: number;
    compraId: number;

    deudaInicial: number | null;
    importePagado: number;
    saldoPendiente: number;

    ajustesYRegularizaciones: number | null;

    estado: CuentaProveedor['estado'];

    historialPagos: {
        pagoId: number;
        fechaHora: Date;
        importeAplicado: number;
    }[];
};

export type DeudaProveedorEstadistica = {
    proveedorId: number;
    proveedor: string;

    cantidadCuentas: number;

    deudaInicial: number;
    importePagado: number;
    deudaActual: number;

    ajustesYRegularizaciones: number;

    cuentas: CuentaProveedorEstadistica[];
};

export type ResumenDeudaProveedores = {
    cantidadProveedores: number;
    cantidadProveedoresConDeuda: number;
    cantidadCuentas: number;

    deudaInicial: number;
    importePagado: number;
    deudaActual: number;

    ajustesYRegularizaciones: number;

    proveedores: DeudaProveedorEstadistica[];
};

export type ProductoRiesgoQuiebre = {
    productoId: number;
    codigo: string;
    producto: string;

    unidadVenta: Producto['unidadVenta'];
    tipoReposicion: 'diario' | 'semanal';

    stockActual: number;

    consumoUltimos60Dias: number;
    consumoDiarioPromedio: number;

    diasCobertura: number | null;
    diasUmbralRiesgo: number;

    riesgoQuiebre: boolean | null;
};

// ============================================================
// CONSTANTES
// ============================================================

const LIMITE_CONSULTA = 500;

const DIAS_HISTORICOS_STOCK = 60;

const MILISEGUNDOS_POR_DIA = 24 * 60 * 60 * 1000;

const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;

const PORCENTAJE_MINIMO_PRODUCTOS_JUNTOS = 20;

const MINIMO_VENTAS_JUNTAS = 2;

// ============================================================
// REPOSITORIO
// ============================================================

class EstadisticasRepository {

    private ventaRepository: VentaRepository;

    private productoRepository: ProductoRepository;

    private movimientoStockRepository: MovimientoStockRepository;

    private compraRepository: CompraRepository;

    private recepcionRepository: RecepcionRepository;

    private pedidoRepository: PedidoRepository;

    private cuentaProveedorRepository: CuentaProveedorRepository;

    private pagoPorCuentaRepository: PagoPorCuentaRepository;

    private proveedorRepository: ProveedorRepository;

    constructor() {

        this.ventaRepository = new VentaRepository();

        this.productoRepository = new ProductoRepository();

        this.movimientoStockRepository =
            new MovimientoStockRepository();

        this.cuentaProveedorRepository =
            new CuentaProveedorRepository();

        this.pagoPorCuentaRepository =
            new PagoPorCuentaRepository();

        this.proveedorRepository =
            new ProveedorRepository();

        this.recepcionRepository =
            new RecepcionRepository();

        // CompraRepository necesita sus dependencias.
        const detalleCompraRepository =
            new DetalleCompraRepository(
                this.productoRepository
            );

        this.compraRepository = new CompraRepository(
            detalleCompraRepository,
            this.movimientoStockRepository,
            this.cuentaProveedorRepository,
            this.productoRepository
        );

        // PedidoRepository y CompraRepository tienen
        // una dependencia circular que se resuelve mediante setter.
        const detallePedidoRepository =
            new DetallePedidoRepository(
                this.productoRepository
            );

        this.pedidoRepository = new PedidoRepository(
            detallePedidoRepository,
            this.compraRepository
        );

        this.compraRepository.setPedidoRepository(
            this.pedidoRepository
        );
    }

    // ========================================================
    // UTILIDADES
    // ========================================================

    private numero(valor: unknown): number {

        const resultado = Number(valor);

        return Number.isFinite(resultado)
            ? resultado
            : 0;
    }

    private redondear(
        valor: number,
        decimales = 2
    ): number {

        return Number(valor.toFixed(decimales));
    }

    private obtenerRango(
        filtros: FiltrosPeriodo = {}
    ): RangoFechasReporte {

        return obtenerRangoFechas(filtros);
    }

    /**
     * Adapta el límite superior exclusivo de los reportes
     * al límite superior inclusivo de CompraRepository.
     */
    private obtenerHastaInclusivo(
        hastaExclusivo?: Date
    ): Date | undefined {

        if (!hastaExclusivo) {
            return undefined;
        }

        return new Date(
            hastaExclusivo.getTime() - 1
        );
    }

    // ========================================================
    // OBTENER TODAS LAS VENTAS DEL PERÍODO
    // ========================================================

    private async obtenerVentas(
        filtros: FiltrosPeriodo = {},
        transaction?: Transaction
    ): Promise<VentaConDetalles[]> {

        const rango = this.obtenerRango(filtros);

        const hasta = this.obtenerHastaInclusivo(
            rango.hastaExclusivo
        );

        const ventas: VentaConDetalles[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado =
                await this.ventaRepository.findAllVentas(
                    pagina,
                    LIMITE_CONSULTA,
                    rango.desde,
                    hasta,
                    true,
                    transaction
                );

            cantidadTotal = resultado.count;

            if (resultado.rows.length === 0) {
                break;
            }

            ventas.push(
                ...resultado.rows.map(registro => ({
                    venta: registro.venta,
                    detalles: registro.detalles ?? []
                }))
            );

            pagina++;

        } while (ventas.length < cantidadTotal);

        return ventas;
    }

    // ========================================================
    // OBTENER TODOS LOS PRODUCTOS ACTIVOS
    // ========================================================

    private async obtenerProductosActivos(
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

    // ========================================================
    // OBTENER TODOS LOS MOVIMIENTOS DE STOCK
    // ========================================================

    private async obtenerMovimientosStock(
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

    // ========================================================
    // A) PRODUCTOS QUE SUELEN VENDERSE JUNTOS
    // ========================================================

    /**
     * Obtiene los productos que aparecen juntos en una misma venta.
     *
     * Si se informa productoId, busca los productos que suelen
     * acompañar específicamente a ese producto.
     *
     * Si no se informa, obtiene los pares encontrados en el período.
     *
     * Las ofertas se descomponen utilizando DetalleVenta.despacho,
     * que contiene los productos efectivamente despachados.
     *
     * porcentajeVentasJuntas:
     * ventas donde aparecen ambos productos /
     * ventas donde aparece el producto principal.
     *
     * porcentajeSobreTotalVentas:
     * ventas donde aparecen ambos productos /
     * total de ventas del período.
     *
     * Se excluyen pares con menos de dos apariciones y aquellos
     * que no alcanzan el porcentaje mínimo configurado.
     */
    async obtenerProductosVendidosJuntos(
        productoId?: number,
        filtros: FiltrosPeriodo = {},
        limite = 10,
        porcentajeMinimo = PORCENTAJE_MINIMO_PRODUCTOS_JUNTOS,
        transaction?: Transaction
    ): Promise<ProductoVendidoJuntoReporte[]> {

        if (
            productoId !== undefined &&
            (!Number.isInteger(productoId) || productoId <= 0)
        ) {
            throw new Error(
                'El producto indicado no es válido.'
            );
        }

        if (
            !Number.isInteger(limite) ||
            limite < 1
        ) {
            throw new Error(
                'El límite debe ser un entero mayor que cero.'
            );
        }

        if (
            !Number.isFinite(porcentajeMinimo) ||
            porcentajeMinimo < 0 ||
            porcentajeMinimo > 100
        ) {
            throw new Error(
                'El porcentaje mínimo debe estar entre 0 y 100.'
            );
        }

        const ventas = await this.obtenerVentas(
            filtros,
            transaction
        );

        const productosPorVenta: Set<number>[] = [];

        const nombresProductos = new Map<number, string>();

        const ventasPorProducto = new Map<number, number>();

        const ventasJuntas = new Map<string, {
            productoAId: number;
            productoBId: number;
            cantidad: number;
        }>();

        for (const registro of ventas) {

            const productosVenta = new Set<number>();

            for (const detalle of registro.detalles) {

                // Producto vendido individualmente.
                if (
                    detalle.productoId !== null &&
                    detalle.productoId !== undefined
                ) {

                    productosVenta.add(detalle.productoId);

                    nombresProductos.set(
                        detalle.productoId,
                        detalle.nombre
                    );
                }

                // Productos que componen una oferta despachada.
                const despacho = detalle.despacho ?? [];

                for (const componente of despacho) {

                    const componenteId = Number(
                        componente.productoId
                    );

                    const cantidadReal = this.numero(
                        componente.cantidadReal
                    );

                    if (
                        !Number.isInteger(componenteId) ||
                        componenteId <= 0 ||
                        cantidadReal <= 0
                    ) {
                        continue;
                    }

                    productosVenta.add(componenteId);

                    nombresProductos.set(
                        componenteId,
                        componente.nombre
                    );
                }
            }

            productosPorVenta.push(productosVenta);

            // Cada producto se cuenta una sola vez por venta.
            for (const id of productosVenta) {

                ventasPorProducto.set(
                    id,
                    (ventasPorProducto.get(id) ?? 0) + 1
                );
            }

            const ids = Array.from(productosVenta)
                .sort((a, b) => a - b);

            // Generar combinaciones únicas de dos productos.
            for (let i = 0; i < ids.length; i++) {

                for (let j = i + 1; j < ids.length; j++) {

                    const productoAId = ids[i];
                    const productoBId = ids[j];

                    const clave =
                        `${productoAId}-${productoBId}`;

                    const registroPar = ventasJuntas.get(clave) ?? {
                        productoAId,
                        productoBId,
                        cantidad: 0
                    };

                    registroPar.cantidad++;

                    ventasJuntas.set(
                        clave,
                        registroPar
                    );
                }
            }
        }

        const resultado: ProductoVendidoJuntoReporte[] = [];

        for (const par of ventasJuntas.values()) {

            // Si se busca un producto específico, solo se muestran
            // los pares donde participa ese producto.
            if (
                productoId !== undefined &&
                par.productoAId !== productoId &&
                par.productoBId !== productoId
            ) {
                continue;
            }

            const principalId =
                productoId ?? par.productoAId;

            const acompananteId =
                principalId === par.productoAId
                    ? par.productoBId
                    : par.productoAId;

            const cantidadVentasPrincipal =
                ventasPorProducto.get(principalId) ?? 0;

            if (cantidadVentasPrincipal === 0) {
                continue;
            }

            if (par.cantidad < MINIMO_VENTAS_JUNTAS) {
                continue;
            }

            const porcentaje =
                par.cantidad /
                cantidadVentasPrincipal *
                100;

            if (porcentaje < porcentajeMinimo) {
                continue;
            }

            resultado.push({

                productoId: principalId,

                producto:
                    nombresProductos.get(principalId) ??
                    `Producto ${principalId}`,

                productoAcompananteId: acompananteId,

                productoAcompanante:
                    nombresProductos.get(acompananteId) ??
                    `Producto ${acompananteId}`,

                ventasConProducto: cantidadVentasPrincipal,

                ventasJuntas: par.cantidad,

                porcentajeVentasJuntas: this.redondear(
                    porcentaje
                ),

                porcentajeSobreTotalVentas: ventas.length > 0
                    ? this.redondear(
                        par.cantidad / ventas.length * 100
                    )
                    : 0
            });
        }

        return resultado
            .sort((a, b) => {

                if (
                    b.porcentajeVentasJuntas !==
                    a.porcentajeVentasJuntas
                ) {
                    return (
                        b.porcentajeVentasJuntas -
                        a.porcentajeVentasJuntas
                    );
                }

                return b.ventasJuntas - a.ventasJuntas;
            })
            .slice(0, limite);
    }

    // ========================================================
    // B) CANTIDADES COMPRADAS POR PRODUCTO
    // ========================================================

    /**
     * Obtiene las cantidades compradas agrupadas por producto.
     *
     * El resultado utiliza exclusivamente la unidad base de venta
     * del producto: KILOS o UNIDADES.
     *
     * Cuando la unidad registrada en el detalle coincide con
     * unidadVenta, se utiliza la cantidad directamente.
     *
     * Cuando se registra en unidadCompra, se aplica el factor
     * de conversión guardado en el detalle. Si no está disponible,
     * se utiliza el factor actual del producto.
     */
    private obtenerCantidadBaseCompra(
        detalle: DetalleCompraConProducto,
        producto: Producto
    ): number | null {

        const cantidad = this.numero(detalle.cantidad);

        if (cantidad <= 0) {
            return null;
        }

        if (
            detalle.unidadCompra === producto.unidadVenta
        ) {
            return cantidad;
        }

        if (
            detalle.unidadCompra === producto.unidadCompra
        ) {

            const factorConversion =
                detalle.factorConversion !== null &&
                detalle.factorConversion !== undefined
                    ? this.numero(detalle.factorConversion)
                    : this.numero(producto.factorConversion);

            if (
                !Number.isFinite(factorConversion) ||
                factorConversion <= 0
            ) {
                return null;
            }

            return cantidad * factorConversion;
        }

        return null;
    }

    /**
     * Recupera todas las compras con sus detalles completos.
     */
    private async obtenerComprasCompletas(
        filtros: FiltrosPeriodo = {},
        transaction?: Transaction
    ): Promise<CompraConDetalles[]> {

        const rango = this.obtenerRango(filtros);

        const hasta = this.obtenerHastaInclusivo(
            rango.hastaExclusivo
        );

        const compras: CompraConDetalles[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado =
                await this.compraRepository.listarConFiltros(
                    {
                        desde: rango.desde,
                        hasta
                    },
                    pagina,
                    LIMITE_CONSULTA,
                    transaction
                );

            cantidadTotal = resultado.count;

            if (resultado.rows.length === 0) {
                break;
            }

            for (const compra of resultado.rows) {

                const completa =
                    await this.compraRepository.buscarDetalleCompleto(
                        compra.id,
                        transaction
                    );

                if (completa) {
                    compras.push(
                        completa as CompraConDetalles
                    );
                }
            }

            pagina++;

        } while (compras.length < cantidadTotal);

        return compras;
    }

    /**
     * Obtiene las cantidades compradas por producto.
     *
     * No mezcla kilos con unidades: cada producto conserva
     * su unidadVenta como unidad base de agrupación.
     */
    async obtenerCantidadesCompradas(
        filtros: FiltrosPeriodo = {},
        transaction?: Transaction
    ): Promise<ProductoCompradoEstadistica[]> {

        const compras = await this.obtenerComprasCompletas(
            filtros,
            transaction
        );

        const productos = new Map<number, {
            productoId: number;
            producto: string;
            unidadBase: Producto['unidadVenta'];
            cantidadTotal: number;
            importeTotal: number;
            compras: Set<number>;
        }>();

        const productosCache = new Map<number, Producto>();

        for (const compra of compras) {

            for (const detalle of compra.detalles ?? []) {

                let producto =
                    detalle.producto ??
                    productosCache.get(detalle.productoId);

                if (!producto) {

                    producto =
                        await this.productoRepository.findById(
                            detalle.productoId,
                            transaction
                        ) ?? undefined;

                    if (producto) {
                        productosCache.set(
                            producto.id,
                            producto
                        );
                    }
                }

                if (!producto) {
                    continue;
                }

                const cantidadBase =
                    this.obtenerCantidadBaseCompra(
                        detalle,
                        producto
                    );

                if (
                    cantidadBase === null ||
                    cantidadBase <= 0
                ) {
                    continue;
                }

                const registro =
                    productos.get(producto.id) ?? {
                        productoId: producto.id,
                        producto: detalle.nombre,
                        unidadBase: producto.unidadVenta,
                        cantidadTotal: 0,
                        importeTotal: 0,
                        compras: new Set<number>()
                    };

                registro.cantidadTotal += cantidadBase;

                registro.importeTotal += this.numero(
                    detalle.subtotal
                );

                registro.compras.add(compra.id);

                productos.set(
                    producto.id,
                    registro
                );
            }
        }

        return Array.from(productos.values())
            .map(registro => ({

                productoId: registro.productoId,

                producto: registro.producto,

                unidadBase: registro.unidadBase,

                cantidadTotal: this.redondear(
                    registro.cantidadTotal,
                    3
                ),

                cantidadCompras: registro.compras.size,

                importeTotal: this.redondear(
                    registro.importeTotal
                )
            }))
            .sort((a, b) =>
                b.cantidadTotal - a.cantidadTotal
            );
    }

    // ========================================================
    // C) Y D) TIEMPOS Y CONFORMIDAD DE RECEPCIONES
    // ========================================================

    /**
     * Obtiene todas las recepciones del período.
     */
    private async obtenerRecepciones(
        filtros: FiltrosPeriodo & { proveedorId?: number } = {},
        transaction?: Transaction
    ): Promise<Recepcion[]> {

        const rango = this.obtenerRango(filtros);

        const hasta = this.obtenerHastaInclusivo(
            rango.hastaExclusivo
        );

        const recepciones: Recepcion[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado =
                await this.recepcionRepository.listar(
                    {
                        proveedorId: filtros.proveedorId,
                        desde: rango.desde,
                        hasta
                    },
                    pagina,
                    LIMITE_CONSULTA,
                    transaction
                );

            cantidadTotal = resultado.count;

            if (resultado.rows.length === 0) {
                break;
            }

            recepciones.push(...resultado.rows);

            pagina++;

        } while (recepciones.length < cantidadTotal);

        return recepciones;
    }

    /**
     * Calcula indicadores de recepción.
     *
     * Tiempo:
     * Recepcion.fechaHora - Pedido.fechaHora.
     *
     * Conformidad:
     * utiliza Recepcion.conformidad.
     */
    async obtenerEstadisticasRecepciones(
        filtros: FiltrosPeriodo & { proveedorId?: number } = {},
        transaction?: Transaction
    ): Promise<EstadisticasRecepciones> {

        const recepciones = await this.obtenerRecepciones(
            filtros,
            transaction
        );

        let completas = 0;
        let conDiferencias = 0;

        let cantidadRecepcionesConPedido = 0;
        let cantidadTiemposValidos = 0;
        let cantidadTiemposInvalidos = 0;

        let sumaHoras = 0;
        const entregas = new Map<number, { proveedorNombre: string; horas: number; cantidad: number }>();

        for (const recepcion of recepciones) {

            if (recepcion.conformidad === 'COMPLETA') {
                completas++;
            }

            if (recepcion.conformidad === 'CON_DIFERENCIAS') {
                conDiferencias++;
            }

            if (recepcion.pedidoId === null) {
                continue;
            }

            cantidadRecepcionesConPedido++;

            const pedido =
                await this.pedidoRepository.findPedidoConDetalles(
                    recepcion.pedidoId,
                    transaction
                );

            if (!pedido) {
                cantidadTiemposInvalidos++;
                continue;
            }

            const fechaPedido = new Date(
                pedido.fechaHora
            );

            const fechaRecepcion = new Date(
                recepcion.fechaHora
            );

            const diferencia =
                fechaRecepcion.getTime() -
                fechaPedido.getTime();

            if (
                !Number.isFinite(diferencia) ||
                diferencia < 0
            ) {
                cantidadTiemposInvalidos++;
                continue;
            }

            sumaHoras +=
                diferencia / MILISEGUNDOS_POR_HORA;

const id = recepcion.proveedorId;
            const entrega = entregas.get(id) ?? {
                proveedorNombre: (recepcion.get('proveedor') as { nombre: string } | undefined)?.nombre ?? `Proveedor #${id}`,
                horas: 0,
                cantidad: 0
            };
            entrega.horas += diferencia / MILISEGUNDOS_POR_HORA;
            entrega.cantidad++;
            entregas.set(id, entrega);

                        cantidadTiemposValidos++;
        }

        const porcentajeCompleto =
            recepciones.length > 0
                ? completas / recepciones.length * 100
                : 0;

        const porcentajeConDiferencias =
            recepciones.length > 0
                ? conDiferencias / recepciones.length * 100
                : 0;

        const tiempoPromedioHoras =
            cantidadTiemposValidos > 0
                ? sumaHoras / cantidadTiemposValidos
                : null;

        return {

            entregasPorProveedor: Array.from(entregas, ([proveedorId, entrega]) => ({
                proveedorId,
                proveedorNombre: entrega.proveedorNombre,
                cantidad: entrega.cantidad,
                promedioHoras: this.redondear(entrega.horas / entrega.cantidad)
            })).sort((a, b) => a.promedioHoras - b.promedioHoras),

            cantidadRecepciones: recepciones.length,

            cantidadRecepcionesCompletas: completas,

            cantidadRecepcionesConDiferencias: conDiferencias,

            porcentajeRecepcionesCompletas:
                this.redondear(porcentajeCompleto),

            porcentajeRecepcionesConDiferencias:
                this.redondear(porcentajeConDiferencias),

            cantidadRecepcionesConPedido,

            cantidadTiemposValidos,

            cantidadTiemposInvalidos,

            tiempoPromedioHoras:
                tiempoPromedioHoras === null
                    ? null
                    : this.redondear(tiempoPromedioHoras),

            tiempoPromedioDias:
                tiempoPromedioHoras === null
                    ? null
                    : this.redondear(
                        tiempoPromedioHoras / 24
                    )
        };
    }

    // ========================================================
    // E) DEUDA A PROVEEDORES
    // ========================================================

    /**
     * Calcula la deuda por proveedor utilizando:
     *
     * - Detalles de las compras asociadas a cuentas corrientes.
     * - Aplicaciones de pagos registradas en PagoPorCuenta.
     * - Importe pendiente actual de CuentaProveedor.
     *
     * El saldo actual de CuentaProveedor es la fuente de verdad
     * para la deuda pendiente.
     *
     * La diferencia entre deuda inicial, pagos y saldo actual
     * permite identificar ajustes o regularizaciones.
     */
    async obtenerDeudaProveedores(
        transaction?: Transaction
    ): Promise<ResumenDeudaProveedores> {

        const [
            cuentas,
            aplicaciones,
            proveedores
        ] = await Promise.all([

            this.cuentaProveedorRepository.buscarTodas(
                'id',
                'ASC',
                transaction
            ),

            this.pagoPorCuentaRepository.buscarTodas(
                'fechaHora',
                'ASC',
                transaction
            ),

            this.proveedorRepository.buscarTodos(
                'nombre',
                'ASC',
                transaction
            )
        ]);

        const proveedoresPorId = new Map(
            proveedores.map(proveedor => [
                proveedor.id,
                proveedor
            ])
        );

        const aplicacionesPorCuenta = new Map<
            number,
            PagoPorCuenta[]
        >();

        for (const aplicacion of aplicaciones) {

            const registros =
                aplicacionesPorCuenta.get(aplicacion.cuentaId) ?? [];

            registros.push(aplicacion);

            aplicacionesPorCuenta.set(
                aplicacion.cuentaId,
                registros
            );
        }

        const deudaPorProveedor = new Map<
            number,
            DeudaProveedorEstadistica
        >();

        for (const cuenta of cuentas) {

            const proveedorId = cuenta.proveedorId;

            const proveedor =
                proveedoresPorId.get(proveedorId);

            const nombreProveedor =
                proveedor?.nombre ??
                `Proveedor ${proveedorId}`;

            const compra =
                await this.compraRepository.buscarDetalleCompleto(
                    cuenta.compraId,
                    transaction
                );

            let deudaInicial: number | null = null;

            if (compra) {

                const compraCompleta =
                    compra as CompraConDetalles;

                const detalles = compraCompleta.detalles ?? [];

                if (detalles.length > 0) {

                    deudaInicial = detalles.reduce(
                        (total, detalle) =>
                            total + this.numero(detalle.subtotal),
                        0
                    );

                } else {

                    deudaInicial = this.numero(compra.total);
                }
            }

            const aplicacionesCuenta =
                aplicacionesPorCuenta.get(cuenta.id) ?? [];

            const importePagado =
                aplicacionesCuenta.reduce(
                    (total, aplicacion) =>
                        total + this.numero(
                            aplicacion.importeAplicado
                        ),
                    0
                );

            const saldoPendiente =
                this.numero(cuenta.importePendiente);

            const ajustesYRegularizaciones =
                deudaInicial === null
                    ? null
                    : deudaInicial -
                      importePagado -
                      saldoPendiente;

            const cuentaReporte: CuentaProveedorEstadistica = {

                cuentaId: cuenta.id,

                compraId: cuenta.compraId,

                deudaInicial:
                    deudaInicial === null
                        ? null
                        : this.redondear(deudaInicial),

                importePagado:
                    this.redondear(importePagado),

                saldoPendiente:
                    this.redondear(saldoPendiente),

                ajustesYRegularizaciones:
                    ajustesYRegularizaciones === null
                        ? null
                        : this.redondear(
                            ajustesYRegularizaciones
                        ),

                estado: cuenta.estado,

                historialPagos: aplicacionesCuenta.map(
                    aplicacion => ({
                        pagoId: aplicacion.pagoId,
                        fechaHora: new Date(aplicacion.fechaHora),
                        importeAplicado: this.redondear(
                            this.numero(aplicacion.importeAplicado)
                        )
                    })
                )
            };

            const registro =
                deudaPorProveedor.get(proveedorId) ?? {
                    proveedorId,
                    proveedor: nombreProveedor,

                    cantidadCuentas: 0,

                    deudaInicial: 0,
                    importePagado: 0,
                    deudaActual: 0,

                    ajustesYRegularizaciones: 0,

                    cuentas: []
                };

            registro.cantidadCuentas++;

            if (deudaInicial !== null) {
                registro.deudaInicial += deudaInicial;
            }

            registro.importePagado += importePagado;

            registro.deudaActual += saldoPendiente;

            if (ajustesYRegularizaciones !== null) {
                registro.ajustesYRegularizaciones +=
                    ajustesYRegularizaciones;
            }

            registro.cuentas.push(cuentaReporte);

            deudaPorProveedor.set(
                proveedorId,
                registro
            );
        }

        const resultadoProveedores =
            Array.from(deudaPorProveedor.values())
                .map(registro => ({

                    ...registro,

                    deudaInicial: this.redondear(
                        registro.deudaInicial
                    ),

                    importePagado: this.redondear(
                        registro.importePagado
                    ),

                    deudaActual: this.redondear(
                        registro.deudaActual
                    ),

                    ajustesYRegularizaciones: this.redondear(
                        registro.ajustesYRegularizaciones
                    )
                }))
                .sort((a, b) =>
                    b.deudaActual - a.deudaActual
                );

        const deudaInicialTotal =
            resultadoProveedores.reduce(
                (total, proveedor) =>
                    total + proveedor.deudaInicial,
                0
            );

        const importePagadoTotal =
            resultadoProveedores.reduce(
                (total, proveedor) =>
                    total + proveedor.importePagado,
                0
            );

        const deudaActualTotal =
            resultadoProveedores.reduce(
                (total, proveedor) =>
                    total + proveedor.deudaActual,
                0
            );

        const ajustesTotal =
            resultadoProveedores.reduce(
                (total, proveedor) =>
                    total + proveedor.ajustesYRegularizaciones,
                0
            );

        return {

            cantidadProveedores: resultadoProveedores.length,

            cantidadProveedoresConDeuda:
                resultadoProveedores.filter(
                    proveedor => proveedor.deudaActual > 0
                ).length,

            cantidadCuentas: cuentas.length,

            deudaInicial: this.redondear(
                deudaInicialTotal
            ),

            importePagado: this.redondear(
                importePagadoTotal
            ),

            deudaActual: this.redondear(
                deudaActualTotal
            ),

            ajustesYRegularizaciones: this.redondear(
                ajustesTotal
            ),

            proveedores: resultadoProveedores
        };
    }

    // ========================================================
    // F) RIESGO DE QUIEBRE DE STOCK
    // ========================================================

    /**
     * Calcula el consumo promedio diario utilizando los egresos
     * de stock asociados a ventas de los últimos 60 días.
     *
     * Solo incluye productos con reposición diaria o semanal.
     *
     * No calcula predicciones para productos con reposición
     * por stock mínimo.
     *
     * El riesgo se determina comparando los días de cobertura
     * con el ciclo de reposición:
     *
     * - Diario: riesgo si la cobertura es de 1 día o menos.
     * - Semanal: riesgo si la cobertura es de 7 días o menos.
     *
     * Si no hubo ventas durante el período, la cobertura y el
     * riesgo quedan en null para no generar una predicción artificial.
     */
    async obtenerRiesgoQuiebreStock(
        transaction?: Transaction
    ): Promise<ProductoRiesgoQuiebre[]> {

        const [
            productos,
            movimientos
        ] = await Promise.all([

            this.obtenerProductosActivos(transaction),

            this.obtenerMovimientosStock(transaction)
        ]);

        const ahora = new Date();

        const fechaDesde = new Date(
            ahora.getTime() -
            DIAS_HISTORICOS_STOCK * MILISEGUNDOS_POR_DIA
        );

        const consumoPorProducto = new Map<number, number>();

        for (const movimiento of movimientos) {

            if (
                movimiento.tipo !== 'EGRESO' ||
                movimiento.ventaId === null
            ) {
                continue;
            }

            const fechaMovimiento = new Date(
                movimiento.fechaHora
            );

            if (
                fechaMovimiento < fechaDesde ||
                fechaMovimiento > ahora
            ) {
                continue;
            }

            const cantidad = Math.abs(
                this.numero(movimiento.cantMovimiento)
            );

            if (cantidad <= 0) {
                continue;
            }

            const acumulado =
                consumoPorProducto.get(movimiento.productoId) ?? 0;

            consumoPorProducto.set(
                movimiento.productoId,
                acumulado + cantidad
            );
        }

        const resultado: ProductoRiesgoQuiebre[] = [];

        for (const producto of productos) {

            if (
                producto.tipoReposicion !== 'diario' &&
                producto.tipoReposicion !== 'semanal'
            ) {
                continue;
            }

            const consumoUltimos60Dias =
                consumoPorProducto.get(producto.id) ?? 0;

            const consumoDiarioPromedio =
                consumoUltimos60Dias /
                DIAS_HISTORICOS_STOCK;

            const stockActual = this.numero(
                producto.stockActual
            );

            const diasCobertura =
                consumoDiarioPromedio > 0
                    ? stockActual / consumoDiarioPromedio
                    : null;

            const diasUmbralRiesgo =
                producto.tipoReposicion === 'diario'
                    ? 1
                    : 7;

            const riesgoQuiebre =
                diasCobertura === null
                    ? null
                    : diasCobertura <= diasUmbralRiesgo;

            resultado.push({

                productoId: producto.id,

                codigo: producto.codigo,

                producto: producto.nombre,

                unidadVenta: producto.unidadVenta,

                tipoReposicion: producto.tipoReposicion,

                stockActual,

                consumoUltimos60Dias:
                    this.redondear(consumoUltimos60Dias, 3),

                consumoDiarioPromedio:
                    this.redondear(consumoDiarioPromedio, 3),

                diasCobertura:
                    diasCobertura === null
                        ? null
                        : this.redondear(diasCobertura, 2),

                diasUmbralRiesgo,

                riesgoQuiebre
            });
        }

        return resultado.sort((a, b) => {

            if (a.riesgoQuiebre === null) {
                return 1;
            }

            if (b.riesgoQuiebre === null) {
                return -1;
            }

            if (a.riesgoQuiebre !== b.riesgoQuiebre) {
                return a.riesgoQuiebre ? -1 : 1;
            }

            if (a.diasCobertura === null) {
                return 1;
            }

            if (b.diasCobertura === null) {
                return -1;
            }

            return a.diasCobertura - b.diasCobertura;
        });
    }
}

export default EstadisticasRepository;