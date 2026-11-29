import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  FileCheck2,
  Layers,
  Sparkles,
  Target,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { SEED_BLOG_POSTS, SEED_FAQ_ITEMS } from '../data/seedCatalog';
import { apiService } from '../services/api';

export function FeaturesPage() {
  const pillars = [
    {
      icon: Compass,
      title: 'Adaptive Knowledge Assessment',
      summary: 'Stop guessing where to start.',
      details:
        'Our diagnostic algorithm samples across every official examination domain, dynamically increasing difficulty after correct answers and probing deeper into weak objectives to produce a reliable baseline gap map.',
    },
    {
      icon: BookOpen,
      title: 'Personalized AI Concept Lessons',
      summary: 'Explanations calibrated to your exact experience level.',
      details:
        'Generate structured lessons backed by official exam blueprints featuring beginner, intermediate, and advanced technical explanations, real-world scenarios, common exam traps, 5 review questions, and interactive follow-up Q&A.',
    },
    {
      icon: Sparkles,
      title: 'Targeted Practice Question Bank',
      summary: 'Every option explained — right and wrong.',
      details:
        'Filter by domain, weakest topics, previously missed questions, difficulty, and format (single choice, multi-select, scenario, troubleshooting, case study). Bookmark items and request deeper AI breakdowns anytime.',
    },
    {
      icon: Layers,
      title: 'Smart Spaced-Repetition Flashcards',
      summary: 'Mistakes never slip through the cracks.',
      details:
        'Incorrect answers in assessments, practice quizzes, and mock exams automatically generate spaced-repetition cards scheduled across Again, Hard, Good, and Easy recall intervals until mastered.',
    },
    {
      icon: FileCheck2,
      title: 'Server-Timed Mock Examinations',
      summary: 'Build real exam-day pacing and stamina.',
      details:
        'Distraction-free full-length simulations hide explanations until submission, enforce server-verified session timers, provide question navigation grids and review flagging, and output domain-level pass/fail analytics.',
    },
    {
      icon: BarChart3,
      title: 'Evidence-Adjusted Readiness Score',
      summary: 'Know when you have enough evidence to sit the exam.',
      details:
        'Readiness blends 40% blueprint-weighted domain accuracy, 40% recent mock exam performance, 10% consistency, and 10% spaced-repetition mastery — paired with a transparent confidence level.',
    },
  ];

  return (
    <PublicLayout>
      <section className="bg-[#0B1120] text-white py-16 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-semibold text-blue-400">Platform Capabilities</p>
          <h1 className="font-display text-4xl font-bold tracking-tight max-w-2xl text-balance">
            An integrated certification engine built around measurable mastery
          </h1>
          <p className="text-slate-300 max-w-2xl">
            Every study tool shares one unified learner profile so your assessment results, practice
            mistakes, flashcard retention, and mock scores continuously recalibrate your study plan.
          </p>
        </div>
      </section>

      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {pillars.map((p, idx) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="rounded-xl border border-slate-200 bg-white p-8 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs text-slate-400">0{idx + 1}</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900">{p.title}</h2>
                <p className="text-sm font-medium text-blue-700">{p.summary}</p>
                <p className="text-sm text-slate-600 leading-relaxed">{p.details}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-14 text-center">
          <Link
            to="/sign-up"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Start Your Free Diagnostic Assessment
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}

export function HowItWorksPage() {
  const stages = [
    {
      num: '01',
      label: 'ASSESS',
      title: 'Baseline your exact domain knowledge',
      body: 'Start by selecting your target certification, exam date, and daily time budget. Our adaptive assessment probes every exam domain so you never waste weeks studying topics you already know.',
      outcome: 'Output: Weighted domain accuracy profile + biggest knowledge gap.',
    },
    {
      num: '02',
      label: 'LEARN',
      title: 'Execute a focused 20-minute daily session',
      body: 'Each day CERTIFYAI generates a tailored session prioritizing low-accuracy, high-weight domains: a crisp AI or curated concept lesson followed by targeted scenario practice.',
      outcome: 'Output: Rapid concept clarity without 40-hour video fatigue.',
    },
    {
      num: '03',
      label: 'REPAIR',
      title: 'Lock in missed concepts with spaced repetition',
      body: 'Every question you miss is automatically converted into a flashcard in your review queue. Rate recall as Again, Hard, Good, or Easy so difficult edge cases resurface before you forget them.',
      outcome: 'Output: Durable long-term exam recall across every domain.',
    },
    {
      num: '04',
      label: 'PROVE',
      title: 'Validate readiness with timed mock exams',
      body: 'Take server-timed mock exams under real constraints. Once your composite Readiness Score, domain coverage, and mock consistency cross threshold, you have objective evidence to book your sitting.',
      outcome: 'Output: Evidence-backed Readiness Score + Confidence Level.',
    },
  ];

  return (
    <PublicLayout>
      <section className="bg-[#0B1120] text-white py-16 border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-semibold text-blue-400">Learning Methodology</p>
          <h1 className="font-display text-4xl font-bold tracking-tight">
            How CERTIFYAI accelerates technical certification prep
          </h1>
          <p className="text-slate-300 max-w-2xl">
            Every learner should know exactly what to study today, why they need to study it, what
            they have improved, and whether they have enough evidence to sit their exam.
          </p>
        </div>
      </section>

      <section className="py-16 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {stages.map((s) => (
          <div
            key={s.label}
            className="rounded-xl border border-slate-200 bg-white p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-start"
          >
            <div className="md:col-span-3">
              <p className="font-mono text-sm font-bold text-blue-600">
                {s.num}. {s.label}
              </p>
            </div>
            <div className="md:col-span-9 space-y-3">
              <h2 className="text-xl font-bold text-slate-900">{s.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{s.body}</p>
              <p className="text-xs font-mono text-slate-800 pt-2">{s.outcome}</p>
            </div>
          </div>
        ))}
        <div className="pt-6">
          <Link
            to="/sign-up"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Begin Step 1 — Free Assessment
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}

export function AboutPage() {
  return (
    <PublicLayout>
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-blue-600">About CERTIFYAI</p>
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">
            Engineered to respect technical professionals&apos; time
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Software engineers, cloud architects, and AI practitioners rarely have 80 spare hours to
            sit through passive lecture videos. CERTIFYAI combines diagnostic assessment science,
            blueprint-weighted prioritization, Gemini-powered concept explanations, and spaced
            repetition into a focused daily engineering workflow.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4">
          {[
            {
              title: 'Original Exam-Style Content',
              desc: 'We author and generate original technical scenarios mapped strictly to published exam blueprints — never copied exam dumps.',
            },
            {
              title: 'Honest Readiness Modeling',
              desc: 'Readiness combines domain weights, mock exam scores, consistency, and retention, clearly displaying confidence and never overpromising pass guarantees.',
            },
            {
              title: 'Privacy & Isolation',
              desc: 'Each learner’s study progress is isolated per account and per certification path with opt-in leaderboard privacy.',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-slate-200 p-6 space-y-2">
              <Target className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">{item.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}

export function BlogPage() {
  return (
    <PublicLayout>
      <section className="bg-[#0B1120] text-white py-14 border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3">
          <p className="text-sm font-semibold text-blue-400">Resources & Engineering Notes</p>
          <h1 className="font-display text-4xl font-bold tracking-tight">Study Engineering Blog</h1>
          <p className="text-slate-300 max-w-xl text-sm sm:text-base">
            Evidence-based learning strategies, certification study blueprints, and exam readiness
            methodology.
          </p>
        </div>
      </section>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        {SEED_BLOG_POSTS.map((post) => (
          <article
            key={post.slug}
            className="rounded-xl border border-slate-200 bg-white p-7 space-y-3 hover:border-blue-300 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-blue-700">{post.category}</span>
              <span>·</span>
              <span>{post.publishedAt}</span>
              <span>·</span>
              <span>{post.readTime}</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              <Link to={`/blog/${post.slug}`} className="hover:text-blue-600 transition-colors">
                {post.title}
              </Link>
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{post.excerpt}</p>
            <Link
              to={`/blog/${post.slug}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 pt-1"
            >
              Read Article
              <ArrowRight className="w-4 h-4" />
            </Link>
          </article>
        ))}
      </section>
    </PublicLayout>
  );
}

export function BlogArticlePage() {
  const { slug } = useParams();
  const post = SEED_BLOG_POSTS.find((p) => p.slug === slug) || SEED_BLOG_POSTS[0];

  return (
    <PublicLayout>
      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <Link
          to="/blog"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Blog
        </Link>
        <header className="space-y-3 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-blue-700">{post.category}</span>
            <span>·</span>
            <span>{post.publishedAt}</span>
            <span>·</span>
            <span>{post.readTime}</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            {post.title}
          </h1>
          <p className="text-sm text-slate-500">By {post.author}</p>
        </header>
        <div className="space-y-8">
          {post.sections.map((s) => (
            <section key={s.heading} className="space-y-2.5">
              <h2 className="text-xl font-bold text-slate-900">{s.heading}</h2>
              <p className="text-base text-slate-700 leading-relaxed">{s.body}</p>
            </section>
          ))}
        </div>
        <div className="rounded-xl bg-[#0B1120] text-white p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold">Put this methodology into practice today</h3>
            <p className="text-sm text-slate-300">
              Take your 12-minute baseline diagnostic and get a weighted study plan.
            </p>
          </div>
          <Link
            to="/sign-up"
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold whitespace-nowrap"
          >
            Start Diagnostic Assessment
          </Link>
        </div>
      </article>
    </PublicLayout>
  );
}

export function FaqPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  return (
    <PublicLayout>
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-blue-600">Support</p>
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">
            Frequently Asked Questions
          </h1>
        </div>
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
          {SEED_FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.question} className="p-5">
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 text-left"
                >
                  <span className="text-base font-semibold text-slate-900">{item.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">{item.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </PublicLayout>
  );
}

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('General Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [refId, setRefId] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiService.submitContactForm({ name, email, topic, message });
      setRefId(res.referenceId);
      setName('');
      setEmail('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-blue-600">Contact</p>
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">
            Get in touch with our team
          </h1>
          <p className="text-sm text-slate-600">
            Questions about study groups, custom certification blueprints, or technical support?
          </p>
        </div>

        {refId ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 space-y-2">
            <div className="flex items-center gap-2 text-emerald-800 font-semibold">
              <CheckCircle2 className="w-5 h-5" />
              Inquiry received
            </div>
            <p className="text-sm text-emerald-700">
              Your message has been logged under reference{' '}
              <span className="font-mono font-semibold">{refId}</span>.
            </p>
            <button
              type="button"
              onClick={() => setRefId('')}
              className="text-xs font-semibold text-emerald-800 underline pt-2"
            >
              Send another inquiry
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-200 bg-white p-7 space-y-5"
          >
            {error && (
              <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Topic</label>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option>General Inquiry</option>
                <option>Study Group / Team Feedback</option>
                <option>Certification Blueprint Request</option>
                <option>Technical Support</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Message</label>
              <textarea
                required
                minLength={10}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        )}
      </section>
    </PublicLayout>
  );
}

export function PrivacyPage() {
  return (
    <PublicLayout>
      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6 text-sm text-slate-700 leading-relaxed">
        <h1 className="font-display text-3xl font-bold text-slate-900">Privacy Policy</h1>
        <p className="text-xs text-slate-500">Effective Date: November 2026</p>
        <p>
          CERTIFYAI collects only the account information and study telemetry necessary to deliver
          personalized certification assessments, spaced-repetition flashcards, analytics, and
          readiness modeling.
        </p>
        <h2 className="text-lg font-bold text-slate-900 pt-2">1. Data Isolation & Access Control</h2>
        <p>
          Your private study history, email address, practice attempts, mock exam results, and
          flashcards are protected by strict owner-scoped Cloud Firestore security rules. No other
          learner can view your email or private study records.
        </p>
        <h2 className="text-lg font-bold text-slate-900 pt-2">2. Leaderboard Privacy</h2>
        <p>
          Public leaderboards display only your chosen display name, XP, and streak — never your
          email address — and you can opt out of public leaderboards at any time inside Settings.
        </p>
      </article>
    </PublicLayout>
  );
}

export function TermsPage() {
  return (
    <PublicLayout>
      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6 text-sm text-slate-700 leading-relaxed">
        <h1 className="font-display text-3xl font-bold text-slate-900">Terms and Conditions</h1>
        <p className="text-xs text-slate-500">Effective Date: November 2026</p>
        <p>
          CERTIFYAI is an independent educational study platform and is not affiliated with or
          endorsed by Amazon Web Services, HashiCorp, or Anthropic.
        </p>
        <h2 className="text-lg font-bold text-slate-900 pt-2">1. Readiness Score Disclaimer</h2>
        <p>
          Exam Readiness Scores are directional estimates calculated from your domain practice
          accuracy, timed mock exams, consistency, and flashcard mastery. They do not guarantee a
          passing result on any official vendor certification examination.
        </p>
        <h2 className="text-lg font-bold text-slate-900 pt-2">2. Acceptable Use</h2>
        <p>
          Accounts are intended for individual learners. Automated scraping, credential sharing, or
          attempting to circumvent server-side rate limits or exam timers is prohibited.
        </p>
      </article>
    </PublicLayout>
  );
}
