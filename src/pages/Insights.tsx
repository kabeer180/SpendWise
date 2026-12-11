import { useMemo, useRef, useState } from 'react';
import { Lightbulb, MessageCircle, Send } from 'lucide-react';
import { useStore } from '../state/store';
import { Badge, Button, Card, cx, EmptyState, Input, PageHeader, Stat } from '../components/ui';
import { errorMessage, useToast } from '../components/Toast';
import { answerQuestion, EXAMPLE_QUESTIONS, type AssistantAnswer } from '../domain/assistant';
import { monthSummary } from '../domain/calculations';
import { addMonthsToKey, formatMonth, monthKey } from '../domain/dates';
import { generateInsights, MIN_TRANSACTIONS_FOR_INSIGHTS, summarizePotentialSavings, type Insight } from '../domain/insights';
import { formatINR } from '../domain/money';
import type { InsightFeedback } from '../domain/types';

const FEEDBACK: ReadonlyArray<{ value: InsightFeedback; label: string }> = [
  { value: 'useful', label: 'Useful' },
  { value: 'unnecessary', label: 'Unnecessary spending' },
  { value: 'justified', label: 'Justified' },
];

function InsightCard({ insight, feedback }: { insight: Insight; feedback: InsightFeedback | undefined }) {
  const { actions } = useStore();
  const toast = useToast();
  const set = async (value: InsightFeedback) => {
    try {
      await actions.setInsightFeedback(insight.id, feedback === value ? null : value);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Card className={cx(feedback === 'justified' && 'opacity-70')}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">{insight.title}</h3>
        {insight.severity === 'warning' && <Badge tone="warning">Worth a look</Badge>}
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="sr-only">Pattern</dt>
          <dd className="text-slate-700 dark:text-slate-300">{insight.pattern}</dd>
        </div>
        <div className="flex items-baseline gap-2">
          <dt className="text-slate-500 dark:text-slate-400">{insight.amountLabel}:</dt>
          <dd className="num font-semibold text-slate-900 dark:text-white">{formatINR(insight.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Why it matters</dt>
          <dd className="text-slate-600 dark:text-slate-300">{insight.why}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Suggestion</dt>
          <dd className="text-slate-600 dark:text-slate-300">{insight.suggestion}</dd>
        </div>
        {insight.monthlySavings > 0 && (
          <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
            <dt className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Possible savings (an estimate, not money saved yet)</dt>
            <dd className="num mt-0.5 text-emerald-800 dark:text-emerald-300">
              {formatINR(insight.monthlySavings)} a month · {formatINR(insight.yearlySavings)} a year
            </dd>
          </div>
        )}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="How do you see this?">
        {FEEDBACK.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={feedback === f.value}
            onClick={() => void set(f.value)}
            className={cx(
              'rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              feedback === f.value
                ? 'bg-brand-600 text-white ring-brand-600'
                : 'text-slate-600 ring-slate-300 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
    </Card>
  );
}

interface ChatEntry {
  id: number;
  question: string;
  answer: AssistantAnswer;
}

function Assistant() {
  const { data, today } = useStore();
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ChatEntry[]>([]);
  const nextId = useRef(1);

  const ask = (q: string) => {
    const text = q.trim().slice(0, 300);
    if (!text) return;
    const answer = answerQuestion(text, data, today);
    setHistory((h) => [{ id: nextId.current++, question: text, answer }, ...h].slice(0, 20));
    setQuestion('');
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-brand-600" aria-hidden /> Ask about your money
        </span>
      }
      description="Answers are calculated from your own records on this device. No AI service is used and nothing is sent anywhere."
    >
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label htmlFor="assistant-q" className="sr-only">
          Your question
        </label>
        <Input id="assistant-q" value={question} maxLength={300} placeholder="How much did I spend on food last month?" onChange={(e) => setQuestion(e.target.value)} />
        <Button type="submit" aria-label="Ask" disabled={!question.trim()}>
          <Send className="h-4 w-4" aria-hidden />
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => ask(q)}
            className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {q}
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <ul className="mt-5 space-y-4" aria-live="polite">
          {history.map((entry) => (
            <li key={entry.id} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3 py-2 text-sm text-white">{entry.question}</p>
              <div className="w-fit max-w-[95%] rounded-2xl rounded-bl-md bg-slate-100 px-3 py-2 text-sm text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                <p>{entry.answer.answer}</p>
                {entry.answer.details.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {entry.answer.details.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Insights() {
  const { data, today, categoryMap } = useStore();
  const month = monthKey(today);
  const insights = useMemo(
    () => generateInsights({ transactions: data.transactions, recurring: data.recurring, settings: data.settings, categories: categoryMap, today }),
    [data.transactions, data.recurring, data.settings, categoryMap, today],
  );
  const savings = summarizePotentialSavings(insights, data.insightFeedback);
  const actual = monthSummary(data.transactions, month);
  const lastMonth = monthSummary(data.transactions, addMonthsToKey(month, -1));
  const expenseCount = data.transactions.filter((t) => t.type === 'expense').length;

  return (
    <>
      <PageHeader title="Insights" description="Simple, explainable checks on your own spending. Mark each one so SpendWise learns what matters to you." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Actually saved in ${formatMonth(month, true)}`} value={formatINR(actual.savings)} tone={actual.savings < 0 ? 'negative' : 'positive'} hint="Income minus spending, so far" />
        <Stat label={`Saved in ${formatMonth(addMonthsToKey(month, -1), true)}`} value={formatINR(lastMonth.savings)} tone={lastMonth.savings < 0 ? 'negative' : 'neutral'} />
        <Stat label="Possible savings" value={`${formatINR(savings.potentialMonthly)}/mo`} hint={`${formatINR(savings.potentialMonthly * 12)} a year, if you act on these`} tone="info" />
        <Stat label="From spending you marked unnecessary" value={`${formatINR(savings.confirmedMonthly)}/mo`} hint="Your most realistic savings" />
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {insights.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Lightbulb className="h-6 w-6" aria-hidden />}
                title={expenseCount < MIN_TRANSACTIONS_FOR_INSIGHTS ? 'Not enough data yet' : 'Nothing stands out right now'}
                message={
                  expenseCount < MIN_TRANSACTIONS_FOR_INSIGHTS
                    ? `Add at least ${MIN_TRANSACTIONS_FOR_INSIGHTS} expenses, ideally over a few weeks, and SpendWise will point out patterns worth a look.`
                    : 'Your spending this month looks steady compared with your usual months. Check back as you add more.'
                }
              />
            </Card>
          ) : (
            insights.map((i) => <InsightCard key={i.id} insight={i} feedback={data.insightFeedback[i.id]} />)
          )}
          {insights.length > 0 && (
            <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
              Estimates that cover the same spending are only counted once in the totals. Insights you mark “Justified” are left out.
            </p>
          )}
        </div>
        <div className="lg:col-span-2">
          <Assistant />
        </div>
      </div>
    </>
  );
}
