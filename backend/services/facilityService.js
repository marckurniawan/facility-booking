import { findAllFacilities } from '../repositories/facilityRepository.js';

export const getAllFacilities = async () => {
    return await findAllFacilities();
};