import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { describeAiError } from "@/lib/ai/client";
import { UnknownBookError, generateQuiz } from "@/lib/ai/coach";
import { aiIsDown } from "@/lib/ai/fallback";
import { PlanGenerationError } from "@/lib/ai/starter-plan";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const body = z.object({
  userChallengeId: z.uuid(),
  book: z.string().trim().min(2, "Enter the book’s title.").max(200),
  author: z.string().trim().max(120),
});

/**
 * Generates a five-question quiz on a book for a running challenge. The answer key is stored
 * where the browser cannot read it; only the questions are returned.
 */
export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "That request was not valid." }, { status: 400 });
  const { userChallengeId, book, author } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });

  const { data: row } = await supabase.from("user_challenges").select("id, status").eq("id", userChallengeId).eq("user_id", user.id).maybeSingle();
  if (!row || row.status !== "active") return NextResponse.json({ error: "Quizzes can only be taken on a running challenge." }, { status: 400 });

  // The answer key is written with the service role so that nobody can create a quiz with a key they know.
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "The AI quiz is not set up on this server yet (SUPABASE_SERVICE_ROLE_KEY is missing). Submit a book summary instead." }, { status: 503 });
  }

  try {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: "quiz" });
    const quiz = await generateQuiz(book, author);
    const { data: attemptId, error } = await admin.rpc("create_quiz_attempt", {
      p_user: user.id,
      p_user_challenge_id: userChallengeId,
      p_book: author ? `${book} — ${author}` : book,
      p_questions: quiz.questions,
      p_key: quiz.key,
    });
    if (error || !attemptId) {
      const message = error?.code === "P0001" ? error.message.charAt(0).toUpperCase() + error.message.slice(1) + "." : "The quiz could not be saved. Try again.";
      return NextResponse.json({ error: message }, { status: error?.code === "P0001" ? 400 : 500 });
    }
    return NextResponse.json({ attemptId, questions: quiz.questions });
  } catch (error) {
    if (error instanceof UnknownBookError) {
      return NextResponse.json({ error: "ASCEND AI doesn’t know this book well enough to write a fair quiz. Check the title and author, or submit a book summary instead." }, { status: 422 });
    }
    if (error instanceof PlanGenerationError) return NextResponse.json({ error: error.message }, { status: 422 });
    if (aiIsDown(error)) {
      return NextResponse.json(
        { error: "The AI quiz needs ASCEND AI, which is unavailable right now. Submit a book summary as your proof instead — it counts the same.", aiDown: true },
        { status: 503 },
      );
    }
    const { status, message } = describeAiError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
