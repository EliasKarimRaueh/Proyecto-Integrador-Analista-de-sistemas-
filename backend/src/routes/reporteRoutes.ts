import { Router } from 'express';
import {
  getAlertas,
  getReporteCompras,
  getReporteInventario,
  getReporteVentasMermas
} from '../controllers/reporteController.js';

const router = Router();

router.get('/inventario', getReporteInventario);
router.get('/compras', getReporteCompras);
router.get('/ventas-mermas', getReporteVentasMermas);
router.get('/alertas', getAlertas);

export default router;
