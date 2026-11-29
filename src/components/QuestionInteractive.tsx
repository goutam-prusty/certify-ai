import React, { useEffect, useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { SUPPORTED_QUESTION_TYPES } from '../lib/questionEngine';
import type { Question } from '../types/models';

interface QuestionInteractiveProps {
  question: Question;
  selectedAnswer: string[];
  onChange: (nextAnswer: string[]) => void;
  revealed?: boolean;
  disabled?: boolean;
  showSourceBadge?: boolean;
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const QuestionSourceBadge: React.FC<{ question: Question }> = ({ question }) => {
  const isAi = question.source === 'ai_generated';
  const typeMeta = SUPPORTED_QUESTION_TYPES.find((t) => t.value === question.questionType);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {isAi ? (
        <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300">
          <Sparkles className="h-3 w-3" />
          AI-Generated Practice
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
          <ShieldCheck className="h-3 w-3" />
          {question.source === 'imported' || question.source === 'imported_ai_structured'
            ? 'Verified Library (Imported)'
            : 'Verified Library'}
        </span>
      )}
      <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
        {typeMeta?.label || question.questionType}
      </span>
    </div>
  );
};

export const QuestionInteractive: React.FC<QuestionInteractiveProps> = ({
  question,
  selectedAnswer,
  onChange,
  revealed = false,
  disabled = false,
  showSourceBadge = true,
}) => {
  const isMulti = question.questionType === 'multi_select' || (question.questionType !== 'matching' && question.questionType !== 'ordering' && question.correctAnswer.length > 1);
  const isLocked = disabled || revealed;

  // Deterministic right-hand options for Matching
  const shuffledRightOptions = useMemo(() => {
    if (!question.matchingPairs || question.matchingPairs.length === 0) return [];
    return deterministicShuffle(
      question.matchingPairs.map((p) => ({ rightId: p.rightId, rightText: p.rightText })),
      question.questionId + '_match',
    );
  }, [question.matchingPairs, question.questionId]);

  // Deterministic initial order for Ordering
  const initialOrderingIds = useMemo(() => {
    if (!question.orderingItems || question.orderingItems.length === 0) return [];
    const shuffled = deterministicShuffle(question.orderingItems, question.questionId + '_order');
    return shuffled.map((item) => item.id);
  }, [question.orderingItems, question.questionId]);

  // Ensure ordering questions have an initial order ready when rendered
  useEffect(() => {
    if (
      question.questionType === 'ordering' &&
      initialOrderingIds.length > 0 &&
      selectedAnswer.length === 0 &&
      !revealed
    ) {
      onChange(initialOrderingIds);
    }
  }, [question.questionType, initialOrderingIds, selectedAnswer.length, revealed, onChange]);

  const toggleChoiceOption = (optId: string) => {
    if (isLocked) return;
    if (isMulti) {
      const exists = selectedAnswer.includes(optId);
      onChange(exists ? selectedAnswer.filter((id) => id !== optId) : [...selectedAnswer, optId]);
    } else {
      onChange([optId]);
    }
  };

  // Matching helpers
  const matchingMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const entry of selectedAnswer) {
      const [l, r] = entry.split('=');
      if (l && r) map[l] = r;
    }
    return map;
  }, [selectedAnswer]);

  const expectedMatchingMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const entry of question.correctAnswer || []) {
      const [l, r] = entry.split('=');
      if (l && r) map[l.toLowerCase()] = r.toLowerCase();
    }
    return map;
  }, [question.correctAnswer]);

  const handleMatchSelect = (leftId: string, rightId: string) => {
    if (isLocked) return;
    const nextMap = { ...matchingMap };
    if (!rightId) {
      delete nextMap[leftId];
    } else {
      nextMap[leftId] = rightId;
    }
    const nextArr = Object.entries(nextMap).map(([l, r]) => `${l}=${r}`);
    onChange(nextArr);
  };

  // Ordering helpers
  const currentOrderIds =
    selectedAnswer.length > 0 ? selectedAnswer : initialOrderingIds;

  const moveOrderItem = (index: number, delta: -1 | 1) => {
    if (isLocked) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= currentOrderIds.length) return;
    const copy = [...currentOrderIds];
    [copy[index], copy[targetIdx]] = [copy[targetIdx], copy[index]];
    onChange(copy);
  };

  const orderingItemById = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of question.orderingItems || []) {
      m.set(item.id, item.text);
    }
    return m;
  }, [question.orderingItems]);

  return (
    <div className="space-y-4">
      {showSourceBadge && <QuestionSourceBadge question={question} />}

      {/* Extended Case Study Context */}
      {question.caseContext && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-4 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-300">
            <BookOpen className="h-3.5 w-3.5" />
            Case Study Context
          </div>
          <p className="text-sm leading-relaxed text-slate-200 whitespace-pre-line">
            {question.caseContext}
          </p>
        </div>
      )}

      {/* Question Stem */}
      <div className="space-y-1.5">
        <p className="text-base font-medium leading-relaxed text-white whitespace-pre-line">
          {question.questionText}
        </p>
        {question.questionType === 'multi_select' && (
          <p className="text-xs text-blue-400">
            Select all correct options ({question.correctAnswer.length} expected).
          </p>
        )}
        {question.questionType === 'matching' && (
          <p className="text-xs text-blue-400">
            Match each item on the left with its correct counterpart on the right.
          </p>
        )}
        {question.questionType === 'ordering' && (
          <p className="text-xs text-blue-400">
            Arrange the steps below in the exact correct sequence from first (1) to last.
          </p>
        )}
      </div>

      {/* Interactive Answer Input by Question Type */}
      {question.questionType === 'matching' && question.matchingPairs && question.matchingPairs.length > 0 ? (
        <div className="space-y-2.5">
          {question.matchingPairs.map((pair) => {
            const chosenRight = matchingMap[pair.leftId] || '';
            const expectedRight = expectedMatchingMap[pair.leftId.toLowerCase()] || pair.rightId.toLowerCase();
            const isPairCorrect = revealed && chosenRight.toLowerCase() === expectedRight;
            const isPairWrong = revealed && !isPairCorrect;

            return (
              <div
                key={pair.leftId}
                className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-3 rounded-lg border p-3.5 transition-colors ${
                  isPairCorrect
                    ? 'border-emerald-500/60 bg-emerald-500/10'
                    : isPairWrong
                      ? 'border-rose-500/60 bg-rose-500/10'
                      : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="sm:col-span-6 flex items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-blue-400 shrink-0">
                    {pair.leftId}
                  </span>
                  <span className="text-sm text-white">{pair.leftText}</span>
                </div>
                <div className="sm:col-span-6 flex items-center gap-2">
                  <select
                    disabled={isLocked}
                    value={chosenRight}
                    onChange={(e) => handleMatchSelect(pair.leftId, e.target.value)}
                    aria-label={`Match for ${pair.leftText}`}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-80"
                  >
                    <option value="">Select match...</option>
                    {shuffledRightOptions.map((opt) => (
                      <option key={opt.rightId} value={opt.rightId}>
                        {opt.rightText}
                      </option>
                    ))}
                  </select>
                  {isPairCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                  {isPairWrong && <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}
                </div>
                {isPairWrong && (
                  <div className="sm:col-span-12 text-xs text-emerald-400">
                    Correct match: {pair.rightText}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : question.questionType === 'ordering' && question.orderingItems && question.orderingItems.length > 0 ? (
        <div className="space-y-2">
          {currentOrderIds.map((itemId, idx) => {
            const expectedAtIdx = question.correctAnswer[idx];
            const isPosCorrect =
              revealed && expectedAtIdx && expectedAtIdx.toLowerCase() === itemId.toLowerCase();
            const isPosWrong = revealed && !isPosCorrect;
            const text = orderingItemById.get(itemId) || itemId;

            return (
              <div
                key={itemId}
                className={`flex items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors ${
                  isPosCorrect
                    ? 'border-emerald-500/60 bg-emerald-500/10'
                    : isPosWrong
                      ? 'border-rose-500/60 bg-rose-500/10'
                      : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-600/20 font-mono text-xs font-bold text-blue-300">
                    {idx + 1}
                  </span>
                  <span className="text-sm text-white">{text}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isLocked && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveOrderItem(idx, -1)}
                        aria-label={`Move step ${idx + 1} up`}
                        className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === currentOrderIds.length - 1}
                        onClick={() => moveOrderItem(idx, 1)}
                        aria-label={`Move step ${idx + 1} down`}
                        className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {isPosCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  {isPosWrong && <XCircle className="h-4 w-4 text-rose-400" />}
                </div>
              </div>
            );
          })}

          {revealed && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
              <p className="font-semibold text-emerald-400 mb-1">Correct Sequence:</p>
              <ol className="list-decimal pl-5 space-y-0.5">
                {question.correctAnswer.map((id) => (
                  <li key={id}>{orderingItemById.get(id) || id}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      ) : (
        /* Choice-based types: single_choice, multi_select, true_false, scenario, troubleshooting, case_study */
        <div
          className={
            question.questionType === 'true_false'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'space-y-2.5'
          }
        >
          {question.options.map((opt) => {
            const isSelected = selectedAnswer.includes(opt.id);
            const isCorrectOption = question.correctAnswer.includes(opt.id);

            let cardStyle = 'border-slate-800 bg-slate-900/50 hover:border-slate-600';
            if (revealed) {
              if (isCorrectOption) {
                cardStyle = 'border-emerald-500/60 bg-emerald-500/10';
              } else if (isSelected && !isCorrectOption) {
                cardStyle = 'border-rose-500/60 bg-rose-500/10';
              }
            } else if (isSelected) {
              cardStyle = 'border-blue-500 bg-blue-600/15';
            }

            const optionExp = question.explanations?.options?.[opt.id];

            return (
              <button
                key={opt.id}
                type="button"
                disabled={isLocked}
                onClick={() => toggleChoiceOption(opt.id)}
                className={`w-full text-left rounded-lg border p-3.5 transition-colors ${cardStyle}`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                      revealed && isCorrectOption
                        ? 'border-emerald-500 bg-emerald-600 text-white theme-on-accent'
                        : revealed && isSelected && !isCorrectOption
                          ? 'border-rose-500 bg-rose-600 text-white theme-on-accent'
                          : isSelected
                            ? 'border-blue-500 bg-blue-600 text-white theme-on-accent'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.id}
                  </span>
                  <div className="flex-1 space-y-1">
                    <p className="text-sm text-white">{opt.text}</p>
                    {revealed && optionExp && (
                      <p className="text-xs text-slate-400 leading-relaxed">{optionExp}</p>
                    )}
                  </div>
                  {revealed && isCorrectOption && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-1" />
                  )}
                  {revealed && isSelected && !isCorrectOption && (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400 mt-1" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Provenance & References when revealed */}
      {revealed && (question.references?.length || question.provenance?.sourceFileName) && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-slate-300">
            <FileText className="h-3.5 w-3.5 text-blue-400" />
            References & Provenance
          </div>
          {question.provenance?.sourceFileName && (
            <p>
              Source: <span className="font-mono text-slate-300">{question.provenance.sourceFileName}</span>
              {question.provenance.sourceSection ? ` · ${question.provenance.sourceSection}` : ''}
            </p>
          )}
          {question.references?.map((ref, idx) => (
            <p key={idx}>
              • {ref.title}
              {ref.section ? ` (${ref.section})` : ''}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
