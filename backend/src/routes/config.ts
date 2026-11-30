import { Router, type IRouter } from "express";
import { GetConfigStatusResponse } from "@workspace/api-zod";

const router: IRouter = Router();

// Tells the frontend which data sources this server can reach, so the UI can
// say "not configured" instead of showing an error or a made-up value.
router.get("/config/status", (_req, res) => {
  const data = GetConfigStatusResponse.parse({
    waqi: !!process.env.WAQI_API_TOKEN,
    nasaFirms: !!process.env.NASA_FIRMS_MAP_KEY,
    earthEngine: !!process.env.GEE_SERVICE_ACCOUNT_KEY && !!process.env.GEE_PROJECT_ID,
  });
  res.json(data);
});

export default router;
