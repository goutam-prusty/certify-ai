import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  deleteEnrollment,
  upsertEnrollment,
} from '../../services/firestoreService';

export default function MyCertificationsPage() {
  const {
    firebaseUser,
    certifications,
    enrollments,
    activeCertification,
    switchActiveCertification,
    refreshUserData,
  } = useAuth();

  const [selectedCertToAdd, setSelectedCertToAdd] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const enrolledIds = new Set(enrollments.map((e) => e.certificationId));
  const availableToAdd = certifications.filter((c) => !enrolledIds.has(c.certificationId));

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !selectedCertToAdd) return;
    setBusyId('add');
    setErrorMsg('');
    try {
      await upsertEnrollment({
        userId: firebaseUser.uid,
        certificationId: selectedCertToAdd,
        targetExamDate: targetDate || undefined,
        onboardingCompleted: true,
      });
      await switchActiveCertification(selectedCertToAdd);
      await refreshUserData();
      setSelectedCertToAdd('');
      setTargetDate('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add certification path.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSwitch(certId: string) {
    setBusyId(certId);
    try {
      await switchActiveCertification(certId);
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateDate(certId: string, newDate: string) {
    if (!firebaseUser) return;
    setBusyId(`date_${certId}`);
    try {
      await upsertEnrollment({
        userId: firebaseUser.uid,
        certificationId: certId,
        targetExamDate: newDate,
        onboardingCompleted: true,
      });
      await refreshUserData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(enrollmentId: string) {
    setBusyId(enrollmentId);
    try {
      await deleteEnrollment(enrollmentId);
      await refreshUserData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove certification.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Isolated Multi-Certification Tracks
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            My Certifications
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Each certification maintains completely separate assessments, study plans, flashcard queues, mock exams, and readiness trends.
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs text-slate-300">
          Active Tracks:{' '}
          <span className="font-mono font-bold text-white">{enrollments.length}</span>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Enrolled Paths */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {enrollments.map((enr) => {
          const cert = certifications.find((c) => c.certificationId === enr.certificationId);
          if (!cert) return null;
          const isActive = activeCertification?.certificationId === cert.certificationId;
          return (
            <div
              key={enr.enrollmentId}
              className={`flex flex-col justify-between rounded-xl border p-6 ${
                isActive
                  ? 'border-blue-500/50 bg-blue-950/15'
                  : 'border-slate-800 bg-[#111827]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs text-blue-400">
                      {cert.provider} · {cert.examCode} · {cert.level}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-white">
                      {cert.name}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-2xl font-bold text-white tabular-nums">
                      {enr.currentReadiness || 0}%
                    </p>
                    <p className="text-[11px] text-slate-400">Readiness</p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-3 text-xs text-slate-400">
                  <Calendar className="h-3.5 w-3.5 text-slate-500" />
                  <label className="text-slate-400">Target Exam Date:</label>
                  <input
                    type="date"
                    defaultValue={enr.targetExamDate || ''}
                    onBlur={(e) => {
                      if (e.target.value !== (enr.targetExamDate || '')) {
                        void handleUpdateDate(cert.certificationId, e.target.value);
                      }
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-4">
                {isActive ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Currently Active Workspace
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === cert.certificationId}
                    onClick={() => void handleSwitch(cert.certificationId)}
                    className="rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    Switch to This Track
                  </button>
                )}

                {enrollments.length > 1 && (
                  <button
                    type="button"
                    disabled={busyId === enr.enrollmentId}
                    onClick={() => void handleRemove(enr.enrollmentId)}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Another Certification */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
        <h2 className="font-display text-base font-semibold text-white">
          Add Another Certification Path
        </h2>
        {availableToAdd.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            You are enrolled in every certification track currently available in the catalog.
          </p>
        ) : (
          <form onSubmit={handleEnroll} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="block text-xs text-slate-400">Certification</label>
              <select
                required
                value={selectedCertToAdd}
                onChange={(e) => setSelectedCertToAdd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                <option value="">Select a certification...</option>
                {availableToAdd.map((c) => (
                  <option key={c.certificationId} value={c.certificationId}>
                    {c.provider} — {c.name} ({c.examCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-400">Target Exam Date (Optional)</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={!selectedCertToAdd || busyId === 'add'}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
              >
                {busyId === 'add' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Add Track
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
