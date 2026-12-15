import { Router } from 'express';
import {
  getPedidos,
  getPedidoById,
  postPedido,
  postCancelarPedido
} from '../controllers/pedidoController.js';

import { getProveedores } from '../controllers/proveedorController.js';
import { getProductosProveedor } from '../controllers/cuentaProveedorController.js';

const router = Router();

router.get('/proveedores', getProveedores);
router.get('/proveedores/:id/productos', getProductosProveedor);

router.get('/', getPedidos);
router.get('/:id', getPedidoById);
router.post('/', postPedido);
router.post('/:id/cancelar', postCancelarPedido);

export default router;
