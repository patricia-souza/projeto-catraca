import { Router, type Request, type Response } from 'express';

/**
 * F04 — API de parceiros, montada em /api/partner na fase 'early' (antes do urlencoded/sessão).
 * Esqueleto: rotas desconhecidas respondem 404 JSON.
 */
export const partnerRouter = Router();

partnerRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'not_found' });
});
