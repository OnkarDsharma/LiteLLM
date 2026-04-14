import { InferSchemaType, Schema, model } from "mongoose";

const messageSchema = new Schema(
  {
    role: {
      type: String,
      enum: ["system", "user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    _id: false,
    timestamps: true,
  }
);

const chatSessionSchema = new Schema(
  {
    passId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

chatSessionSchema.index({ passId: 1, userId: 1 }, { unique: true });

export type ChatSessionDocument = InferSchemaType<typeof chatSessionSchema>;

export const ChatSession = model("ChatSession", chatSessionSchema);
