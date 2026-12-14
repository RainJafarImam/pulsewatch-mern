import { Router } from 'express';
import { getHealth } from '../controllers/serviceController.js';

const router = Router();

router.get('/', getHealth);

export default router;
