/** Answers as plain text, each under the question text copied at submission (E04-REQ-36). */
export function Answers({ answers, testId }: { answers: { questionId: string; label: string; answer: string; requiredBlank?: boolean }[]; testId: string }) {
  return (
    <dl className="mt-2 flex flex-col gap-2.5" data-testid={testId}>
      {answers.map((a) => (
        <div key={a.questionId}>
          <dt className="text-sm font-semibold text-espresso">{a.label}</dt>
          <dd className="whitespace-pre-wrap break-words text-[15px]">{a.answer || <span className="text-text-muted">{a.requiredBlank ? "Left blank (required)" : "No answer"}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
