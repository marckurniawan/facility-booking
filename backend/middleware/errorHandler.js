import { AppError } from '../utils/AppError.js';

export const errorHandlerMiddleware = (err, req, res, next) => {
    console.error(err);

    if (err instanceof AppError) {
        return res.status(err.status).json({
            message: err.message
        });
    }

    if(err.type === 'entity.parse.failed'){
        return res.status(400).json({
            message: 'Invalid JSON body'
        })
    }

    if(err.type === 'entity.too.large'){
        return res.status(413).json({
            message: 'Request body is too large'
        })
    }

    return res.status(500).json({
        message: 'Internal server error'
    });
};