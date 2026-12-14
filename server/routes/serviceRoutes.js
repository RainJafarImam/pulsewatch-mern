import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createService,
  deleteService,
  diagnoseService,
  getAnalytics,
  getServiceLogs,
  getServices,
  pingAll,
  pingService,
  updateService,
} from '../controllers/serviceController.js';
import { validateBody } from '../middleware/validate.js';
import {
  createServiceSchema,
  updateServiceSchema,
} from '../validators/serviceValidator.js';

const router = Router();

// Dedicated rate limiter to protect the AI diagnosis endpoint from burst traffic
const aiDiagnoseLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many AI diagnosis requests. Please wait a minute before retrying.',
  },
});

// Static collection routes MUST be registered before /:id parameter routes
router.get('/analytics', getAnalytics);
router.post('/ping-all', pingAll);

router
  .route('/')
  .get(getServices)
  .post(validateBody(createServiceSchema), createService);

router
  .route('/:id')
  .put(validateBody(updateServiceSchema), updateService)
  .delete(deleteService);

router.get('/:id/logs', getServiceLogs);
router.post('/:id/ping', pingService);
router.post('/:id/ai-diagnose', aiDiagnoseLimiter, diagnoseService);

export default router;
