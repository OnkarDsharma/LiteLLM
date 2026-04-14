import { ChatSession } from "../models/ChatSession.js";

export type ChatRole = "system" | "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export async function getOrCreateSession(passId: string, userId: string): Promise<ChatMessage[]> {
  const session = await ChatSession.findOneAndUpdate(
    { passId, userId },
    { $setOnInsert: { passId, userId, messages: [] } },
    { new: true, upsert: true }
  ).lean();

  if (!session) {
    return [];
  }

  return session.messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

export async function appendMessages(
  passId: string,
  userId: string,
  messages: ChatMessage[]
): Promise<void> {
  if (messages.length === 0) {
    return;
  }

  await ChatSession.updateOne(
    { passId, userId },
    {
      $push: {
        messages: {
          $each: messages,
        },
      },
    },
    { upsert: true }
  );
}
