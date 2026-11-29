import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiService } from '../../services/api';
import {
  createCustomFlashcard,
  deleteFlashcard,
  fetchLibraryFlashcardsByCertification,
  fetchUserFlashcards,
  logStudyActivityAndGamification,
  recalculateAndPersistReadiness,
  reviewFlashcard,
  syncLibraryFlashcardsToLearner,
} from '../../services/firestoreService';
import type { Flashcard, QuestionDifficulty } from '../../types/models';

type QueueTab = 'due' | 'overdue' | 'upcoming' | 'mastered' | 'all';

export default function FlashcardsPage() {
  const { firebaseUser, activeCertification, refreshUserData } = useAuth();

  const [cards, setCards] = useState<Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<QueueTab>('due');

  // Interactive Study Mode
  const [studying, setStudying] = useState(false);
  const [studyQueue, setStudyQueue] = useState<Flashcard[]>([]);
  const [studyIndex, setStudyIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewedInSession, setReviewedInSession] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);

  // Create custom card modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newDomainId, setNewDomainId] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<QuestionDifficulty>('Medium');
  const [creating, setCreating] = useState(false);

  // AI flashcard generation & library sync
  const [aiGenBusy, setAiGenBusy] = useState(false);
  const [libraryCount, setLibraryCount] = useState(0);
  const [syncingLibrary, setSyncingLibrary] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [list, libCards] = await Promise.all([
          fetchUserFlashcards(firebaseUser.uid, activeCertification.certificationId),
          fetchLibraryFlashcardsByCertification(activeCertification.certificationId).catch(() => []),
        ]);
        if (!active) return;
        setCards(list);
        setLibraryCount(libCards.length);
        if (activeCertification.domains[0]) {
          setNewDomainId(activeCertification.domains[0].domainId);
        }
      } catch (err) {
        console.error('Failed loading flashcards:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification]);

  const buckets = useMemo(() => {
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const due = cards.filter((c) => new Date(c.nextReviewAt).getTime() <= now);
    const overdue = cards.filter((c) => new Date(c.nextReviewAt).getTime() < dayAgo);
    const upcoming = cards.filter(
      (c) => new Date(c.nextReviewAt).getTime() > now && c.masteryStatus !== 'mastered',
    );
    const mastered = cards.filter((c) => c.masteryStatus === 'mastered');
    const retentionPct =
      cards.length > 0
        ? Math.round(
            (cards.filter((c) => c.masteryStatus === 'mastered' || c.masteryStatus === 'review')
              .length /
              cards.length) *
              100,
          )
        : 0;
    return { due, overdue, upcoming, mastered, retentionPct };
  }, [cards]);

  const visibleCards = useMemo(() => {
    if (activeTab === 'due') return buckets.due;
    if (activeTab === 'overdue') return buckets.overdue;
    if (activeTab === 'upcoming') return buckets.upcoming;
    if (activeTab === 'mastered') return buckets.mastered;
    return cards;
  }, [activeTab, buckets, cards]);

  function startReviewSession(queue: Flashcard[]) {
    if (queue.length === 0) return;
    setStudyQueue(queue);
    setStudyIndex(0);
    setRevealed(false);
    setReviewedInSession(0);
    setStudying(true);
  }

  async function handleRate(rating: 'again' | 'hard' | 'good' | 'easy') {
    const card = studyQueue[studyIndex];
    if (!card || ratingBusy) return;
    setRatingBusy(true);
    try {
      const updated = await reviewFlashcard(card, rating);
      setCards((prev) => prev.map((c) => (c.flashcardId === updated.flashcardId ? updated : c)));
      const nextCount = reviewedInSession + 1;
      setReviewedInSession(nextCount);

      if (studyIndex + 1 < studyQueue.length) {
        setStudyIndex((i) => i + 1);
        setRevealed(false);
      } else {
        setStudying(false);
        if (firebaseUser && activeCertification) {
          await logStudyActivityAndGamification({
            userId: firebaseUser.uid,
            certificationId: activeCertification.certificationId,
            activityType: 'flashcards',
            duration: Math.max(2, Math.round(nextCount * 0.6)),
            xpEarned: nextCount * 10,
          });
          await recalculateAndPersistReadiness(firebaseUser.uid, activeCertification);
          await refreshUserData();
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save review rating.');
    } finally {
      setRatingBusy(false);
    }
  }

  async function handleCreateCustomCard(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !activeCertification || !newFront.trim() || !newBack.trim()) return;
    setCreating(true);
    setErrorMsg('');
    try {
      const created = await createCustomFlashcard({
        userId: firebaseUser.uid,
        certificationId: activeCertification.certificationId,
        domainId: newDomainId || activeCertification.domains[0]?.domainId,
        topic: newTopic.trim() || 'Custom Concept',
        difficulty: newDifficulty,
        front: newFront.trim(),
        back: newBack.trim(),
      });
      setCards((prev) => [created, ...prev]);
      setNewFront('');
      setNewBack('');
      setNewTopic('');
      setShowCreateModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create flashcard.');
    } finally {
      setCreating(false);
    }
  }

  async function handleSyncLibraryCards() {
    if (!firebaseUser || !activeCertification) return;
    setSyncingLibrary(true);
    setErrorMsg('');
    setStatusNotice('');
    try {
      const added = await syncLibraryFlashcardsToLearner(
        firebaseUser.uid,
        activeCertification.certificationId,
      );
      const updatedList = await fetchUserFlashcards(
        firebaseUser.uid,
        activeCertification.certificationId,
      );
      setCards(updatedList);
      setStatusNotice(
        added > 0
          ? `Added ${added} verified library flashcard${added === 1 ? '' : 's'} to your spaced-repetition queue.`
          : 'All approved library flashcards for this certification are already in your queue.',
      );
      if (added > 0) setActiveTab('due');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sync library flashcards.');
    } finally {
      setSyncingLibrary(false);
    }
  }

  async function handleGenerateAiFlashcards() {
    if (!firebaseUser || !activeCertification) return;
    setAiGenBusy(true);
    setErrorMsg('');
    setStatusNotice('');
    try {
      const dom = activeCertification.domains[0];
      const res = await apiService.generateFlashcards({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        domainName: dom?.name || activeCertification.name,
        topic: dom?.topics[0] || dom?.name || activeCertification.examCode,
        count: 5,
      });
      const saved: Flashcard[] = [];
      for (const item of res.flashcards) {
        const created = await createCustomFlashcard({
          userId: firebaseUser.uid,
          certificationId: activeCertification.certificationId,
          domainId: dom?.domainId,
          topic: `${dom?.topics[0] || 'High-Yield Card'} (AI-Generated)`,
          difficulty: item.difficulty,
          front: item.front,
          back: item.back,
        });
        saved.push(created);
      }
      setCards((prev) => [...saved, ...prev]);
      setActiveTab('due');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI flashcard generation failed.');
    } finally {
      setAiGenBusy(false);
    }
  }

  async function handleDelete(cardId: string) {
    try {
      await deleteFlashcard(cardId);
      setCards((prev) => prev.filter((c) => c.flashcardId !== cardId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete flashcard.');
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  const activeStudyCard = studyQueue[studyIndex];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            SM-2 Spaced Repetition · {activeCertification?.examCode}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Smart Flashcard Queue
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Every missed assessment, practice, or mock exam question lands here automatically for timed recall.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {libraryCount > 0 && (
            <button
              type="button"
              onClick={() => void handleSyncLibraryCards()}
              disabled={syncingLibrary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/45 disabled:opacity-50"
            >
              {syncingLibrary ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Sync Library Cards ({libraryCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            New Custom Card
          </button>
          <button
            type="button"
            onClick={handleGenerateAiFlashcards}
            disabled={aiGenBusy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-950/30 px-3.5 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-950/50 disabled:opacity-50"
          >
            {aiGenBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Generate 5 AI Cards
          </button>
          <button
            type="button"
            onClick={() => startReviewSession(buckets.due.length > 0 ? buckets.due : cards)}
            disabled={cards.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
          >
            <Layers className="h-3.5 w-3.5" />
            Study Queue ({buckets.due.length > 0 ? `${buckets.due.length} Due` : 'All Cards'})
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{statusNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Retention Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Due Today</p>
          <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {buckets.due.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Overdue</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {buckets.overdue.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Mastered</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {buckets.mastered.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Retention Mastery</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-400 tabular-nums">
            {buckets.retentionPct}%
          </p>
        </div>
      </div>

      {/* Interactive Study Deck */}
      {studying && activeStudyCard ? (
        <div className="rounded-2xl border border-blue-500/30 bg-[#111827] p-6 sm:p-8">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono">
              Card {studyIndex + 1} of {studyQueue.length} · {activeStudyCard.topic || 'Concept'} ·{' '}
              {activeStudyCard.difficulty || 'Medium'}
            </span>
            <button
              type="button"
              onClick={() => setStudying(false)}
              className="text-slate-400 hover:text-white"
            >
              Exit Study Mode
            </button>
          </div>

          <div className="mt-6 min-h-[160px] rounded-xl border border-slate-800 bg-slate-900/80 p-6">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-400">
              Prompt / Question
            </p>
            <p className="mt-3 font-display text-lg font-semibold leading-relaxed text-white">
              {activeStudyCard.front}
            </p>

            {revealed && (
              <div className="mt-6 border-t border-slate-800 pt-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Answer & Key Distinction
                </p>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-200">
                  {activeStudyCard.back}
                </p>
              </div>
            )}
          </div>

          <div className="mt-6">
            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-500"
              >
                <Eye className="h-4 w-4" />
                Reveal Answer
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-center text-xs text-slate-400">
                  Rate how effortlessly you recalled this concept to schedule your next review:
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => handleRate('again')}
                    className="rounded-lg border border-red-500/40 bg-red-950/30 py-3 text-center hover:bg-red-950/50 disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-red-300">Again</p>
                    <p className="text-[11px] text-red-400/80">10 minutes</p>
                  </button>
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => handleRate('hard')}
                    className="rounded-lg border border-amber-500/40 bg-amber-950/30 py-3 text-center hover:bg-amber-950/50 disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-amber-300">Hard</p>
                    <p className="text-[11px] text-amber-400/80">1 day</p>
                  </button>
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => handleRate('good')}
                    className="rounded-lg border border-blue-500/40 bg-blue-950/30 py-3 text-center hover:bg-blue-950/50 disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-blue-300">Good</p>
                    <p className="text-[11px] text-blue-400/80">3+ days</p>
                  </button>
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => handleRate('easy')}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 py-3 text-center hover:bg-emerald-950/50 disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-emerald-300">Easy</p>
                    <p className="text-[11px] text-emerald-400/80">7+ days</p>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Library & Queue Browser */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
            {(
              [
                ['due', `Daily Review Queue (${buckets.due.length})`],
                ['overdue', `Overdue (${buckets.overdue.length})`],
                ['upcoming', `Upcoming (${buckets.upcoming.length})`],
                ['mastered', `Mastered (${buckets.mastered.length})`],
                ['all', `All Library (${cards.length})`],
              ] as [QueueTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {visibleCards.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-white">
                {activeTab === 'due'
                  ? 'You have cleared all flashcards due right now!'
                  : 'No flashcards in this view yet.'}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Create a custom card, generate AI flashcards, or complete practice sets to populate your queue.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleCards.map((card) => (
                <div
                  key={card.flashcardId}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        {card.topic || 'General'} · {card.difficulty || 'Medium'} ·{' '}
                        <span className="capitalize text-blue-400">{card.masteryStatus}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(card.flashcardId)}
                        className="text-slate-500 hover:text-red-400"
                        aria-label="Delete flashcard"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-white">{card.front}</p>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-400">
                      {card.back}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
                    <span>
                      Interval: <strong className="font-mono text-slate-300">{card.interval}d</strong> ·
                      Reps: <strong className="font-mono text-slate-300">{card.repetitions}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => startReviewSession([card])}
                      className="font-semibold text-blue-400 hover:text-blue-300"
                    >
                      Review now →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Custom Flashcard Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-[#111827] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Create Custom Flashcard</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomCard} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-slate-400">Domain</label>
                  <select
                    value={newDomainId}
                    onChange={(e) => setNewDomainId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    {(activeCertification?.domains || []).map((d) => (
                      <option key={d.domainId} value={d.domainId}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Difficulty</label>
                  <select
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as QuestionDifficulty)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400">Topic Label</label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="e.g., S3 Encryption, VPC Endpoints, Bedrock Guardrails"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Front (Question / Prompt)</label>
                <textarea
                  required
                  rows={3}
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  placeholder="Enter the question or distinction you want to recall..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Back (Answer / Rule)</label>
                <textarea
                  required
                  rows={3}
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  placeholder="Enter the concise exam-ready answer..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Flashcard
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
