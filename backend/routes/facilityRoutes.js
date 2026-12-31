import express from 'express';

import { getFacilities } from '../controllers/facilityController.js';

const router = express.Router();

router.get('/facilities', getFacilities);

export default router;