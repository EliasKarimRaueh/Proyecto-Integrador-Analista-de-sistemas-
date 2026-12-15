import { Router } from 'express';
import { getEstadoStock, getMovimientos, registrarInventario, registrarMovimiento, registrarFraccionamiento, configurarReposicion, configurarProveedorHabitual } from '../controllers/stockController.js';

import { soloPropietario } from '../middlewares/auth.js';
const router = Router();

router.get('/', getEstadoStock);
router.post('/inventarios', registrarInventario);
router.use('/movimientos', soloPropietario);
router.post('/movimientos', registrarMovimiento);
router.get('/movimientos', getMovimientos);
router.put('/:productoId/reposicion', soloPropietario, configurarReposicion);
router.put('/:productoId/proveedor-habitual', configurarProveedorHabitual);
router.get('/movimientos/:productoId', getMovimientos);

router.post('/fraccionamientos', registrarFraccionamiento);

export default router;
