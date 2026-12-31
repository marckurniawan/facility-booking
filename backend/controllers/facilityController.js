import { getAllFacilities } from '../services/facilityService.js';

export const getFacilities = async (req, res) => {
    const facilities = await getAllFacilities();

    return res.status(200).json(facilities);
};