import { useEffect, useRef, useState } from 'react';
import {
  INDIAN_CITIES,
  STARTUP_SECTORS,
  STARTUP_STAGES,
  type FounderMatch,
  type OutreachRecord,
  type PipelineMode,
  type RetrievalTelemetry,
  type StartupStage,
  type UserProfile,
} from '@founder-outreach/shared';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { rankMatches, type HealthStatus } from '../lib/api';
import { FounderDetailPane } from './FounderDetailPane';

interface MatchesWorkspaceProps {
  profile: UserProfile;
  outreachItems: OutreachRecord[];
  health: HealthStatus | null;
  selectedFounderId: string | null;
  onSelectFounderId: (founderId: string | null) => void;
  onOutreachUpdated: (record: OutreachRecord) => void;
  onEditProfile: () => void;
}

function formatPipelineBadge(
  mode: PipelineMode,
  embeddingModel: string | null,
  rerankModel: string | null,
  rerankedCount: number
): { label: string; className: string } {
  switch (mode) {
    case 'hybrid_rerank':
      return {
        label: `HYBRID · ${rerankModel ?? 'Jina v3'} (${rerankedCount})`,
        className: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
      };
    case 'bm25_rerank':
      return {
        label: `BM25 + NEURAL RERANK · ${rerankModel ?? 'Jina v3'} (${rerankedCount})`,
        className: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
      };
    case 'hybrid_rrf':
      return {
        label: `HYBRID RRF (k=60) · BM25 + ${embeddingModel ?? 'Jina v3'}`,
        className: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
      };
    case 'bm25_only':
      return {
        label: 'OKAPI BM25 ONLY',
        className: 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]',
      };
  }
}

function formatTelemetryLine(retrieval: RetrievalTelemetry): string {
  const parts: string[] = [];
  if (retrieval.rerank_score !== null) {
    parts.push(`Rerank ${retrieval.rerank_score.toFixed(2)}`);
  } else if (retrieval.rrf_score !== null) {
    parts.push(`RRF ${retrieval.rrf_score.toFixed(4)}`);
  }
  if (retrieval.dense_rank !== null) {
    parts.push(`Vector #${retrieval.dense_rank}`);
  }
  parts.push(`BM25 #${retrieval.bm25_rank}`);
  if (retrieval.rerank_score === null && retrieval.dense_rank === null) {
    parts.push(`score ${retrieval.bm25_score.toFixed(2)}`);
  }
  return parts.join(' · ');
}

