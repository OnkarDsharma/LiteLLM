import mongoose from "mongoose";

import { env } from "./env.js";

let isConnected = false;

export async function connectMongo(): Promise<void> {
  if (isConnected) {
    return;
  }

  await mongoose.connect(env.MONGODB_URI, {
    autoIndex: true,
  });

  isConnected = true;
}
