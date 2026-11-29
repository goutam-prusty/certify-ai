import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  Layers,
  RotateCw,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PublicLayout } from '../components/PublicLayout';
import { useAuth } from '../contexts/AuthContext';
import { DEMO_DASHBOARD_DATA, DEMO_TESTIMONIALS } from '../data/seedCatalog';
import { SEED_QUESTIONS } from '../data/seedQuestions';

const DEMO_SAMPLE_Q = SEED_QUESTIONS[10]; // AWS Bedrock Knowledge Bases scenario

export function HomePage() {
  const { certifications } = useAuth();

  // Catalogue Filters
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [difficultyFilter, setDifficultyFilter] = useState('All');

  // Interactive Product Demo State (No Account Required)
  const [demoTab, setDemoTab] = useState<
    'assessment' | 'domains' | 'plan' | 'flashcard' | 'exam' | 'readiness'
  >('assessment');
  const [demoSelectedOpt, setDemoSelectedOpt] = useState<string | null>(null);
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const [demoCardFlipped, setDemoCardFlipped] = useState(false);
  const [demoCardRating, setDemoCardRating] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(0);

  const providers = useMemo(
    () => ['All', ...Array.from(new Set(certifications.map((c) => c.provider)))],
    [certifications],
  );

  const filteredCerts = useMemo(() => {
    return certifications.filter((c) => {
      if (providerFilter !== 'All' && c.provider !== providerFilter) return false;
      if (levelFilter !== 'All' && c.level !== levelFilter) return false;
      if (difficultyFilter !== 'All' && c.difficulty !== difficultyFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.examCode.toLowerCase().includes(q) ||
          c.provider.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [certifications, difficultyFilter, levelFilter, providerFilter, search]);

  const steps = [
    {
      num: '01',
      tag: 'ASSESS',
      title: 'Take an adaptive diagnostic assessment',
      desc: 'In 12 minutes, our blueprint-aligned engine samples every examination domain, adapts question difficulty in real time, and isolates your exact knowledge gaps.',
      metric: 'Covers 100% of exam domains',
    },
    {
      num: '02',
      tag: 'LEARN',
      title: 'Study your highest-leverage weak topics',
      desc: 'Follow a dynamic 20-minute daily session built from weighted domain gaps — pairing AI-generated concept lessons with targeted scenario drills.',
      metric: 'Weighted by official exam blueprint',
    },
    {
      num: '03',
      tag: 'REPAIR',
      title: 'Convert mistakes into smart flashcards',
      desc: 'Every missed quiz or mock exam question becomes an atomic spaced-repetition card scheduled across optimal memory intervals until mastered.',
      metric: 'Automatic spaced-repetition repair',
    },
    {
      num: '04',
      tag: 'PROVE',
      title: 'Complete timed mocks & verify readiness',
      desc: 'Sit distraction-free, server-timed full mock examinations and track your evidence-adjusted Exam Readiness Score before booking your test center.',
      metric: 'Confidence-weighted readiness score',
    },
  ];

  const features = [
    {
      icon: Compass,
      title: 'Adaptive Knowledge Assessment',
      desc: 'Pinpoints domain-by-domain gaps by dynamically increasing challenge on strong topics and probing deeper on weak objectives.',
    },
    {
      icon: BookOpen,
      title: 'Personalized Daily Study Plans',
      desc: 'Every morning you receive a focused 20-minute blueprint combining a concept lesson, targeted quiz, and spaced-repetition deck.',
    },
    {
      icon: Sparkles,
      title: 'AI-Powered Practice Questions',
      desc: 'Original exam-style scenario, troubleshooting, and multi-select questions with full explanations for every correct and incorrect option.',
    },
    {
      icon: Layers,
      title: 'Smart Flashcards & Spaced Repetition',
      desc: 'Missed questions automatically enter your review queue with Again, Hard, Good, and Easy recall scheduling.',
    },
    {
      icon: FileCheck2,
      title: 'Timed Mock Examinations',
      desc: 'Realistic full-length exam simulator with server-enforced timers, review flagging, navigation grid, and post-exam domain diagnostics.',
    },
    {
      icon: BarChart3,
      title: 'Live Readiness Analytics',
      desc: 'Blends blueprint-weighted domain accuracy, mock exam trends, consistency, and flashcard mastery into a transparent readiness model.',
    },
  ];

  const comparisonRows = [
    { feature: 'Personalized study planning', video: 'Fixed linear playlist', bank: 'Manual filtering only', platform: 'Dynamic daily plan updated after every session' },
    { feature: 'Identifying knowledge gaps', video: 'None — watch everything', bank: 'Basic overall percentage', platform: 'Blueprint-weighted domain & topic gap diagnostics' },
    { feature: 'Adaptive questions', video: 'No', bank: 'Static random shuffle', platform: 'Difficulty & weak-domain adaptive engine' },
    { feature: 'Spaced repetition', video: 'No', bank: 'Manual bookmark lists', platform: 'Automatic mistake-to-flashcard SM-2 scheduler' },
    { feature: 'Practice examinations', video: 'Rare or static PDFs', bank: 'Client-side timers', platform: 'Server-timed simulator with domain breakdown' },
    { feature: 'Readiness analytics', video: 'Video completion %', bank: 'Simple quiz average', platform: 'Multi-signal readiness score + confidence level' },
  ];

  return (
    <PublicLayout>
      {/* HERO SECTION */}
      <section className="bg-[#0B1120] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-blue-400">
              AI-Powered Certification Preparation · AWS · HashiCorp · Anthropic
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.08] text-balance">
              Get Certified Faster. Study Smarter.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Discover exactly what you need to learn, follow an AI-powered personalized study plan,
              and know when you&apos;re ready to pass your certification exam.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/sign-up"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold whitespace-nowrap transition-colors"
              >
                Start Diagnostic Assessment
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#certifications-catalogue"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 hover:text-white text-sm font-semibold whitespace-nowrap transition-colors"
              >
                Explore Certifications
              </a>
            </div>
            <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span>12 Technical Certifications</span>
              <span aria-hidden="true">·</span>
              <span>Blueprint-Weighted Diagnostics</span>
              <span aria-hidden="true">·</span>
              <span>No Credit Card Required</span>
            </div>
          </div>

          {/* Realistic Product Dashboard Preview */}
          <div className="lg:col-span-6">
            <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <p className="text-xs text-slate-400">
                    Sample Learner Preview · {DEMO_DASHBOARD_DATA.examCode}
                  </p>
                  <h2 className="text-base font-semibold text-white mt-0.5">
                    {DEMO_DASHBOARD_DATA.certificationName}
                  </h2>
                </div>
                <span className="font-mono text-xs text-blue-400 tabular-nums whitespace-nowrap">
                  {DEMO_DASHBOARD_DATA.daysUntilExam} days to exam
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                {/* Circular Readiness Indicator */}
                <div className="sm:col-span-5 flex items-center gap-4">
                  <div className="relative w-24 h-24 shrink-0">
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        stroke="#1E293B"
                        strokeWidth="9"
                        fill="none"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        stroke="#3B82F6"
                        strokeWidth="9"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={`${2 * Math.PI * 42}`}
                        strokeDashoffset={`${2 * Math.PI * 42 * (1 - DEMO_DASHBOARD_DATA.readinessScore / 100)}`}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-2xl font-bold text-white tabular-nums">
                        {DEMO_DASHBOARD_DATA.readinessScore}%
                      </span>
                      <span className="text-[10px] text-slate-400">Readiness</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {DEMO_DASHBOARD_DATA.readinessStatus}
                    </p>
                    <p className="text-xs text-emerald-400 font-mono tabular-nums">
                      +{DEMO_DASHBOARD_DATA.weeklyImprovement}% this week
                    </p>
                    <p className="text-xs text-slate-400">
                      Confidence: {DEMO_DASHBOARD_DATA.readinessConfidence}
                    </p>
                  </div>
                </div>

                {/* Biggest Knowledge Gap & Recommended Action */}
                <div className="sm:col-span-7 bg-[#0B1120] border border-slate-800 rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-rose-400 font-medium">Biggest Knowledge Gap</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {DEMO_DASHBOARD_DATA.weakestDomain.weight}% exam weight
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {DEMO_DASHBOARD_DATA.weakestDomain.domainName}
                  </p>
                  <p className="text-xs text-slate-400">
                    Current accuracy{' '}
                    <span className="font-mono text-rose-400 tabular-nums">
                      {DEMO_DASHBOARD_DATA.weakestDomain.accuracy}%
                    </span>{' '}
                    — Next: 5-min Bedrock RAG Lesson + 10 targeted drills.
                  </p>
                </div>
              </div>

              {/* Domain-Level Performance */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Domain-Level Performance</span>
                  <span className="font-mono tabular-nums">
                    Weighted: {DEMO_DASHBOARD_DATA.weightedDomainPerformance}%
                  </span>
                </div>
                {DEMO_DASHBOARD_DATA.domainMap.map((d) => (
                  <div key={d.domainId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200 truncate pr-3">{d.domainName}</span>
                      <span className="font-mono tabular-nums text-slate-300 shrink-0">
                        {d.accuracy}% · {d.weight}% wt
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          d.accuracy >= 75
                            ? 'bg-emerald-500'
                            : d.accuracy >= 65
                              ? 'bg-blue-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${d.accuracy}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Daily Progress Strip */}
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Today&apos;s Session: 1 of 3 tasks complete (20 min)
                </span>
                <a
                  href="#interactive-demo"
                  className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Try Live Demo
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PROBLEM & SOLUTION (BEFORE / AFTER) */}
      <section className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-blue-600 mb-2">Why Traditional Prep Stalls</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Stop studying blindly. Close your exact exam gaps.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 space-y-5">
              <div>
                <p className="text-xs font-mono font-semibold text-slate-500">BEFORE CERTIFYAI</p>
                <h3 className="text-xl font-bold text-slate-900 mt-1">
                  Passive, unfocused preparation
                </h3>
              </div>
              <ul className="space-y-3.5 text-sm text-slate-700">
                {[
                  'Watching lengthy courses without knowing what matters.',
                  'Practicing random questions disconnected from exam weights.',
                  'Repeating topics you already understand on the job.',
                  'Forgetting incorrectly answered questions within days.',
                  'Guessing when to schedule an expensive exam sitting.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <X className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-8 space-y-5">
              <div>
                <p className="text-xs font-mono font-semibold text-blue-700">AFTER CERTIFYAI</p>
                <h3 className="text-xl font-bold text-slate-900 mt-1">
                  Diagnostic, adaptive mastery
                </h3>
              </div>
              <ul className="space-y-3.5 text-sm text-slate-800">
                {[
                  'Personalized knowledge-gap analysis across every exam domain.',
                  'Targeted 20-minute daily study sessions prioritized by impact.',
                  'Automatic spaced repetition turning every mistake into retention.',
                  'Full-length timed mock examinations enforcing real stamina.',
                  'Data-driven readiness recommendations backed by evidence confidence.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS (4 CONNECTED STEPS) */}
      <section className="py-20 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-blue-600 mb-2">How It Works</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Four connected stages from baseline to Exam Ready
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {steps.map((s, idx) => (
              <button
                key={s.tag}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`text-left rounded-xl p-6 border transition-colors flex flex-col justify-between ${
                  activeStep === idx
                    ? 'bg-[#0B1120] text-white border-blue-500'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className={activeStep === idx ? 'text-blue-400' : 'text-blue-600'}>
                      {s.num}. {s.tag}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold leading-snug">{s.title}</h3>
                  <p
                    className={`text-sm leading-relaxed ${
                      activeStep === idx ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {s.desc}
                  </p>
                </div>
                <p
                  className={`mt-5 pt-4 border-t text-xs font-medium ${
                    activeStep === idx
                      ? 'border-slate-800 text-blue-300'
                      : 'border-slate-100 text-slate-500'
                  }`}
                >
                  {s.metric}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES SECTION (6 CARDS) */}
      <section className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-blue-600 mb-2">Learning Architecture</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Every study engine working in one continuous feedback loop
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 hover:border-slate-300 transition-colors"
                >
                  <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">{f.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* INTERACTIVE PRODUCT DEMONSTRATION (NO ACCOUNT REQUIRED) */}
      <section id="interactive-demo" className="py-20 bg-[#0B1120] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-400 mb-2">
                Interactive Product Demo · No Account Required
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
                Experience the learning engine right now
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5 bg-[#111827] p-1 rounded-lg border border-slate-800">
              {[
                { id: 'assessment', label: 'Assessment Question' },
                { id: 'domains', label: 'Domain Scores' },
                { id: 'plan', label: 'Study Plan' },
                { id: 'flashcard', label: 'Flashcard Review' },
                { id: 'exam', label: 'Mock Exam UI' },
                { id: 'readiness', label: 'Readiness Score' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDemoTab(t.id as typeof demoTab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    demoTab === t.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 sm:p-8">
            {demoTab === 'assessment' && DEMO_SAMPLE_Q && (
              <div className="max-w-3xl space-y-6">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>AWS AIF-C01 · Applications of Foundation Models · Medium</span>
                  <span className="font-mono">Sample Diagnostic Item</span>
                </div>
                <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                  {DEMO_SAMPLE_Q.questionText}
                </p>
                <div className="space-y-2.5">
                  {DEMO_SAMPLE_Q.options.map((opt) => {
                    const isSelected = demoSelectedOpt === opt.id;
                    const isCorrect = DEMO_SAMPLE_Q.correctAnswer.includes(opt.id);
                    let borderCls = 'border-slate-700 hover:border-slate-500 bg-[#0B1120]';
                    if (demoSubmitted) {
                      if (isCorrect) borderCls = 'border-emerald-500 bg-emerald-950/30';
                      else if (isSelected) borderCls = 'border-rose-500 bg-rose-950/30';
                    } else if (isSelected) {
                      borderCls = 'border-blue-500 bg-blue-950/30';
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={demoSubmitted}
                        onClick={() => setDemoSelectedOpt(opt.id)}
                        className={`w-full text-left p-4 rounded-lg border transition-colors flex items-start gap-3 ${borderCls}`}
                      >
                        <span className="font-mono text-xs font-semibold text-blue-400 mt-0.5">
                          {opt.id}.
                        </span>
                        <div className="space-y-1">
                          <span className="text-sm text-slate-100">{opt.text}</span>
                          {demoSubmitted && (
                            <p className="text-xs text-slate-400">
                              {DEMO_SAMPLE_Q.explanations.options[opt.id]}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {!demoSubmitted ? (
                    <button
                      type="button"
                      disabled={!demoSelectedOpt}
                      onClick={() => setDemoSubmitted(true)}
                      className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold transition-colors"
                    >
                      Submit Answer
                    </button>
                  ) : (
                    <>
                      <span
                        className={`text-sm font-semibold ${
                          demoSelectedOpt && DEMO_SAMPLE_Q.correctAnswer.includes(demoSelectedOpt)
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {demoSelectedOpt && DEMO_SAMPLE_Q.correctAnswer.includes(demoSelectedOpt)
                          ? 'Correct — Domain mastery updated.'
                          : 'Incorrect — Automatically queued as a spaced-repetition flashcard.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDemoSubmitted(false);
                          setDemoSelectedOpt(null);
                        }}
                        className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white"
                      >
                        Try Again
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {demoTab === 'domains' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={DEMO_DASHBOARD_DATA.domainMap}
                      layout="vertical"
                      margin={{ left: 10, right: 20 }}
                    >
                      <XAxis type="number" domain={[0, 100]} stroke="#64748B" fontSize={12} />
                      <YAxis
                        type="category"
                        dataKey="domainName"
                        width={185}
                        stroke="#CBD5E1"
                        fontSize={12}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B1120',
                          borderColor: '#334155',
                          color: '#F8FAFC',
                        }}
                      />
                      <Bar dataKey="accuracy" fill="#3B82F6" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="lg:col-span-5 space-y-4">
                  <h3 className="text-lg font-bold text-white">Blueprint-Weighted Diagnostics</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Notice that <strong className="text-white">Applications of Foundation Models</strong> carries{' '}
                    <span className="font-mono text-amber-400">28%</span> exam weight at{' '}
                    <span className="font-mono text-rose-400">58%</span> accuracy — making it the #1 priority in tomorrow&apos;s daily session.
                  </p>
                  <p className="text-xs text-slate-400">
                    Demonstration dataset · Real accounts compute live domain accuracy from your saved Firestore attempts.
                  </p>
                </div>
              </div>
            )}

            {demoTab === 'plan' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {DEMO_DASHBOARD_DATA.todayPlan.map((step, i) => (
                  <div
                    key={step.id}
                    className="bg-[#0B1120] border border-slate-800 rounded-lg p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-blue-400">Step 0{i + 1} · {step.type}</span>
                      <span className="font-mono text-slate-400">{step.durationMinutes} min</span>
                    </div>
                    <h3 className="text-base font-semibold text-white">{step.title}</h3>
                    <p className="text-xs text-slate-400">
                      {step.completed ? 'Completed in sample session' : 'Ready to launch in learner workspace'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {demoTab === 'flashcard' && (
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="bg-[#0B1120] border border-slate-700 rounded-xl p-8 min-h-[200px] flex flex-col justify-between space-y-6">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>AWS AIF-C01 · RAG & Bedrock Knowledge Bases</span>
                    <span className="font-mono">{demoCardFlipped ? 'Answer' : 'Question'}</span>
                  </div>
                  {!demoCardFlipped ? (
                    <p className="text-lg font-semibold text-white">
                      When should you choose Retrieval-Augmented Generation (RAG) instead of fine-tuning a foundation model?
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-emerald-400">
                        Choose RAG for fresh, private factual grounding with citations.
                      </p>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        RAG retrieves current passages from your vector database at inference time without expensive weight updates. Reserve fine-tuning for teaching specialized tone, format, or domain vocabulary.
                      </p>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setDemoCardFlipped((v) => !v)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      {demoCardFlipped ? 'Show Question' : 'Reveal Answer'}
                    </button>
                    {demoCardFlipped && (
                      <div className="flex items-center gap-2">
                        {[
                          { k: 'Again', sub: '10m' },
                          { k: 'Hard', sub: '1d' },
                          { k: 'Good', sub: '3d' },
                          { k: 'Easy', sub: '7d' },
                        ].map((btn) => (
                          <button
                            key={btn.k}
                            type="button"
                            onClick={() => setDemoCardRating(`${btn.k} — scheduled for ${btn.sub}`)}
                            className="px-3 py-1.5 rounded-md border border-slate-700 hover:border-blue-500 text-xs text-slate-200"
                          >
                            {btn.k} ({btn.sub})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {demoCardRating && (
                  <p className="text-center text-xs text-emerald-400 font-mono">{demoCardRating}</p>
                )}
              </div>
            )}

            {demoTab === 'exam' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 bg-[#0B1120] border border-slate-800 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="text-sm font-semibold text-white">
                      AWS SAA-C03 · Full-Length Timed Exam Simulation
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-sm text-amber-400 tabular-nums">
                      <Clock className="w-4 h-4" />
                      01:42:18
                    </span>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Distraction-free exam mode hides explanations until submission, enforces server-verified session expiration, warns you about unanswered items, and converts missed exam questions into flashcards automatically.
                  </p>
                  <Link
                    to="/sign-up"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    Launch Full Mock Exam
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
                <div className="lg:col-span-4 bg-[#0B1120] border border-slate-800 rounded-lg p-5 space-y-3">
                  <p className="text-xs font-semibold text-slate-300">Question Navigation Grid</p>
                  <div className="grid grid-cols-5 gap-2 font-mono text-xs tabular-nums">
                    {Array.from({ length: 15 }, (_, i) => (
                      <div
                        key={i}
                        className={`h-8 rounded flex items-center justify-center border ${
                          i < 8
                            ? 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                            : i === 8
                              ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                              : 'bg-slate-900 border-slate-800 text-slate-500'
                        }`}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    8 Answered · 1 Flagged · 6 Remaining
                  </p>
                </div>
              </div>
            )}

            {demoTab === 'readiness' && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                {[
                  { label: 'Weighted Domains (40%)', val: '68%' },
                  { label: 'Recent Mock Exams (40%)', val: '76%' },
                  { label: 'Consistency (10%)', val: '82%' },
                  { label: 'Flashcard Mastery (10%)', val: '71%' },
                ].map((m) => (
                  <div key={m.label} className="bg-[#0B1120] border border-slate-800 rounded-lg p-5">
                    <p className="text-xs text-slate-400">{m.label}</p>
                    <p className="font-mono text-3xl font-bold text-white mt-2 tabular-nums">
                      {m.val}
                    </p>
                  </div>
                ))}
                <div className="md:col-span-4 text-xs text-slate-400 pt-2">
                  Composite score is adjusted for sample-size confidence. Readiness estimates are directional study benchmarks, not guaranteed pass probabilities.
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CERTIFICATION CATALOGUE (LIVE FROM FIRESTORE) */}
      <section id="certifications-catalogue" className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-600 mb-2">Certification Catalogue</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
                Supported Technical Certification Paths
              </h2>
            </div>
            <Link
              to="/certifications"
              className="text-sm font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 whitespace-nowrap"
            >
              View Full Catalogue
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title or exam code..."
                className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <select
              aria-label="Filter by provider"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {providers.map((p) => (
                <option key={p} value={p}>
                  Provider: {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {['All', 'Foundational', 'Associate', 'Professional', 'Specialty'].map((l) => (
                <option key={l} value={l}>
                  Level: {l}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by difficulty"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {['All', 'Beginner', 'Intermediate', 'Advanced'].map((d) => (
                <option key={d} value={d}>
                  Difficulty: {d}
                </option>
              ))}
            </select>
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCerts.map((cert) => (
              <div
                key={cert.certificationId}
                className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between hover:border-blue-300 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-blue-700">{cert.provider}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-700">{cert.examCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{cert.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{cert.difficulty}</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 leading-snug">{cert.name}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                    {cert.description}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 tabular-nums">
                    {cert.domains.length} exam domains · {cert.examDuration} min
                  </span>
                  <Link
                    to={`/certifications/${cert.certificationId}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    Start Preparation
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {filteredCerts.length === 0 && (
            <div className="text-center py-12 border border-dashed border-slate-300 rounded-xl">
              <p className="text-sm text-slate-600">No certifications match your current filters.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setProviderFilter('All');
                  setLevelFilter('All');
                  setDifficultyFilter('All');
                }}
                className="mt-3 text-sm font-semibold text-blue-600 hover:underline"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* COMPARISON SECTION */}
      <section className="py-20 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-sm font-semibold text-blue-600 mb-2">Approach Comparison</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              How CERTIFYAI compares to legacy study methods
            </h2>
          </div>
          <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="py-4 px-5 font-semibold text-slate-700">Capability</th>
                  <th className="py-4 px-5 font-semibold text-slate-600">Traditional Video Courses</th>
                  <th className="py-4 px-5 font-semibold text-slate-600">Generic Question Banks</th>
                  <th className="py-4 px-5 font-semibold text-blue-700 bg-blue-50/50">CERTIFYAI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {comparisonRows.map((row) => (
                  <tr key={row.feature}>
                    <td className="py-4 px-5 font-medium text-slate-900">{row.feature}</td>
                    <td className="py-4 px-5 text-slate-600">{row.video}</td>
                    <td className="py-4 px-5 text-slate-600">{row.bank}</td>
                    <td className="py-4 px-5 font-medium text-slate-900 bg-blue-50/30">
                      <span className="inline-flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                        <span>{row.platform}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* DEMONSTRATION TESTIMONIALS (EXPLICITLY LABELED) */}
      <section className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-sm font-semibold text-blue-600 mb-2">
                Illustrative Learner Stories · Demonstration Content
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Built for engineers preparing on real work schedules
              </h2>
            </div>
            <p className="text-xs text-slate-500 max-w-xs">
              Note: Profiles below are original fictional demonstration examples illustrating platform workflows, not verified customer reviews.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {DEMO_TESTIMONIALS.map((t) => (
              <div
                key={t.name}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-6 flex flex-col justify-between space-y-5"
              >
                <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                <div className="pt-4 border-t border-slate-200 space-y-1">
                  <p className="text-sm font-bold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-600">
                    {t.role} · {t.organization}
                  </p>
                  <p className="text-xs font-mono text-blue-700 pt-1">
                    {t.certification} · {t.outcome}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FULL-ACCESS PLATFORM CTA */}
      <section className="py-20 bg-[#0B1120] text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <p className="text-sm font-semibold text-blue-400">Complete Preparation Suite</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
            Everything you need to prepare with clarity and confidence
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Sign in to unlock adaptive diagnostics, AI-generated lessons and tutoring, unlimited practice sets, spaced-repetition flashcards, timed mock examinations, readiness analytics, and multi-certification tracking.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 text-left text-xs text-slate-300">
            {[
              'Adaptive diagnostics & blueprint gap maps across every domain',
              'AI concept lessons, follow-up tutor chat, and unlimited practice drills',
              'Full-length timed mock exams, SM-2 flashcards, and readiness tracking',
            ].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex items-start gap-2.5"
              >
                <Target className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
          <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/sign-up"
              className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              Start Your Adaptive Assessment
            </Link>
            <Link
              to="/certifications"
              className="px-6 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-semibold transition-colors"
            >
              Explore Certification Catalogue
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
