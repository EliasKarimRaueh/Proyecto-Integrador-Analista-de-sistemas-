import { Router } from 'express';
import {
  getEstadoBalanza,
  getPesoBalanza,
  postSimularBalanza,
  postTaraBalanza
} from '../controllers/balanzaController.js';

const router = Router();

router.get('/estado', getEstadoBalanza);
router.get('/peso', getPesoBalanza);
router.post('/tara', postTaraBalanza);
router.post('/simular', postSimularBalanza);

export default router;
