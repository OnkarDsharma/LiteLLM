import { Router } from "express";

import { postDevLogin } from "../controllers/devAuthController.js";

const devRouter = Router();

devRouter.post("/dev/login", async (req, res, next) => {
  try {
    await postDevLogin(req, res);
  } catch (error) {
    next(error);
  }
});

export { devRouter };
