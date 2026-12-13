// backend/src/routes/precioRoutes.ts
import { Router } from 'express';
import { soloPropietario } from '../middlewares/auth.js';
import {
  actualizarPrecio, desactivarPrecio, getHistorialPrecios, getPrecioVigente, getPrecios, registrarPrecio,
} from '../controllers/precioController.js';

const router = Router();

// El más específico va primero. Express exige match completo del path,
// pero dejarlos ordenados evita sorpresas al agregar rutas después.
router.get('/productos/:productoId/vigente', getPrecioVigente);
router.get('/productos/:productoId', soloPropietario, getHistorialPrecios);

// Precios de todos los productos. Va después de /productos/:id para que
// un "productos" en esa posición no lo consuma.
router.get('/', (req, res, next) => {
  if (req.query.vigente === 'false') return soloPropietario(req, res, next);
  next();
}, getPrecios);

router.use(soloPropietario);

// Registra un precio nuevo: cierra el anterior y abre el nuevo.
router.post('/', registrarPrecio);

router.put('/:id', actualizarPrecio);
router.delete('/:id', desactivarPrecio);

export default router;
