import { Request, Response, NextFunction } from 'express';
declare global {
    namespace Express {
        interface Request {
            user?: {
                id: string;
                email: string;
            };
        }
    }
}
export declare function signToken(userId: string, email: string): string;
export declare function verifyJWT(req: Request, res: Response, next: NextFunction): void;
