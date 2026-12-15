import { followsTopic } from "@/lib/chat-intent";
import { authorAnswer } from "@/services/author-answer";
// Single-instance demo budget shared by all visitors.
let minute = 0;
let requests = 0;
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 500)
    return Response.json({ error: "请输入 1 至 500 字的问题。" }, { status: 400 });
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) {
    minute = now;
    requests = 0;
  }
  if (++requests > 30) return Response.json({ error: "提问人数较多，请稍后再试。" }, { status: 429 });

  const previous = typeof body.previous === "string" ? body.previous.slice(0, 500) : "";
  return authorAnswer(request, question, followsTopic(question) ? previous : "", "local");
}
