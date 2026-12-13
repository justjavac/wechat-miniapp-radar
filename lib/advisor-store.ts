import { randomUUID } from "node:crypto";
import { createDb } from "@/db/client";
import { advisorSessions } from "@/db/schema";
import type { AdvisorAnswer } from "@/lib/advisor";

export async function persistAdvisorSession(answer: AdvisorAnswer) {
  if (!process.env.DATABASE_URL) return false;

  const db = createDb();
  const id = randomUUID();

  await db.insert(advisorSessions).values({
    id,
    question: answer.question,
    answer
  });

  return true;
}
