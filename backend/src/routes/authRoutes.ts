import { Router } from 'express';
import {
  googleUrl,
  login,
  loginGoogle,
  logout,
  me,
  recuperarPassword,
  refresh,
  restablecerPassword
} from '../controllers/authController.js';
import { autenticar } from '../middlewares/auth.js';

const router = Router();

router.post('/login', login);
router.get('/google/url', googleUrl);
router.post('/google', loginGoogle);
router.post('/recuperar-contrasena', recuperarPassword);
router.post('/restablecer-contrasena', restablecerPassword);
router.post('/logout', logout);
router.post('/refresh', refresh);
router.get('/me', autenticar, me);

export default router;