export function MatchesWorkspace({
  profile,
  outreachItems,
  health,
  selectedFounderId,
  onSelectFounderId,
  onOutreachUpdated,
  onEditProfile,
}: MatchesWorkspaceProps) {
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [stage, setStage] = useState<StartupStage | ''>('');
  const [sector, setSector] = useState('');
  const [mxVerifiedOnly, setMxVerifiedOnly] = useState(false);
  const [useRerank, setUseRerank] = useState(true);

  const [matches, setMatches] = useState<FounderMatch[]>([]);
  const [pipelineMode, setPipelineMode] = useState<PipelineMode>('bm25_only');
  const [embeddingModel, setEmbeddingModel] = useState<string | null>(null);
  const [rerankModel, setRerankModel] = useState<string | null>(null);
  const [rerankedCount, setRerankedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const outreachByFounderId = new Map(outreachItems.map((item) => [item.founder_id, item]));

  async function runRanking() {
    const seq = ++requestSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const response = await rankMatches(
        {
          profile_id: profile.id,
          use_llm_rerank: useRerank,
          use_rerank: useRerank,
          filters: {
            search: search.trim() || undefined,
            city: city || undefined,
            stage: stage || undefined,
            sector: sector || undefined,
            mx_verified_only: mxVerifiedOnly || undefined,
          },
        },
        controller.signal
      );
      if (seq !== requestSeqRef.current) return;

      setMatches(response.matches);
      setPipelineMode(response.pipeline_mode);
      setEmbeddingModel(response.embedding_model);
      setRerankModel(response.rerank_model);
      setRerankedCount(response.reranked_count);

      if (response.matches.length > 0) {
        const stillExists = response.matches.some((m) => m.founder.id === selectedFounderId);
        if (!selectedFounderId || !stillExists) {
          onSelectFounderId(response.matches[0].founder.id);
        }
      } else {
        onSelectFounderId(null);
      }
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to rank founders');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void runRanking();
    }, 180);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [profile.updated_at, search, city, stage, sector, mxVerifiedOnly, useRerank]);

  const activeMatch =
    matches.find((m) => m.founder.id === selectedFounderId) ?? matches[0] ?? null;
  const pipelineBadge = formatPipelineBadge(
    pipelineMode,
    embeddingModel,
    rerankModel,
    rerankedCount
  );

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-4">
      <div className="rounded-lg border border-[#E5E5E0] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
              02 · RANKED SHORTLIST
            </p>
            <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
              <h1 className="text-lg font-semibold tracking-tight text-[#111111]">
                <span className="font-mono tabular-nums">{matches.length}</span> Founders Matched
              </h1>
              <span className="text-xs text-[#5C5C57]">
                for <span className="font-medium text-[#111111]">{profile.name || profile.test_email}</span>
                {' · '}
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Edit Profile
                </button>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center text-[11px] font-mono px-2.5 py-1 rounded border ${pipelineBadge.className}`}
            >
              {pipelineBadge.label}
            </span>

            <button
              type="button"
              onClick={() => void runRanking()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E5E5E0] bg-white hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center pt-1">
          <div className="lg:col-span-3 relative">
            <Search className="h-3.5 w-3.5 text-[#73736E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search founder, company, stack, hook…"
              className="w-full rounded-md border border-[#E5E5E0] bg-[#FAF9F6] pl-8 pr-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            aria-label="Filter by city"
            className="lg:col-span-2 rounded-md border border-[#E5E5E0] bg-white px-2.5 py-1.5 text-xs text-[#111111] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="">All Cities / Remote</option>
            {INDIAN_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={stage}
            onChange={(e) => setStage(e.target.value as StartupStage | '')}
            aria-label="Filter by stage"
            className="lg:col-span-2 rounded-md border border-[#E5E5E0] bg-white px-2.5 py-1.5 text-xs text-[#111111] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="">All Stages</option>
            {STARTUP_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            aria-label="Filter by sector"
            className="lg:col-span-2 rounded-md border border-[#E5E5E0] bg-white px-2.5 py-1.5 text-xs text-[#111111] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="">All Sectors</option>
            {STARTUP_SECTORS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <div className="lg:col-span-3 flex items-center justify-between sm:justify-end gap-3 text-xs text-[#5C5C57]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={mxVerifiedOnly}
                onChange={(e) => setMxVerifiedOnly(e.target.checked)}
                className="rounded border-[#C5C5BE] text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              MX Only
            </label>

            <label
              className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap"
              title="Enable Jina v3 neural reranker over the Top 20 Stage 1 candidates"
            >
              <input
                type="checkbox"
                checked={useRerank}
                onChange={(e) => setUseRerank(e.target.checked)}
                className="rounded border-[#C5C5BE] text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              <SlidersHorizontal className="h-3 w-3 text-[#73736E]" />
              Neural Rerank (Jina v3)
            </label>
          </div>
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && matches.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E0] bg-white py-20 flex flex-col items-center justify-center gap-2 text-[#5C5C57] font-mono text-xs">
          <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          SCORING FOUNDERS…
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E0] bg-white py-16 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-[#111111]">
            No founders match the active filters
          </p>
          <p className="text-xs text-[#5C5C57]">
            Clear the search query or widen city, stage, or sector constraints.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCity('');
              setStage('');
              setSector('');
              setMxVerifiedOnly(false);
            }}
            className="mt-2 inline-flex px-3.5 py-1.5 rounded-md border border-[#E5E5E0] bg-[#FAF9F6] hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-2 lg:sticky lg:top-20 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto lg:pr-1">
            {matches.map((match, index) => {
              const { founder, score, match_reasons } = match;
              const isSelected = activeMatch?.founder.id === founder.id;
              const tracked = outreachByFounderId.get(founder.id);
              const rankLabel = String(index + 1).padStart(2, '0');

              return (
                <button
                  key={founder.id}
                  type="button"
                  onClick={() => onSelectFounderId(founder.id)}
                  className={`w-full text-left rounded-md border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#1D4ED8] bg-white ring-1 ring-[#1D4ED8]'
                      : 'border-[#E5E5E0] bg-white hover:border-[#B5B5AE]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] text-[#73736E]">
                          {rankLabel}
                        </span>
                        <span className="font-semibold text-sm text-[#111111] truncate">
                          {founder.founder_name}
                        </span>
                        {founder.mx_verified ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-[#166534] shrink-0"
                            aria-label="MX Verified"
                          />
                        ) : null}
                      </div>
                      <p className="text-xs text-[#5C5C57] truncate mt-0.5">
                        {founder.role} ·{' '}
                        <span className="font-medium text-[#111111]">{founder.company_name}</span>
                      </p>
                      <p className="font-mono text-[11px] text-[#73736E] mt-1">
                        {founder.city}
                        {founder.remote_friendly ? ' · Remote' : ''} · {founder.stage}
                      </p>
                      <p className="font-mono text-[10px] tabular-nums text-[#5C5C57] mt-1">
                        {formatTelemetryLine(match.retrieval)}
                      </p>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold px-2 py-0.5 rounded border ${
                          score >= 75
                            ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                            : score >= 50
                              ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                              : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]'
                        }`}
                      >
                        {score}/100
                      </span>
                      {tracked ? (
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#F4F3EF] text-[#111111] border border-[#E5E5E0]">
                          {tracked.status}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {match_reasons.map((reason) => (
                      <span
                        key={reason}
                        className="text-[11px] px-2 py-0.5 rounded bg-[#FAF9F6] text-[#5C5C57] border border-[#E5E5E0]"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {activeMatch ? (
              <FounderDetailPane
                profile={profile}
                match={activeMatch}
                existingOutreach={outreachByFounderId.get(activeMatch.founder.id) ?? null}
                health={health}
                onOutreachUpdated={onOutreachUpdated}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
