import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Shield,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useChartTheme } from '../../contexts/ThemeContext';
import { apiService } from '../../services/api';
import type {
  AiAnalyticsSummary,
  AiObservabilityConfig,
  AiOperationType,
  AiRequestLog,
} from '../../types/models';

const OPERATIONS: { value: 'all' | AiOperationType; label: string }[] = [
  { value: 'all', label: 'All Operations' },
  { value: 'ai_tutor', label: 'AI Tutor Chat' },
  { value: 'lesson_generation', label: 'Lesson Generation' },
  { value: 'question_generation', label: 'Question Generation' },
  { value: 'diagnostic_question_generation', label: 'Diagnostic Question Gen' },
  { value: 'answer_explanation', label: 'Answer Explanation' },
  { value: 'flashcard_generation', label: 'Flashcard Generation' },
  { value: 'study_plan_generation', label: 'Study Plan Coaching' },
  { value: 'readiness_recommendations', label: 'Readiness Summary' },
  { value: 'content_extraction', label: 'Document Content Structuring' },
];

export default function AiOperationsTab() {
  const chartTheme = useChartTheme();

  const [logs, setLogs] = useState<AiRequestLog[]>([]);
  const [summary, setSummary] = useState<AiAnalyticsSummary | null>(null);
  const [config, setConfig] = useState<AiObservabilityConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Filters
  const [operation, setOperation] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  // Config form
  const [storeRaw, setStoreRaw] = useState(true);
  const [redactPii, setRedactPii] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [savingConfig, setSavingConfig] = useState(false);

  // Request Inspector
  const [inspectedLog, setInspectedLog] = useState<AiRequestLog | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [logsRes, cfgRes] = await Promise.all([
        apiService.fetchAiLogs({
          operation,
          status: statusFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          search: search.trim() || undefined,
          limit: 200,
        }),
        apiService.fetchAiConfig(),
      ]);
      setLogs(logsRes.logs || []);
      setSummary(logsRes.summary);
      setConfig(cfgRes.config);
      setStoreRaw(cfgRes.config.storeRawPromptsAndOutputs);
      setRedactPii(cfgRes.config.redactPii);
      setRetentionDays(cfgRes.config.retentionDays);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load AI Operations telemetry.');
    } finally {
      setLoading(false);
    }
  }, [operation, statusFilter, fromDate, toDate, search]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleInspect(requestId: string) {
    setLoadingDetail(true);
    setErrorMsg('');
    try {
      const res = await apiService.fetchAiLogDetail(requestId);
      setInspectedLog(res.log);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load request details.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiService.updateAiConfig({
        storeRawPromptsAndOutputs: storeRaw,
        redactPii,
        retentionDays,
      });
      setConfig(res.config);
      setStatusMsg(
        `Saved observability policy. ${
          res.prunedRawCount > 0
            ? `Pruned raw prompt/output payloads on ${res.prunedRawCount} log(s) while preserving operational metadata.`
            : 'Applied to all future and retained logs.'
        }`,
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save observability policy.');
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusMsg}</span>
          </div>
          <button type="button" onClick={() => setStatusMsg('')} className="text-emerald-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="text-red-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Gemini Requests</span>
            <Activity className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {summary?.totalRequests ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary?.successfulRequests ?? 0} ok · {summary?.failedRequests ?? 0} failed
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Success Rate</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {summary?.successRate ?? 100}%
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Across filtered requests</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg Latency</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {summary?.averageLatencyMs ?? 0} ms
          </p>
          <p className="mt-1 text-[11px] text-slate-400">End-to-end server roundtrip</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Provider-Reported Tokens</span>
            <Cpu className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {(summary?.totalProviderReportedTokens ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary?.requestsWithTokenData ?? 0}/{summary?.totalRequests ?? 0} reported by Gemini
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Estimated Cost</span>
            <Shield className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-200 tabular-nums">
            {summary?.totalEstimatedCostUsd != null
              ? `$${summary.totalEstimatedCostUsd.toFixed(4)}`
              : 'Unavailable'}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary?.totalEstimatedCostUsd != null
              ? 'From provider tokens'
              : 'No billing rate configured'}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="font-display text-sm font-semibold text-white">Requests by Operation</h3>
          <div className="mt-4 h-56 w-full">
            {summary && summary.requestsByOperation.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.requestsByOperation} margin={{ top: 5, right: 12, left: -16, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                  <XAxis dataKey="operation" stroke={chartTheme.axis} fontSize={10} tickLine={false} />
                  <YAxis stroke={chartTheme.axis} fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTheme.tooltipBg,
                      borderColor: chartTheme.tooltipBorder,
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: chartTheme.tooltipText,
                    }}
                  />
                  <Bar dataKey="count" name="Total" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No Gemini requests logged yet in this range.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="font-display text-sm font-semibold text-white">
            Provider-Reported Tokens Over Time
          </h3>
          <div className="mt-4 h-56 w-full">
            {summary && summary.tokensOverTime.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.tokensOverTime} margin={{ top: 5, right: 12, left: -8, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                  <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} />
                  <YAxis stroke={chartTheme.axis} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTheme.tooltipBg,
                      borderColor: chartTheme.tooltipBorder,
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: chartTheme.tooltipText,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="inputTokens" name="Input Tokens" stackId="tok" fill="#6366F1" />
                  <Bar dataKey="outputTokens" name="Output Tokens" stackId="tok" fill="#10B981" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Token series will appear once Gemini API calls return usage metadata.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="font-display text-sm font-semibold text-white">Requests by Feature</h3>
          <div className="mt-4 h-52 w-full">
            {summary && summary.requestsByFeature.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.requestsByFeature} margin={{ top: 5, right: 12, left: -16, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                  <XAxis dataKey="feature" stroke={chartTheme.axis} fontSize={10} />
                  <YAxis stroke={chartTheme.axis} fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTheme.tooltipBg,
                      borderColor: chartTheme.tooltipBorder,
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: chartTheme.tooltipText,
                    }}
                  />
                  <Bar dataKey="count" name="Requests" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No feature telemetry yet.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="font-display text-sm font-semibold text-white">Error Trends Over Time</h3>
          <div className="mt-4 h-52 w-full">
            {summary && summary.errorTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary.errorTrends} margin={{ top: 5, right: 12, left: -16, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                  <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} />
                  <YAxis stroke={chartTheme.axis} fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartTheme.tooltipBg,
                      borderColor: chartTheme.tooltipBorder,
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                      color: chartTheme.tooltipText,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line type="monotone" dataKey="total" name="Total Requests" stroke="#3B82F6" strokeWidth={2} />
                  <Line type="monotone" dataKey="errors" name="Errors" stroke="#F43F5E" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Error trend data will appear as requests are recorded.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Request Log Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-blue-400" />
            <h3 className="font-display text-base font-semibold text-white">
              Centralized Gemini Request Audit Log ({logs.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <select
            value={operation}
            onChange={(e) => setOperation(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
          >
            {OPERATIONS.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
          >
            <option value="all">All Statuses</option>
            <option value="success">Success Only</option>
            <option value="error">Errors Only</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
          />

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, feature, ID..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-8 pr-3 text-white placeholder-slate-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex py-12 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
          </div>
        ) : logs.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            No Gemini API requests match these filters yet. Trigger any AI lesson, practice generator, tutor chat, or AI document import to see live telemetry appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Feature / Operation</th>
                  <th className="py-2.5 pr-3">Model</th>
                  <th className="py-2.5 pr-3">Latency</th>
                  <th className="py-2.5 pr-3">Tokens</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                {logs.map((log) => (
                  <tr key={log.requestId}>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-white">{log.feature}</p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {log.operation} · {log.promptTemplateId}@{log.promptTemplateVersion}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-blue-300">{log.model}</td>
                    <td className="py-3 pr-3 font-mono tabular-nums">{log.latencyMs} ms</td>
                    <td className="py-3 pr-3 font-mono tabular-nums">
                      {log.tokenSource === 'provider_reported' && log.totalTokens != null ? (
                        <span>
                          {log.totalTokens}{' '}
                          <span className="text-[10px] text-slate-400">
                            ({log.inputTokens ?? 0}↑/{log.outputTokens ?? 0}↓)
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-500">Unavailable</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          log.status === 'success'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {log.status === 'success' ? 'Success' : `Error (${log.errorCategory})`}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleInspect(log.requestId)}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-blue-400 hover:border-blue-500 hover:text-blue-300"
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Privacy & Retention Policy Panel */}
      <form
        onSubmit={handleSavePolicy}
        className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-sm font-semibold text-white">
              Privacy, Redaction & Retention Policy
            </h3>
          </div>
          {config?.updatedAt && (
            <span className="text-[11px] text-slate-400">
              Updated {new Date(config.updatedAt).toLocaleString()}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
          <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={storeRaw}
              onChange={(e) => setStoreRaw(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 text-blue-600"
            />
            <span>
              <strong className="text-white">Store Sanitized Prompts & Outputs</strong>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Disable to keep only operational metadata (tokens, latency, status, template ID).
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={redactPii}
              onChange={(e) => setRedactPii(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 text-blue-600"
            />
            <span>
              <strong className="text-white">Redact Emails, Phones & Secrets</strong>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                API keys, Bearer tokens, and credentials are always stripped before storage.
              </span>
            </span>
          </label>

          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <label className="block font-semibold text-white">Raw Payload Retention (Days)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Math.max(1, Math.min(365, Number(e.target.value) || 30)))}
              className="mt-1.5 w-full rounded border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save & Apply Policy
          </button>
        </div>
      </form>

      {/* Individual Request Inspector Modal */}
      {(inspectedLog || loadingDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border border-slate-700 bg-[#111827] p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Gemini Request Inspector
                </h3>
                {inspectedLog && (
                  <p className="font-mono text-xs text-slate-400">
                    {inspectedLog.requestId} · {new Date(inspectedLog.timestamp).toLocaleString()}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectedLog(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingDetail || !inspectedLog ? (
              <div className="flex py-16 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
              </div>
            ) : (
              <div className="mt-4 flex-1 space-y-4 overflow-y-auto text-xs pr-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">1. Trigger</p>
                    <p className="mt-0.5 font-semibold text-white">{inspectedLog.trigger}</p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">2. Feature & Operation</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {inspectedLog.feature} ({inspectedLog.operation})
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">3. Model & Prompt Template</p>
                    <p className="mt-0.5 font-mono text-blue-300">
                      {inspectedLog.model} · {inspectedLog.promptTemplateId}@{inspectedLog.promptTemplateVersion}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">4. Status, Latency, Retries & Tokens</p>
                    <p className="mt-0.5 font-mono text-white">
                      {inspectedLog.status.toUpperCase()} · {inspectedLog.latencyMs}ms · retries:{' '}
                      {inspectedLog.retryCount} · tokens:{' '}
                      {inspectedLog.tokenSource === 'provider_reported'
                        ? `${inspectedLog.totalTokens} (${inspectedLog.inputTokens} in / ${inspectedLog.outputTokens} out)`
                        : 'Unavailable'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">5. How Output Was Used</p>
                    <p className="mt-0.5 text-slate-200">{inspectedLog.outputUsage}</p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-slate-400">6. Firestore Persistence Status</p>
                    <p className="mt-0.5 text-slate-200">{inspectedLog.savedToFirestore}</p>
                  </div>
                </div>

                {inspectedLog.errorMessage && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-rose-200">
                    <strong>Error ({inspectedLog.errorCategory}):</strong> {inspectedLog.errorMessage}
                  </div>
                )}

                <div>
                  <p className="font-semibold text-slate-300">Input Context Metadata</p>
                  <pre className="mt-1.5 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                    {JSON.stringify(inspectedLog.inputContextMetadata, null, 2)}
                  </pre>
                </div>

                <div>
                  <p className="font-semibold text-slate-300">Sanitized Prompt Sent</p>
                  <pre className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                    {inspectedLog.sanitizedPrompt ||
                      'Raw prompt payload omitted or pruned according to active retention policy.'}
                  </pre>
                </div>

                <div>
                  <p className="font-semibold text-slate-300">Sanitized Model Response</p>
                  <pre className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                    {inspectedLog.sanitizedOutput ||
                      'Raw output payload omitted or pruned according to active retention policy.'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
