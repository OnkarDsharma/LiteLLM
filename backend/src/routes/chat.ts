import { Router } from "express";

import { postChat } from "../controllers/chatController.js";
import { requireAuth } from "../middleware/auth.js";

const chatRouter = Router();

chatRouter.post("/chat", requireAuth, async (req, res, next) => {
  try {
    await postChat(req, res);
  } catch (error) {
    next(error);
  }
});

export { chatRouter };
