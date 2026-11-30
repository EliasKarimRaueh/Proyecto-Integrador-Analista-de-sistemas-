
import VentaRepository from '../ventaRepository.js';

import type Venta from '../../models/Venta.js';
import type DetalleVenta from '../../models/DetalleVenta.js';

import type { FiltrosPeriodo } from '../../types/reportes.types.js';

import { obtenerRangoFechas } from './utils/filtrosReportes.js';

// ============================================================
// TIPOS
// ============================================================

type VentaConDetalles = {
    venta: Venta;
    detalles: DetalleVenta[];
};

/**
 * Rango interno de fechas.
 *
 * El límite superior es exclusivo.
 */
type RangoFechas = {
    desde?: Date;
    hastaExclusivo?: Date;
};

/**
 * Rango adaptado a VentaRepository.findAllVentas().
 *
 * El límite superior es inclusivo.
 */
type RangoConsultaVenta = {
    desde?: Date;
    hasta?: Date;
};

export type ResumenVentas = {
    cantidadVentas: number;
    facturacionTotal: number;
    ticketPromedio: number;

    unidadesProductoVendidas: number;
    ofertasVendidas: number;

    lineasProductoVendidas: number;
    lineasOfertaVendidas: number;

    promedioUnidadesProductoPorVenta: number;
    promedioOfertasPorVenta: number;

    // Compatibilidad con consumidores existentes.
    // unidadesVendidas representa exclusivamente productos.
    unidadesVendidas: number;
    lineasVendidas: number;
    promedioUnidadesPorVenta: number;
};

export type FacturacionDiaria = {
    fecha: string;
    cantidadVentas: number;
    facturacion: number;

    unidadesProductoVendidas: number;
    ofertasVendidas: number;

    // Compatibilidad con consumidores existentes.
    // Representa exclusivamente unidades de productos.
    unidadesVendidas: number;
};

export type FacturacionPorHora = {
    hora: number;
    cantidadVentas: number;
    facturacion: number;
};

export type RankingVenta = {
    id: number;
    nombre: string;
    cantidadVendida: number;
    facturacion: number;
};

export type ComparacionVentas = {
    periodoActual: ResumenVentas;
    periodoComparado: ResumenVentas;
    variacionFacturacion: number | null;
    variacionCantidadVentas: number | null;
    variacionUnidadesVendidas: number | null;
    variacionOfertasVendidas: number | null;
};

export type IndicadoresVentas = {
    resumen: ResumenVentas;
    facturacionDiaria: FacturacionDiaria[];
    mejorDia: FacturacionDiaria | null;
    peorDia: FacturacionDiaria | null;
    facturacionPorHora: FacturacionPorHora[];
    productosMasVendidos: RankingVenta[];
    ofertasMasVendidas: RankingVenta[];
    comparacion: ComparacionVentas | null;
};

// ============================================================
// CONSTANTES
// ============================================================

const LIMITE_PAGINA = 500;

const ZONA_HORARIA = 'America/Argentina/Cordoba';

// ============================================================
// REPOSITORIO
// ============================================================

class VentasReportesRepository {

    private ventaRepository: VentaRepository;

    constructor() {
        this.ventaRepository = new VentaRepository();
    }

    // ========================================================
    // FECHAS
    // ========================================================

    /**
     * Valida un rango de fechas con límite superior exclusivo.
     */
    private validarRango(rango: RangoFechas): void {

        if (
            rango.desde &&
            Number.isNaN(rango.desde.getTime())
        ) {
            throw new Error('La fecha desde no es válida.');
        }

        if (
            rango.hastaExclusivo &&
            Number.isNaN(rango.hastaExclusivo.getTime())
        ) {
            throw new Error('La fecha hasta no es válida.');
        }

        if (
            rango.desde &&
            rango.hastaExclusivo &&
            rango.desde >= rango.hastaExclusivo
        ) {
            throw new Error(
                'La fecha desde debe ser anterior a la fecha hasta.'
            );
        }
    }

    /**
     * Convierte un rango interno exclusivo al formato
     * inclusivo que requiere VentaRepository.findAllVentas().
     */
    private obtenerRangoParaConsulta(
        rango: RangoFechas
    ): RangoConsultaVenta {

        return {
            desde: rango.desde,

            hasta: rango.hastaExclusivo
                ? new Date(
                    rango.hastaExclusivo.getTime() - 1
                )
                : undefined
        };
    }

