import { Router, type IRouter } from "express";
import healthRouter from "./health";

const router: IRouter = Router();

router.use(healthRouter);
// Legacy real-auth endpoints are intentionally not mounted for the demo.

export default router;
