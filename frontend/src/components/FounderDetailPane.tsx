import { useState } from 'react';
import type {
  FounderMatch,
  OutreachRecord,
  UserProfile,
} from '@founder-outreach/shared';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  GraduationCap,
  Layers,
  MapPin,
  XCircle,
} from 'lucide-react';
import type { HealthStatus } from '../lib/api';
import { EmailComposerPanel } from './EmailComposerPanel';

interface FounderDetailPaneProps {
  profile: UserProfile;
  match: FounderMatch;
  existingOutreach: OutreachRecord | null;
  health: HealthStatus | null;
  onOutreachUpdated: (record: OutreachRecord) => void;
}

export function FounderDetailPane({
  profile,
  match,
  existingOutreach,
  health,
  onOutreachUpdated,
}: FounderDetailPaneProps) {
  const { founder, score, retrieval, overlaps } = match;
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [showMxDetails, setShowMxDetails] = useState(false);

  async function copyPredictedEmail() {
    if (!founder.predicted_email) return;
    try {
      await navigator.clipboard.writeText(founder.predicted_email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted or non-HTTPS contexts.
    }
  }

  const matchedSkillSet = new Set(overlaps.matched_skills.map((s) => s.toLowerCase()));
  const matchedSectorSet = new Set(overlaps.matched_sectors.map((s) => s.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
              FOUNDER DOSSIER
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#111111]">
                {founder.founder_name}
              </h2>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F4F3EF] text-[#111111] border border-[#E5E5E0]">
                {founder.stage}
              </span>
              {founder.remote_friendly ? (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                  Remote
                </span>
              ) : null}
            </div>
            <p className="text-sm text-[#5C5C57]">
              {founder.role} ·{' '}
              <span className="font-semibold text-[#111111]">{founder.company_name}</span>
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#5C5C57]">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#73736E]" />
                {founder.city}
              </span>
              <a
                href={`https://${founder.domain}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs text-[#111111] hover:text-[#1D4ED8] transition-colors"
              >
                <Globe className="h-3.5 w-3.5 text-[#73736E]" />
                {founder.domain}
              </a>
              <a
                href={founder.linkedin_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
              >
                LinkedIn
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="shrink-0 flex sm:flex-col items-center sm:items-end gap-2">
            <div className="px-3 py-1.5 rounded-md bg-[#111111] text-[#FAF9F6] text-center">
              <div className="text-[9px] font-mono uppercase tracking-widest text-[#A3A39E]">
                FIT SCORE
              </div>
              <div className="text-base font-semibold font-mono tabular-nums leading-tight">
                {score}/100
              </div>
            </div>
            {existingOutreach ? (
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F4F3EF] text-[#111111] border border-[#E5E5E0]">
                {existingOutreach.status}
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#E5E5E0]">
          {[
            {
              label: 'Neural Rerank',
              value: retrieval.rerank_score !== null ? retrieval.rerank_score.toFixed(3) : '—',
              sub:
                retrieval.rerank_score !== null
                  ? health?.jina_rerank_model ?? 'jina-reranker-v3'
                  : 'Stage 1 order',
            },
            {
              label: 'Dense Vector',
              value:
                retrieval.dense_similarity !== null
                  ? retrieval.dense_similarity.toFixed(3)
                  : '—',
              sub: retrieval.dense_rank !== null ? `Vector #${retrieval.dense_rank}` : 'Offline',
            },
            {
              label: 'RRF (k=60)',
              value: retrieval.rrf_score !== null ? retrieval.rrf_score.toFixed(4) : '—',
              sub: retrieval.rrf_score !== null ? 'Stage 1 fusion' : 'Single-list',
            },
            {
              label: 'Okapi BM25',
              value: retrieval.bm25_score.toFixed(2),
              sub: `Lexical #${retrieval.bm25_rank}`,
            },
          ].map((metric) => (
            <div key={metric.label} className="rounded bg-[#FAF9F6] border border-[#E5E5E0] p-2">
              <div className="text-[10px] font-mono uppercase text-[#73736E]">{metric.label}</div>
              <div className="text-xs font-mono tabular-nums font-semibold text-[#111111] mt-0.5">
                {metric.value}
              </div>
              <div className="text-[10px] font-mono text-[#73736E] truncate mt-0.5">
                {metric.sub}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-[#E5E5E0] bg-white p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
              EMAIL SIGNAL
            </span>
            <code className="text-xs font-mono bg-[#FAF9F6] px-2 py-0.5 rounded border border-[#E5E5E0] text-[#111111]">
              {founder.predicted_email}
            </code>
            <button
              type="button"
              onClick={copyPredictedEmail}
              title="Copy email pattern"
              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#5C5C57] hover:text-[#111111] cursor-pointer"
            >
              {copiedEmail ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#166534]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {founder.mx_verified ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                MX · {founder.email_provider}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-[#FAF9F6] text-[#5C5C57] border border-[#E5E5E0]">
                <XCircle className="h-3.5 w-3.5" />
                MX UNVERIFIED
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowMxDetails((v) => !v)}
              className="text-[11px] font-mono text-[#1D4ED8] hover:underline cursor-pointer"
            >
              {showMxDetails ? 'Hide MX' : 'Patterns & MX'}
            </button>
          </div>
        </div>

        {showMxDetails ? (
          <div className="rounded bg-[#FAF9F6] border border-[#E5E5E0] p-3 text-xs space-y-1.5 font-mono">
            <div>
              <span className="text-[#73736E]">PATTERNS: </span>
              <span className="text-[#111111]">{founder.candidate_emails.join(', ')}</span>
            </div>
            {founder.mx_records.length > 0 ? (
              <div>
                <span className="text-[#73736E]">MX HOSTS: </span>
                <span className="text-[#111111]">{founder.mx_records.join(' · ')}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="rounded-lg border border-[#E5E5E0] bg-white p-4 space-y-2.5">
        <div className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
          VERIFIED OVERLAPS
        </div>

        <div className="flex flex-wrap gap-1.5">
          {overlaps.matched_skills.map((skill) => (
            <span
              key={skill}
              className="text-xs font-mono px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]"
            >
              {skill}
            </span>
          ))}
          {overlaps.matched_sectors.map((sector) => (
            <span
              key={sector}
              className="text-xs px-2 py-0.5 rounded bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]"
            >
              {sector}
            </span>
          ))}
          {overlaps.matched_education.map((edu) => (
            <span
              key={edu}
              className="text-xs px-2 py-0.5 rounded bg-[#F4F3EF] text-[#111111] border border-[#E5E5E0] font-medium"
            >
              Alumni: {edu}
            </span>
          ))}
          {overlaps.matched_companies.map((comp) => (
            <span
              key={comp}
              className="text-xs px-2 py-0.5 rounded bg-[#F4F3EF] text-[#111111] border border-[#E5E5E0] font-medium"
            >
              Ex-{comp}
            </span>
          ))}
          {overlaps.matched_skills.length === 0 &&
          overlaps.matched_sectors.length === 0 &&
          overlaps.matched_education.length === 0 &&
          overlaps.matched_companies.length === 0 ? (
            <span className="text-xs text-[#5C5C57]">
              No direct token overlaps extracted; ranked via lexical and semantic retrieval.
            </span>
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-4">
        <div className="rounded-md border border-[#E5E5E0] border-l-2 border-l-[#1D4ED8] bg-[#FAF9F6] p-3.5">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#1D4ED8] mb-1">
            RECENT HOOK
          </div>
          <p className="text-xs text-[#111111] leading-relaxed">{founder.recent_hook}</p>
        </div>

        <div>
          <h3 className="text-[11px] font-mono uppercase tracking-widest text-[#73736E] mb-1.5">
            COMPANY & BACKGROUND
          </h3>
          <p className="text-sm text-[#333330] leading-relaxed">{founder.bio}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5E5E0]">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#111111] flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-[#73736E]" />
              Education
            </div>
            <div className="flex flex-wrap gap-1.5">
              {founder.education.length > 0 ? (
                founder.education.map((edu) => (
                  <span
                    key={edu}
                    className="text-xs px-2 py-0.5 rounded bg-[#FAF9F6] text-[#111111] border border-[#E5E5E0]"
                  >
                    {edu}
                  </span>
                ))
              ) : (
                <span className="text-xs text-[#73736E]">Unlisted</span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#111111] flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-[#73736E]" />
              Past Companies
            </div>
            <div className="flex flex-wrap gap-1.5">
              {founder.past_companies.length > 0 ? (
                founder.past_companies.map((comp) => (
                  <span
                    key={comp}
                    className="text-xs px-2 py-0.5 rounded bg-[#FAF9F6] text-[#111111] border border-[#E5E5E0]"
                  >
                    {comp}
                  </span>
                ))
              ) : (
                <span className="text-xs text-[#73736E]">First-time founder / unlisted</span>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#E5E5E0]">
          <div className="text-xs font-medium text-[#111111] flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[#73736E]" />
            Tech Stack & Sectors
          </div>
          <div className="flex flex-wrap gap-1.5">
            {founder.sector_tags.map((sector) => (
              <span
                key={sector}
                className={`text-xs px-2 py-0.5 rounded border ${
                  matchedSectorSet.has(sector.toLowerCase())
                    ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0] font-medium'
                    : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]'
                }`}
              >
                {sector}
              </span>
            ))}
            {founder.tech_stack.map((tech) => (
              <span
                key={tech}
                className={`text-xs font-mono px-2 py-0.5 rounded border ${
                  matchedSkillSet.has(tech.toLowerCase())
                    ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] font-medium'
                    : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]'
                }`}
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      </div>

      <EmailComposerPanel
        key={founder.id}
        profile={profile}
        match={match}
        existingOutreach={existingOutreach}
        health={health}
        onOutreachUpdated={onOutreachUpdated}
      />
    </div>
  );
}
