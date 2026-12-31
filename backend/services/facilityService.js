import { AppError } from '../utils/AppError.js';

import {
    findAllFacilities,
    findFacilityById,
} from '../repositories/facilityRepository.js';

export const getAllFacilities = async () => {
    return await findAllFacilities();
};

export const getFacilityById = async (id) => {
    const facility = await findFacilityById(id);

    if (facility === null) {
        throw new AppError('Facility not found', 404);
    }

    return facility;
};