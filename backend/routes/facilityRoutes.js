import express from 'express';

import {
    getFacilities,
    getFacility,
} from '../controllers/facilityController.js';

const router = express.Router();

router.get('/facilities', getFacilities);
router.get('/facilities/:id', getFacility);

export default router;