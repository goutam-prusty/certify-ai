import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cpu,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiService } from '../../services/api';
import type { ExecutionMapEntry } from '../../types/models';

export default function AiArchitectureTab() {
  const [entries, setEntries] = useState<ExecutionMapEntry[]>([]);
  const [liveCounts, setLiveCounts] = useState<Record<string, { count: number; failed: number }>>({});
  const [totalLoggedCalls, setTotalLoggedCalls] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  async function load() {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiService.fetchAiArchitecture();
      setEntries(res.entries || []);
      setLiveCounts(res.liveOperationCounts || {});
      setTotalLoggedCalls(res.totalLoggedCalls || 0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load AI execution map.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const llmEntries = entries.filter((e) => e.category === 'llm');
  const deterministicEntries = entries.filter((e) => e.category === 'deterministic');

  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111827] p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            AI Architecture & Deterministic Execution Map
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Authoritative system inventory distinguishing every server-side Gemini LLM operation from deterministic application engines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg border border-purple-500/30 bg-purple-950/20 px-3.5 py-2 text-xs">
            <span className="text-slate-400">Gemini LLM Features:</span>{' '}
            <strong className="font-mono text-purple-300">{llmEntries.length}</strong>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2 text-xs">
            <span className="text-slate-400">Deterministic Engines:</span>{' '}
            <strong className="font-mono text-emerald-300">{deterministicEntries.length}</strong>
          </div>
          <div className="rounded-lg border border-blue-500/30 bg-blue-950/20 px-3.5 py-2 text-xs">
            <span className="text-slate-400">Logged Gemini Calls:</span>{' '}
            <strong className="font-mono text-blue-300">{totalLoggedCalls}</strong>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Section 1: Gemini LLM-Powered Features */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-purple-400" />
          <h3 className="font-display text-base font-semibold text-white">
            Gemini LLM-Powered Features (Centralized via server/aiService.ts)
          </h3>
        </div>
        <div className="space-y-3">
          {llmEntries.map((entry) => {
            const stats = entry.operation ? liveCounts[entry.operation] : undefined;
            return (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-semibold text-white">
                      {entry.name}
                    </span>
                    <span className="rounded border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 font-mono text-[11px] text-purple-300">
                      {entry.operation}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-blue-300">
                      {entry.model}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400">
                    Live calls:{' '}
                    <strong className="text-white">{stats?.count ?? 0}</strong>
                    {stats?.failed ? (
                      <span className="text-rose-400"> ({stats.failed} failed)</span>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 text-[11px]">
                  <div>
                    <p className="font-semibold text-slate-400">Endpoint & Prompt Template</p>
                    <p className="mt-0.5 font-mono text-slate-200">{entry.endpointOrModule}</p>
                    <p className="font-mono text-slate-400">{entry.promptTemplateId}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-400">Data Sent to Gemini</p>
                    <p className="mt-0.5 text-slate-300">{entry.dataSentToLlm}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-400">Data Returned & Storage</p>
                    <p className="mt-0.5 text-slate-300">{entry.dataReturned}</p>
                    <p className="mt-0.5 text-slate-400">Storage: {entry.storageLocation}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-400">Deterministic Guardrails</p>
                    <p className="mt-0.5 text-emerald-300/90">{entry.deterministicLogic}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Deterministic Non-LLM Application Logic */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h3 className="font-display text-base font-semibold text-white">
            Deterministic Application Logic (Zero LLM Involvement)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4">Engine / Feature</th>
                <th className="py-2.5 pr-4">Module / Endpoint</th>
                <th className="py-2.5 pr-4">Storage</th>
                <th className="py-2.5">Deterministic Guarantee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {deterministicEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <Cpu className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      {entry.name}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{entry.featureArea}</p>
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px] text-blue-300">
                    {entry.endpointOrModule}
                  </td>
                  <td className="py-3 pr-4 text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <Database className="h-3 w-3 text-slate-500 shrink-0" />
                      {entry.storageLocation}
                    </span>
                  </td>
                  <td className="py-3 text-[11px] leading-relaxed text-slate-300">
                    {entry.deterministicLogic}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
