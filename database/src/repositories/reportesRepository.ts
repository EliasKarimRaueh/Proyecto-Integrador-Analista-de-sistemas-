
import VentasReportesRepository from './reportes/ventasReportesRepository.js';
import RentabilidadReportesRepository from './reportes/rentabilidadReportesRepository.js';
import ComprasReportesRepository from './reportes/comprasReportesRepository.js';
import ProveedoresReportesRepository from './reportes/proveedoresReportesRepository.js';
import StockReportesRepository from './reportes/stockReportesRepositories.js';
import EstadisticasRepository from './reportes/estadisticasRepository.js';

/**
 * Repositorio central de reportes.
 *
 * Agrupa los repositorios especializados y permite acceder
 * a sus funcionalidades desde un único punto.
 *
 * No duplica consultas ni lógica de negocio: cada repositorio
 * especializado conserva la responsabilidad de sus cálculos.
 */
class ReportesRepository {

    readonly ventas: VentasReportesRepository;
    readonly rentabilidad: RentabilidadReportesRepository;
    readonly compras: ComprasReportesRepository;
    readonly proveedores: ProveedoresReportesRepository;
    readonly stock: StockReportesRepository;
    readonly estadisticas: EstadisticasRepository;

    constructor() {

        this.ventas = new VentasReportesRepository();

        this.rentabilidad = new RentabilidadReportesRepository();

        this.compras = new ComprasReportesRepository();

        this.proveedores = new ProveedoresReportesRepository();

        this.stock = new StockReportesRepository();

        this.estadisticas = new EstadisticasRepository();
    }
}

export default ReportesRepository;
