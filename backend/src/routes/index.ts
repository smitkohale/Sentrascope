import { Router, type IRouter } from "express";
import healthRouter from "./health";
import configRouter from "./config";
import airQualityRouter from "./air-quality";
import thermalRouter from "./thermal";
import urbanizationRouter from "./urbanization";

const router: IRouter = Router();

router.use(healthRouter);
router.use(configRouter);
router.use(airQualityRouter);
router.use(thermalRouter);
router.use(urbanizationRouter);

export default router;
