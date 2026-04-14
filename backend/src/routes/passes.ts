import { Router } from "express";

import { getActivePass, postClaimFreePass } from "../controllers/passController.js";
import { requireAuth } from "../middleware/auth.js";

const passRouter = Router();

passRouter.get("/passes/active", requireAuth, async (req, res, next) => {
  try {
    await getActivePass(req, res);
  } catch (error) {
    next(error);
  }
});

passRouter.post("/passes/free-token", requireAuth, async (req, res, next) => {
  try {
    await postClaimFreePass(req, res);
  } catch (error) {
    next(error);
  }
});

export { passRouter };
