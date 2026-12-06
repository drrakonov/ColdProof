import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FounderMatch,
  OutreachRecord,
  SafeTestSendResponse,
  UserProfile,
} from '@founder-outreach/shared';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  createOutreach,
  generateEmail,
  sendSafeTestEmail,
  updateOutreach,
  type HealthStatus,
} from '../lib/api';

interface EmailComposerPanelProps {
  profile: UserProfile;
  match: FounderMatch;
  existingOutreach: OutreachRecord | null;
  health: HealthStatus | null;
  onOutreachUpdated: (record: OutreachRecord) => void;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function formatReceiptTime(iso: string | null): string {
  if (!iso) return new Date().toLocaleTimeString();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function EmailComposerPanel({
  profile,
  match,
  existingOutreach,
  health,
  onOutreachUpdated,
}: EmailComposerPanelProps) {
  const { founder } = match;

  const [subject, setSubject] = useState(existingOutreach?.subject ?? '');
  const [body, setBody] = useState(existingOutreach?.body ?? '');
  const [notes, setNotes] = useState(existingOutreach?.notes ?? '');
  const [groundedFacts, setGroundedFacts] = useState<string[]>(
    existingOutreach?.grounded_facts.length
      ? existingOutreach.grounded_facts
      : match.overlaps.shared_facts
  );
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [regenerateHint, setRegenerateHint] = useState('');

  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendReceipt, setSendReceipt] = useState<SafeTestSendResponse | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const activeFounderIdRef = useRef<string>(founder.id);

  useEffect(() => {
    activeFounderIdRef.current = founder.id;
    return () => {
      activeFounderIdRef.current = '';
    };
  }, [founder.id]);

  const wordCount = useMemo(() => countWords(body), [body]);
  const overWordLimit = wordCount >= 120;
  const hasDraftContent = subject.trim().length > 0 && body.trim().length > 0;

  async function handleGenerate() {
    const targetFounderId = founder.id;
    setGenerating(true);
    setError(null);
    setSavedNotice(null);
    setSendReceipt(null);
    try {
      const generated = await generateEmail({
        profile_id: profile.id,
        founder_id: targetFounderId,
        regenerate_hint: regenerateHint.trim() || undefined,
      });
      if (activeFounderIdRef.current !== targetFounderId) return;
      setSubject(generated.subject);
      setBody(generated.body);
      setGroundedFacts(generated.grounded_facts_used);
      setModelUsed(generated.model_used);
    } catch (err) {
      if (activeFounderIdRef.current !== targetFounderId) return;
      setError(err instanceof Error ? err.message : 'Failed to draft email');
    } finally {
      if (activeFounderIdRef.current === targetFounderId) {
        setGenerating(false);
      }
    }
  }

  async function handleSaveDraft() {
    if (!hasDraftContent) return;
    const targetFounderId = founder.id;
    setSavingDraft(true);
    setError(null);
    setSavedNotice(null);
    try {
      const result = existingOutreach
        ? await updateOutreach(existingOutreach.id, {
            subject: subject.trim(),
            body: body.trim(),
            notes,
            grounded_facts: groundedFacts,
          })
        : await createOutreach({
            profile_id: profile.id,
            founder_id: targetFounderId,
            subject: subject.trim(),
            body: body.trim(),
            status: 'Draft',
            notes,
            grounded_facts: groundedFacts,
          });
      if (activeFounderIdRef.current !== targetFounderId) return;
      onOutreachUpdated(result.item);
      setSavedNotice('Draft saved to ledger.');
    } catch (err) {
      if (activeFounderIdRef.current !== targetFounderId) return;
      setError(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      if (activeFounderIdRef.current === targetFounderId) {
        setSavingDraft(false);
      }
    }
  }

  async function handleSafeTestSend() {
    if (!hasDraftContent) return;
    const targetFounderId = founder.id;
    setSending(true);
    setError(null);
    setSavedNotice(null);
    try {
      const receipt = await sendSafeTestEmail({
        profile_id: profile.id,
        founder_id: targetFounderId,
        outreach_id: existingOutreach?.id,
        subject: subject.trim(),
        body: body.trim(),
        notes,
        grounded_facts: groundedFacts,
      });
      if (activeFounderIdRef.current !== targetFounderId) return;
      setSendReceipt(receipt);
      onOutreachUpdated(receipt.outreach);
    } catch (err) {
      if (activeFounderIdRef.current !== targetFounderId) return;
      setError(err instanceof Error ? err.message : 'Safe test-send failed');
    } finally {
      if (activeFounderIdRef.current === targetFounderId) {
        setSending(false);
      }
    }
  }

  const smtpModeBadge = health?.smtp_dry_run
    ? {
        label: 'DRY-RUN SANDBOX',
        cls: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
      }
    : health?.smtp_configured
      ? {
          label: 'GMAIL SMTP READY',
          cls: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
        }
      : {
          label: 'SMTP UNCONFIGURED',
          cls: 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]',
        };

  return (
    <div className="rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E0] pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
            03 · GROUNDED COLD EMAIL
          </p>
          <h3 className="text-sm font-semibold text-[#111111] mt-0.5">
            Plain-text draft strictly under 120 words
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {modelUsed ? (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#FAF9F6] text-[#5C5C57] border border-[#E5E5E0]">
              {modelUsed}
            </span>
          ) : null}
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111111] hover:bg-[#262624] text-xs font-medium text-white disabled:opacity-45 transition-colors cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Drafting…
              </>
            ) : hasDraftContent ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </>
            ) : (
              'Draft Email'
            )}
          </button>
        </div>
      </div>

      <div>
        <input
          type="text"
          value={regenerateHint}
          onChange={(e) => setRegenerateHint(e.target.value)}
          placeholder="Optional angle (e.g. lead with Kubernetes project or IIT alumni tie)"
          className="w-full rounded-md border border-[#E5E5E0] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
        />
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-[#111111] mb-1">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={`e.g. TypeScript / ${founder.tech_stack[0] ?? 'backend'} engineer — ${founder.company_name}`}
            className="w-full rounded-md border border-[#E5E5E0] px-3 py-2 text-sm text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-[#111111]">Body</label>
            <span
              className={`text-[11px] font-mono tabular-nums ${
                overWordLimit ? 'text-rose-700 font-semibold' : 'text-[#5C5C57]'
              }`}
            >
              {wordCount} / 120 words
            </span>
          </div>
          <textarea
            rows={7}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Click 'Draft Email' above or write a concise plain-text note…"
            className="w-full rounded-md border border-[#E5E5E0] px-3 py-2.5 text-sm leading-relaxed text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#111111] mb-1">
            Private Ledger Notes
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Follow up in 5 days if no reply"
            className="w-full rounded-md border border-[#E5E5E0] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
          />
        </div>
      </div>

      {groundedFacts.length > 0 ? (
        <div className="rounded-md border border-[#E5E5E0] bg-[#FAF9F6] p-3">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#73736E] mb-1.5">
            GROUNDED SHARED FACTS
          </div>
          <ul className="space-y-1">
            {groundedFacts.map((fact, idx) => (
              <li key={idx} className="text-xs text-[#333330] flex items-start gap-2">
                <span className="font-mono text-[#73736E]">—</span>
                <span>{fact}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] p-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#166534]">
            <ShieldCheck className="h-4 w-4" />
            ColdProof Safe-Send Guard
          </div>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${smtpModeBadge.cls}`}>
            {smtpModeBadge.label}
          </span>
        </div>
        <p className="text-xs text-[#166534] leading-relaxed">
          Routes strictly to{' '}
          <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-[#BBF7D0]">
            {profile.test_email}
          </code>
          . Founder address{' '}
          <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-[#BBF7D0]">
            {founder.predicted_email}
          </code>{' '}
          is blocked and will never be emailed.
        </p>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
          <span>{error}</span>
        </div>
      ) : null}

      {savedNotice ? (
        <div className="flex items-center gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E40AF]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      ) : null}

      {sendReceipt ? (
        <div className="rounded-md border border-dashed border-[#111111]/40 bg-[#FAF9F6] p-4 font-mono text-xs text-[#111111] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#D1D1C7] pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#73736E]">
                COLDPROOF RECEIPT
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  sendReceipt.dry_run
                    ? 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                    : 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                }`}
              >
                {sendReceipt.dry_run ? 'STATUS: DRY-RUN SANDBOX' : 'STATUS: TEST DELIVERED'}
              </span>
            </div>
            <span className="text-[11px] tabular-nums text-[#73736E]">
              {formatReceiptTime(sendReceipt.outreach.last_sent_at)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 text-[11px]">
            <div>
              <span className="text-[#73736E]">ROUTED TO      : </span>
              <span className="font-semibold text-[#111111]">{sendReceipt.delivered_to}</span>
            </div>
            <div>
              <span className="text-[#73736E]">REAL FOUNDER   : </span>
              <span className="text-[#991B1B] font-semibold">BLOCKED</span>{' '}
              <span className="text-[#73736E]">
                ({sendReceipt.intended_founder.predicted_email})
              </span>
            </div>
            <div>
              <span className="text-[#73736E]">TARGET DOSSIER : </span>
              <span>
                {sendReceipt.intended_founder.name} ({sendReceipt.intended_founder.company})
              </span>
            </div>
            <div>
              <span className="text-[#73736E]">MESSAGE ID     : </span>
              <span className="text-[#5C5C57] break-all">{sendReceipt.message_id}</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E5E5E0]">
        <button
          type="button"
          disabled={!hasDraftContent || savingDraft || sending}
          onClick={handleSaveDraft}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#E5E5E0] bg-white hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] disabled:opacity-40 transition-colors cursor-pointer"
        >
          {savingDraft ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bookmark className="h-3.5 w-3.5" />
          )}
          {existingOutreach ? 'Update Draft' : 'Save Draft'}
        </button>

        <button
          type="button"
          disabled={!hasDraftContent || sending || savingDraft}
          onClick={handleSafeTestSend}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-xs font-medium text-white disabled:opacity-40 transition-colors cursor-pointer"
        >
          {sending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Sending Safe Test…
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              Send Safe Test to Myself
            </>
          )}
        </button>
      </div>
    </div>
  );
}
