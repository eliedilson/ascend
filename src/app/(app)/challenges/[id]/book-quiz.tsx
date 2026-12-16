"use client";

import { BookOpenCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { BookPicker } from "@/components/book-picker";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { RECALL_QUESTIONS, type QuizQuestion } from "@/lib/coach";
import { submitQuiz, submitRecallQuiz } from "../actions";

type Quiz = { attemptId: string; questions: QuizQuestion[] };
type Graded = { score: number; passed: boolean; answers: number[] };

/** Proof by quiz: ASCEND AI writes five questions on the book; four correct answers count as proof. */
export function BookQuiz({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [book, setBook] = useState("");
  const [author, setAuthor] = useState("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [picked, setPicked] = useState<(number | null)[]>([null, null, null, null, null]);
  const [graded, setGraded] = useState<Graded | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // When ASCEND AI can't write a quiz, the built-in recall quiz takes over.
  const [recall, setRecall] = useState(false);
  const [answers, setAnswers] = useState<string[]>(["", "", "", "", ""]);
  const [recallDone, setRecallDone] = useState(false);

  function submitRecall(e: React.FormEvent) {
    e.preventDefault();
    const short = answers.findIndex((a) => a.trim().length < 60);
    if (short >= 0) return setError(`Answer ${short + 1} needs at least 60 characters.`);
    setError(null);
    start(async () => {
      const result = await submitRecallQuiz(id, { book: author.trim() ? `${book.trim()} — ${author.trim()}` : book.trim(), answers });
      if (!result.ok) return setError(result.error);
      setRecallDone(true);
    });
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    if (book.trim().length < 2) return setError("Enter the book’s title.");
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/coach/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userChallengeId: id, book, author }) });
      const data = (await response.json().catch(() => null)) as (Quiz & { error?: string; recall?: boolean }) | null;
      if (data?.recall) return setRecall(true);
      if (!response.ok || !data?.attemptId) return setError(data?.error ?? "The quiz could not be created. Try again.");
      setQuiz({ attemptId: data.attemptId, questions: data.questions });
      setPicked([null, null, null, null, null]);
      setGraded(null);
    } catch {
      setError("The quiz could not be created. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function grade() {
    if (!quiz || picked.some((p) => p === null)) return setError("Answer all five questions.");
    setError(null);
    start(async () => {
      const result = await submitQuiz(id, quiz.attemptId, picked as number[]);
      if (!result.ok) return setError(result.error);
      setGraded({ score: result.score, passed: result.passed, answers: result.answers });
    });
  }

  if (!open) {
    return (
      <div className="mt-5 border-t border-line pt-5">
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <BookOpenCheck size={15} aria-hidden /> Prove a book with a quiz instead
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4 border-t border-line pt-5">
      <div>
        <h3 className="text-sm font-medium text-ink">Quiz on a book</h3>
        <p className="mt-1 text-sm text-ink-muted">Five questions on what the book actually says. Four correct answers count as your proof. One try per quiz, three quizzes a day.</p>
      </div>

      {recall ? (
        recallDone ? (
          <Notice tone="success">Your answers have been added as proof.</Notice>
        ) : (
          <form onSubmit={submitRecall} noValidate className="space-y-4">
            <Notice tone="info">
              ASCEND AI can’t write a quiz on “{book.trim()}” right now, so here is the built-in recall quiz: five questions answered from memory. ASCEND checks that you answered each one, not whether you’re
              right — your proof says so.
            </Notice>
            {RECALL_QUESTIONS.map((q, i) => (
              <Field key={i} label={`${i + 1}. ${q}`} htmlFor={`recall-${i}`} hint={`${answers[i].trim().length} of at least 60 characters`}>
                <Textarea id={`recall-${i}`} rows={3} maxLength={800} className="min-h-20!" value={answers[i]} onChange={(e) => setAnswers((a) => a.map((x, k) => (k === i ? e.target.value : x)))} />
              </Field>
            ))}
            {error ? <Notice>{error}</Notice> : null}
            <div className="flex gap-2">
              <Button type="submit" variant="secondary" disabled={pending}>
                {pending ? "Saving…" : "Submit my answers as proof"}
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => setRecall(false)}>
                Back
              </Button>
            </div>
          </form>
        )
      ) : !quiz ? (
        <form onSubmit={generate} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <BookPicker
                id="quiz-find"
                onPick={(b) => {
                  setBook(b.title);
                  setAuthor(b.author);
                }}
              />
            </div>
            <Field label="Book title" htmlFor="quiz-book">
              <Input id="quiz-book" maxLength={200} value={book} onChange={(e) => setBook(e.target.value)} />
            </Field>
            <Field label="Author" htmlFor="quiz-author" hint="Optional, but it helps.">
              <Input id="quiz-author" maxLength={120} value={author} onChange={(e) => setAuthor(e.target.value)} />
            </Field>
          </div>
          {error ? <Notice>{error}</Notice> : null}
          <div className="flex gap-2">
            <Button type="submit" variant="secondary" disabled={loading}>
              {loading ? "Writing your quiz…" : "Create my quiz"}
            </Button>
            <Button variant="ghost" disabled={loading} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          {quiz.questions.map((q, i) => (
            <fieldset key={i} disabled={!!graded || pending} data-question={i}>
              <legend className="text-sm font-medium text-ink">
                {i + 1}. {q.question}
              </legend>
              <div className="mt-2 space-y-1.5">
                {q.options.map((option, j) => {
                  const isCorrect = graded && graded.answers[i] === j;
                  const isWrongPick = graded && picked[i] === j && graded.answers[i] !== j;
                  return (
                    <label
                      key={j}
                      className={cn(
                        "flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-sm transition-colors",
                        isCorrect ? "border-success/50 bg-success/10 text-ink" : isWrongPick ? "border-danger/40 bg-danger-soft text-ink" : picked[i] === j ? "border-primary/60 bg-primary-soft text-ink" : "border-line text-ink-muted hover:border-line-strong",
                      )}
                    >
                      <input
                        type="radio"
                        name={`quiz-${i}`}
                        checked={picked[i] === j}
                        onChange={() => setPicked((p) => p.map((x, k) => (k === i ? j : x)))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                      />
                      <span>
                        {option}
                        {isCorrect ? <span className="sr-only"> (correct answer)</span> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}

          {error ? <Notice>{error}</Notice> : null}
          {graded ? (
            <>
              <Notice tone={graded.passed ? "success" : "info"}>
                {graded.passed
                  ? `${graded.score} of 5 correct. Your quiz has been added as proof.`
                  : `${graded.score} of 5 correct — four are needed. Go back to the book, then try a new quiz, or submit a book summary instead.`}
              </Notice>
              {!graded.passed ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuiz(null);
                    setGraded(null);
                  }}
                >
                  Try a new quiz
                </Button>
              ) : null}
            </>
          ) : (
            <Button variant="secondary" disabled={pending} onClick={grade}>
              {pending ? "Checking…" : "Submit my answers"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
