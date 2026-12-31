import {
    getAllFacilities,
    getFacilityById,
} from '../services/facilityService.js';

import { parsePostgresIntegerId } from '../utils/validators.js';
import { AppError } from '../utils/AppError.js';

export const getFacilities = async (req, res) => {
    const facilities = await getAllFacilities();

    return res.status(200).json(facilities);
};

export const getFacility = async (req, res) => {
    const id = parsePostgresIntegerId(req.params.id);

    if (id === null) {
        throw new AppError('Invalid facility ID', 400);
    }

    const facility = await getFacilityById(id);

    return res.status(200).json(facility);
};