    /**
     * Obtiene una fecha en formato YYYY-MM-DD según Argentina.
     */
    private obtenerFechaLocal(fecha: Date): string {

        return new Intl.DateTimeFormat('en-CA', {
            timeZone: ZONA_HORARIA,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(fecha);
    }

    /**
     * Obtiene la hora local argentina de una venta.
     */
    private obtenerHoraLocal(fecha: Date): number {

        return Number(
            new Intl.DateTimeFormat('en-GB', {
                timeZone: ZONA_HORARIA,
                hour: '2-digit',
                hourCycle: 'h23'
            }).format(fecha)
        );
    }

    /**
     * Desplaza una fecha por días, semanas, meses,
     * trimestres o años.
     *
     * Cuando el día no existe en el mes de destino,
     * utiliza el último día disponible.
     *
     * Ejemplo:
     * 29/02/2024 - 1 año = 28/02/2023.
     */
    private desplazarFechaCalendario(
        fecha: Date,
        cantidad: number,
        unidad: 'DIA' | 'SEMANA' | 'MES' | 'TRIMESTRE' | 'ANIO'
    ): Date {

        const resultado = new Date(fecha);

        switch (unidad) {

            case 'DIA':

                resultado.setUTCDate(
                    resultado.getUTCDate() + cantidad
                );

                break;

            case 'SEMANA':

                resultado.setUTCDate(
                    resultado.getUTCDate() + cantidad * 7
                );

                break;

            case 'MES':
            case 'TRIMESTRE':
            case 'ANIO': {

                const meses = unidad === 'MES'
                    ? cantidad
                    : unidad === 'TRIMESTRE'
                        ? cantidad * 3
                        : cantidad * 12;

                const diaOriginal = resultado.getUTCDate();

                resultado.setUTCDate(1);

                resultado.setUTCMonth(
                    resultado.getUTCMonth() + meses
                );

                const ultimoDiaMes = new Date(
                    Date.UTC(
                        resultado.getUTCFullYear(),
                        resultado.getUTCMonth() + 1,
                        0
                    )
                ).getUTCDate();

                resultado.setUTCDate(
                    Math.min(diaOriginal, ultimoDiaMes)
                );

                break;
            }
        }

        return resultado;
    }

    // ========================================================
    // CONSULTA CENTRALIZADA
    // ========================================================

    /**
     * Consulta todas las ventas de un rango ya calculado.
     *
     * Recibe un límite superior exclusivo y lo adapta
     * al límite inclusivo de VentaRepository.
     *
     * Reutiliza findAllVentas() y pagina los resultados.
     */
    private async obtenerVentasPorRango(
        rango: RangoFechas
    ): Promise<VentaConDetalles[]> {

        this.validarRango(rango);

        const rangoConsulta = this.obtenerRangoParaConsulta(rango);

        const ventas: VentaConDetalles[] = [];

        let pagina = 1;
        let cantidadTotal = 0;

        do {

            const resultado = await this.ventaRepository.findAllVentas(
                pagina,
                LIMITE_PAGINA,
                rangoConsulta.desde,
                rangoConsulta.hasta,
                true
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

    /**
     * Obtiene las ventas a partir de los filtros generales.
     *
     * obtenerRangoFechas resuelve los períodos calendario
     * y las fechas explícitas.
     */
    private async obtenerVentas(
        filtros: FiltrosPeriodo
    ): Promise<VentaConDetalles[]> {

        const rango = obtenerRangoFechas(filtros);

        return this.obtenerVentasPorRango(rango);
    }

    // ========================================================
    // RESUMEN
    // ========================================================

    /**
     * Calcula los indicadores generales sobre ventas cargadas.
     *
     * No consulta nuevamente la base de datos.
     */
    private calcularResumen(
        ventas: VentaConDetalles[]
    ): ResumenVentas {

        const cantidadVentas = ventas.length;

        const facturacionTotal = ventas.reduce(
            (total, registro) =>
                total + Number(registro.venta.total),
            0
        );

        let unidadesProductoVendidas = 0;
        let ofertasVendidas = 0;

        let lineasProductoVendidas = 0;
        let lineasOfertaVendidas = 0;

        for (const registro of ventas) {

            for (const detalle of registro.detalles) {

                const cantidad = Number(detalle.cantidad);

                if (detalle.productoId !== null &&
                    detalle.productoId !== undefined) {

                    unidadesProductoVendidas += cantidad;
                    lineasProductoVendidas++;

                } else if (
                    detalle.ofertaId !== null &&
                    detalle.ofertaId !== undefined
                ) {

                    ofertasVendidas += cantidad;
                    lineasOfertaVendidas++;
                }
            }
        }

        const promedioUnidadesProductoPorVenta =
            cantidadVentas > 0
                ? unidadesProductoVendidas / cantidadVentas
                : 0;

        const promedioOfertasPorVenta =
            cantidadVentas > 0
                ? ofertasVendidas / cantidadVentas
                : 0;

        return {
            cantidadVentas,
            facturacionTotal,

            ticketPromedio: cantidadVentas > 0
                ? facturacionTotal / cantidadVentas
                : 0,

            unidadesProductoVendidas,
            ofertasVendidas,

            lineasProductoVendidas,
            lineasOfertaVendidas,

            promedioUnidadesProductoPorVenta,
            promedioOfertasPorVenta,

            // Compatibilidad.
            unidadesVendidas: unidadesProductoVendidas,

            lineasVendidas:
                lineasProductoVendidas + lineasOfertaVendidas,

            promedioUnidadesPorVenta:
                promedioUnidadesProductoPorVenta
        };
    }

    async obtenerResumenVentas(
        filtros: FiltrosPeriodo
    ): Promise<ResumenVentas> {

        const ventas = await this.obtenerVentas(filtros);

        return this.calcularResumen(ventas);
    }

    // ========================================================
    // FACTURACIÓN DIARIA
    // ========================================================

    private calcularFacturacionDiaria(
        ventas: VentaConDetalles[]
    ): FacturacionDiaria[] {

        const agrupacion = new Map<string, FacturacionDiaria>();

        for (const registro of ventas) {

            const fecha = this.obtenerFechaLocal(
                new Date(registro.venta.fechaHora)
            );

            let dia = agrupacion.get(fecha);

            if (!dia) {

                dia = {
                    fecha,
                    cantidadVentas: 0,
                    facturacion: 0,
                    unidadesProductoVendidas: 0,
                    ofertasVendidas: 0,
                    unidadesVendidas: 0
                };

                agrupacion.set(fecha, dia);
            }

            dia.cantidadVentas++;

            dia.facturacion += Number(registro.venta.total);

            for (const detalle of registro.detalles) {

                const cantidad = Number(detalle.cantidad);

                if (
                    detalle.productoId !== null &&
                    detalle.productoId !== undefined
                ) {

                    dia.unidadesProductoVendidas += cantidad;

                } else if (
                    detalle.ofertaId !== null &&
                    detalle.ofertaId !== undefined
                ) {

                    dia.ofertasVendidas += cantidad;
                }
            }

            // Campo de compatibilidad: solo unidades de productos.
            dia.unidadesVendidas = dia.unidadesProductoVendidas;
        }

        return Array.from(agrupacion.values())
            .sort((a, b) => a.fecha.localeCompare(b.fecha));
    }

    async obtenerFacturacionDiaria(
        filtros: FiltrosPeriodo
    ): Promise<FacturacionDiaria[]> {

        const ventas = await this.obtenerVentas(filtros);

        return this.calcularFacturacionDiaria(ventas);
    }

    // ========================================================
    // MEJOR Y PEOR DÍA
    // ========================================================

    private calcularMejorYPeorDia(
        facturacionDiaria: FacturacionDiaria[]
    ): {
        mejorDia: FacturacionDiaria | null;
        peorDia: FacturacionDiaria | null;
    } {

        if (facturacionDiaria.length === 0) {

            return {
                mejorDia: null,
                peorDia: null
            };
        }

        const diasOrdenados = [...facturacionDiaria].sort(
            (a, b) => a.facturacion - b.facturacion
        );

        return {
            peorDia: diasOrdenados[0],
            mejorDia: diasOrdenados[diasOrdenados.length - 1]
        };
    }

    async obtenerMejorYPeorDiaVentas(
        filtros: FiltrosPeriodo
    ) {

        const ventas = await this.obtenerVentas(filtros);

        const facturacionDiaria =
            this.calcularFacturacionDiaria(ventas);

        return this.calcularMejorYPeorDia(facturacionDiaria);
    }

    // ========================================================
    // FACTURACIÓN POR HORA
    // ========================================================

    private calcularFacturacionPorHora(
        ventas: VentaConDetalles[]
    ): FacturacionPorHora[] {

        const agrupacion = new Map<number, FacturacionPorHora>();

        for (const registro of ventas) {

            const hora = this.obtenerHoraLocal(
                new Date(registro.venta.fechaHora)
            );

            let resultado = agrupacion.get(hora);

            if (!resultado) {

                resultado = {
                    hora,
                    cantidadVentas: 0,
                    facturacion: 0
                };

                agrupacion.set(hora, resultado);
            }

            resultado.cantidadVentas++;

            resultado.facturacion += Number(registro.venta.total);
        }

        return Array.from(agrupacion.values())
            .sort((a, b) => a.hora - b.hora);
    }

    async obtenerFacturacionPorHora(
        filtros: FiltrosPeriodo
    ): Promise<FacturacionPorHora[]> {

        const ventas = await this.obtenerVentas(filtros);

        return this.calcularFacturacionPorHora(ventas);
    }

    // ========================================================
    // RANKINGS
    // ========================================================

    private calcularRanking(
        ventas: VentaConDetalles[],
        esOferta: boolean,
        limite: number
    ): RankingVenta[] {

        if (!Number.isInteger(limite) || limite <= 0) {

            throw new Error(
                'El límite del ranking debe ser un entero mayor que cero.'
            );
        }

        const agrupacion = new Map<number, RankingVenta>();

        for (const registro of ventas) {

            for (const detalle of registro.detalles) {

                const identificador = esOferta
                    ? detalle.ofertaId
                    : detalle.productoId;

                if (
                    identificador === null ||
                    identificador === undefined
                ) {
                    continue;
                }

                const id = Number(identificador);

                let item = agrupacion.get(id);

                if (!item) {

                    item = {
                        id,
                        nombre: detalle.nombre,
                        cantidadVendida: 0,
                        facturacion: 0
                    };

                    agrupacion.set(id, item);
                }

                item.cantidadVendida += Number(detalle.cantidad);

                item.facturacion += Number(detalle.subtotal);
            }
        }

        return Array.from(agrupacion.values())
            .sort((a, b) =>
                b.cantidadVendida - a.cantidadVendida ||
                b.facturacion - a.facturacion ||
                a.nombre.localeCompare(b.nombre)
            )
            .slice(0, limite);
    }

    async obtenerRankingProductos(
        filtros: FiltrosPeriodo,
        limite = 10
    ): Promise<RankingVenta[]> {

        const ventas = await this.obtenerVentas(filtros);

        return this.calcularRanking(
            ventas,
            false,
            limite
        );
    }

    async obtenerRankingOfertas(
        filtros: FiltrosPeriodo,
        limite = 10
    ): Promise<RankingVenta[]> {

        const ventas = await this.obtenerVentas(filtros);

        return this.calcularRanking(
            ventas,
            true,
            limite
        );
    }

    // ========================================================
    // COMPARACIONES
    // ========================================================

    /**
     * Obtiene el rango que corresponde comparar con el actual.
     *
     * PERIODO_ANTERIOR:
     * - Si se utiliza un período calendario sin fechas explícitas,
     *   compara con el período calendario inmediatamente anterior.
     * - Si se utilizan fechas personalizadas, compara con un
     *   intervalo anterior de igual duración.
     *
     * ANIO_ANTERIOR:
     * Compara con las mismas fechas del año anterior.
     */
    private obtenerRangoComparacion(
        filtros: FiltrosPeriodo,
        rangoActual: RangoFechas
    ): RangoFechas | null {

        if (!filtros.compararCon) {
            return null;
        }

        if (
            !rangoActual.desde ||
            !rangoActual.hastaExclusivo
        ) {

            throw new Error(
                'Para comparar períodos es necesario contar con una fecha inicial y final.'
            );
        }

        // ====================================================
        // MISMO PERÍODO DEL AÑO ANTERIOR
        // ====================================================

        if (filtros.compararCon === 'ANIO_ANTERIOR') {

            return {
                desde: this.desplazarFechaCalendario(
                    rangoActual.desde,
                    -1,
                    'ANIO'
                ),

                hastaExclusivo: this.desplazarFechaCalendario(
                    rangoActual.hastaExclusivo,
                    -1,
                    'ANIO'
                )
            };
        }

        // ====================================================
        // PERÍODO CALENDARIO ANTERIOR
        // ====================================================

        const fechasPersonalizadas =
            filtros.desde !== undefined ||
            filtros.hasta !== undefined;

        if (filtros.periodo && !fechasPersonalizadas) {

            const unidad = filtros.periodo;

            return {
                desde: this.desplazarFechaCalendario(
                    rangoActual.desde,
                    -1,
                    unidad
                ),

                hastaExclusivo: this.desplazarFechaCalendario(
                    rangoActual.hastaExclusivo,
                    -1,
                    unidad
                )
            };
        }

        // ====================================================
        // RANGO PERSONALIZADO: INTERVALO ANTERIOR EQUIVALENTE
        // ====================================================

        const duracion =
            rangoActual.hastaExclusivo.getTime() -
            rangoActual.desde.getTime();

        return {
            desde: new Date(
                rangoActual.desde.getTime() - duracion
            ),

            hastaExclusivo: new Date(
                rangoActual.desde
            )
        };
    }

    /**
     * Calcula la variación porcentual entre dos valores.
     *
     * Si el período anterior fue cero y el actual es distinto
     * de cero, devuelve null porque no existe una variación
     * porcentual calculable.
     */
    private calcularVariacion(
        actual: number,
        anterior: number
    ): number | null {

        if (anterior === 0) {
            return actual === 0 ? 0 : null;
        }

        return (
            (actual - anterior) / anterior
        ) * 100;
    }

    private calcularComparacion(
        actual: ResumenVentas,
        anterior: ResumenVentas
    ): ComparacionVentas {

        return {
            periodoActual: actual,

            periodoComparado: anterior,

            variacionFacturacion: this.calcularVariacion(
                actual.facturacionTotal,
                anterior.facturacionTotal
            ),

            variacionCantidadVentas: this.calcularVariacion(
                actual.cantidadVentas,
                anterior.cantidadVentas
            ),

            variacionUnidadesVendidas: this.calcularVariacion(
                actual.unidadesVendidas,
                anterior.unidadesVendidas
            ),
            variacionOfertasVendidas: this.calcularVariacion(
           actual.ofertasVendidas,
            anterior.ofertasVendidas
            )
        };
    }

    // ========================================================
    // INDICADORES COMPLETOS
    // ========================================================

    /**
     * Devuelve todos los indicadores de ventas en una operación.
     *
     * Carga las ventas del período actual una sola vez.
     * Los indicadores se calculan en memoria.
     *
     * Si se solicita una comparación, realiza una segunda
     * consulta para obtener las ventas del período comparado.
     */
    async obtenerIndicadoresVentas(
        filtros: FiltrosPeriodo,
        limiteRanking = 10
    ): Promise<IndicadoresVentas> {

        if (
            !Number.isInteger(limiteRanking) ||
            limiteRanking <= 0
        ) {

            throw new Error(
                'El límite del ranking debe ser un entero mayor que cero.'
            );
        }


        // ====================================================
        // PERÍODO ACTUAL
        // ====================================================

        // Validar el rango comparativo antes de consultar las ventas.
        const rangoActual = filtros.compararCon
            ? obtenerRangoFechas(filtros)
            : null;

        const rangoComparacion = rangoActual
            ? this.obtenerRangoComparacion(filtros, rangoActual)
            : null;

        const ventas = await this.obtenerVentas(filtros);

        const resumen = this.calcularResumen(ventas);

        const facturacionDiaria =
            this.calcularFacturacionDiaria(ventas);

        const { mejorDia, peorDia } =
            this.calcularMejorYPeorDia(facturacionDiaria);

        const facturacionPorHora =
            this.calcularFacturacionPorHora(ventas);

        const productosMasVendidos =
            this.calcularRanking(
                ventas,
                false,
                limiteRanking
            );

        const ofertasMasVendidas =
            this.calcularRanking(
                ventas,
                true,
                limiteRanking
            );

        // ====================================================
        // COMPARACIÓN
        // ====================================================

        let comparacion: ComparacionVentas | null = null;

        if (rangoComparacion) {

            const ventasComparadas =
                await this.obtenerVentasPorRango(
                    rangoComparacion
                );

            const resumenComparado =
                this.calcularResumen(ventasComparadas);

            comparacion = this.calcularComparacion(
                resumen,
                resumenComparado
            );
        }

        // ====================================================
        // RESPUESTA
        // ====================================================

        return {
            resumen,
            facturacionDiaria,
            mejorDia,
            peorDia,
            facturacionPorHora,
            productosMasVendidos,
            ofertasMasVendidas,
            comparacion
        };
    }
}

export default VentasReportesRepository;
