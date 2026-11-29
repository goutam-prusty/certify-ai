import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Clock, FileCheck2, Search, Target } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { useAuth } from '../contexts/AuthContext';
import { fetchCertificationById, upsertEnrollment, updateUserProfile } from '../services/firestoreService';
import type { Certification } from '../types/models';

export function CertificationsPage() {
  const { certifications } = useAuth();
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('All');
  const [level, setLevel] = useState('All');
  const [difficulty, setDifficulty] = useState('All');

  const providers = useMemo(
    () => ['All', ...Array.from(new Set(certifications.map((c) => c.provider)))],
    [certifications],
  );

  const filtered = useMemo(() => {
    return certifications.filter((c) => {
      if (provider !== 'All' && c.provider !== provider) return false;
      if (level !== 'All' && c.level !== level) return false;
      if (difficulty !== 'All' && c.difficulty !== difficulty) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        return (
          c.name.toLowerCase().includes(s) ||
          c.examCode.toLowerCase().includes(s) ||
          c.provider.toLowerCase().includes(s) ||
          c.description.toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [certifications, difficulty, level, provider, search]);

  return (
    <PublicLayout>
      <section className="bg-[#0B1120] text-white py-16 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-sm font-semibold text-blue-400">Live Certification Directory</p>
          <h1 className="font-display text-4xl font-bold tracking-tight">
            Explore Supported Certifications
          </h1>
          <p className="text-slate-300 max-w-2xl text-base">
            Every certification path includes official-style domain weights, adaptive baseline
            assessments, AI-generated lessons, spaced-repetition flashcards, and timed mock exams.
          </p>
        </div>
      </section>

      <section className="py-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search exam name or code..."
              className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {providers.map((p) => (
              <option key={p} value={p}>
                Provider: {p}
              </option>
            ))}
          </select>
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {['All', 'Foundational', 'Associate', 'Professional', 'Specialty'].map((l) => (
              <option key={l} value={l}>
                Level: {l}
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {['All', 'Beginner', 'Intermediate', 'Advanced'].map((d) => (
              <option key={d} value={d}>
                Difficulty: {d}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((cert) => (
            <div
              key={cert.certificationId}
              className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between hover:border-blue-400 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-blue-700">{cert.provider}</span>
                  <span>·</span>
                  <span className="font-mono text-slate-800">{cert.examCode}</span>
                  <span>·</span>
                  <span>{cert.level}</span>
                  <span>·</span>
                  <span>{cert.difficulty}</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900">{cert.name}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{cert.description}</p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500 tabular-nums">
                  {cert.domains.length} domains · {cert.questionCount} questions
                </span>
                <Link
                  to={`/certifications/${cert.certificationId}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
                >
                  Start Preparation
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}

export function CertificationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { firebaseUser, isEmailVerified, refreshUserData } = useAuth();
  const [cert, setCert] = useState<Certification | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchCertificationById(id)
      .then(setCert)
      .finally(() => setLoading(false));
  }, [id]);

  const handleStartPrep = async () => {
    if (!cert) return;
    if (!firebaseUser) {
      navigate(`/sign-up?cert=${cert.certificationId}`);
      return;
    }
    if (!isEmailVerified) {
      navigate('/app/dashboard');
      return;
    }
    setStarting(true);
    try {
      await upsertEnrollment({
        userId: firebaseUser.uid,
        certificationId: cert.certificationId,
        onboardingCompleted: true,
      });
      await updateUserProfile(firebaseUser.uid, { activeCertificationId: cert.certificationId });
      await refreshUserData();
      navigate('/app/assessment');
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <PublicLayout>
        <div className="max-w-5xl mx-auto px-6 py-20 text-center text-slate-500">
          Loading certification blueprint...
        </div>
      </PublicLayout>
    );
  }

  if (!cert) {
    return (
      <PublicLayout>
        <div className="max-w-5xl mx-auto px-6 py-20 text-center space-y-4">
          <h1 className="text-2xl font-bold text-slate-900">Certification not found</h1>
          <Link to="/certifications" className="text-blue-600 font-semibold hover:underline">
            Return to Certification Catalogue
          </Link>
        </div>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <section className="bg-[#0B1120] text-white py-14 border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <Link
            to="/certifications"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Certifications
          </Link>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-blue-400 font-mono">
                <span>{cert.provider}</span>
                <span>·</span>
                <span>{cert.examCode}</span>
                <span>·</span>
                <span>{cert.level}</span>
                <span>·</span>
                <span>{cert.difficulty}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                {cert.name}
              </h1>
              <p className="text-slate-300 max-w-2xl text-sm sm:text-base leading-relaxed">
                {cert.description}
              </p>
            </div>
            <button
              type="button"
              disabled={starting}
              onClick={handleStartPrep}
              className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {starting ? 'Initializing Path...' : 'Start Diagnostic Assessment'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-800">
            <div className="space-y-1">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Exam Duration
              </span>
              <p className="font-mono text-lg font-semibold tabular-nums">{cert.examDuration} min</p>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5" /> Exam Length
              </span>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {cert.questionCount} questions
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" /> Passing Target
              </span>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {cert.passingThreshold}%
              </p>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" /> Blueprint Domains
              </span>
              <p className="font-mono text-lg font-semibold tabular-nums">{cert.domains.length}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-14 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">
            Examination Blueprint & Domain Weights
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Your adaptive assessment, daily study priorities, and readiness model are calibrated
            directly to these weighted examination domains.
          </p>
        </div>

        <div className="space-y-4">
          {cert.domains.map((d, idx) => (
            <div
              key={d.domainId}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Domain 0{idx + 1}. {d.name}
                </h3>
                <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums">
                  {d.weight}% exam weight
                </span>
              </div>
              <p className="text-sm text-slate-600">{d.description}</p>
              <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                {d.topics.map((t, i) => (
                  <span key={t}>
                    {i > 0 && <span className="mr-4 text-slate-300">·</span>}
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
