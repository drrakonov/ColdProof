import { useMemo, useState } from 'react';
import {
  OUTREACH_STATUSES,
  type OutreachRecord,
  type OutreachStatus,
} from '@founder-outreach/shared';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Clock,
  Eye,
  Inbox,
  Search,
  Trash2,
} from 'lucide-react';
import { deleteOutreach, updateOutreach } from '../lib/api';

interface OutreachTrackerViewProps {
  items: OutreachRecord[];
  onItemUpdated: (item: OutreachRecord) => void;
  onItemDeleted: (id: string) => void;
  onOpenFounder: (founderId: string) => void;
  onGoToMatches: () => void;
}

const STATUS_BADGE_CLASSES: Record<OutreachStatus, string> = {
  Draft: 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]',
  'Test Sent': 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
  Replied: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  'Follow-Up': 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
};

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OutreachTrackerView({
  items,
  onItemUpdated,
  onItemDeleted,
  onOpenFounder,
  onGoToMatches,
}: OutreachTrackerViewProps) {
  const [statusFilter, setStatusFilter] = useState<OutreachStatus | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedNotesId, setSavedNotesId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusCounts = useMemo(() => {
    const counts: Record<OutreachStatus, number> = {
      Draft: 0,
      'Test Sent': 0,
      Replied: 0,
      'Follow-Up': 0,
    };
    for (const item of items) {
      counts[item.status] += 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.founder_name.toLowerCase().includes(q) ||
        item.company_name.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, search]);

  async function handleStatusChange(item: OutreachRecord, nextStatus: OutreachStatus) {
    setBusyId(item.id);
    setError(null);
    try {
      const res = await updateOutreach(item.id, { status: nextStatus });
      onItemUpdated(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveNotes(item: OutreachRecord) {
    const draft = notesDrafts[item.id];
    if (draft === undefined || draft === item.notes) return;
    setBusyId(item.id);
    setError(null);
    try {
      const res = await updateOutreach(item.id, { notes: draft });
      onItemUpdated(res.item);
      setNotesDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setSavedNotesId(item.id);
      setTimeout(() => setSavedNotesId((curr) => (curr === item.id ? null : curr)), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notes');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: OutreachRecord) {
    setBusyId(item.id);
    setError(null);
    try {
      await deleteOutreach(item.id);
      onItemDeleted(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete outreach record');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E0] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E] mb-1.5">
            03 · OUTREACH LEDGER
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111111]">
            Outreach Ledger
          </h1>
          <p className="text-sm text-[#5C5C57] mt-1">
            Persistent record of saved drafts, safe test-sends, replies, and follow-up notes.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-[#73736E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter founder, company, subject…"
            className="w-full rounded-md border border-[#E5E5E0] bg-white pl-8 pr-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-[#111111] text-white border-[#111111]'
              : 'bg-white text-[#5C5C57] border-[#E5E5E0] hover:bg-[#F4F3EF]'
          }`}
        >
          All ({items.length})
        </button>
        {OUTREACH_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
              statusFilter === status
                ? 'bg-[#111111] text-white border-[#111111]'
                : 'bg-white text-[#5C5C57] border-[#E5E5E0] hover:bg-[#F4F3EF]'
            }`}
          >
            {status} ({statusCounts[status]})
          </button>
        ))}
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
          <span>{error}</span>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E0] bg-white py-16 px-6 text-center space-y-3">
          <Inbox className="h-7 w-7 text-[#A3A39E] mx-auto" />
          <div className="text-sm font-medium text-[#111111]">
            No outreach entries recorded yet
          </div>
          <p className="text-xs text-[#5C5C57] max-w-md mx-auto">
            Open any ranked founder dossier, draft a grounded note under 120 words, and save or
            test-send it to populate the ledger.
          </p>
          <button
            type="button"
            onClick={onGoToMatches}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-xs font-medium text-white cursor-pointer"
          >
            Open Ranked Shortlist
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E0] bg-white py-12 px-6 text-center text-xs text-[#5C5C57]">
          No ledger entries match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const noteValue = notesDrafts[item.id] ?? item.notes;
            const noteDirty = noteValue !== item.notes;
            const isExpanded = expandedId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-lg border border-[#E5E5E0] bg-white p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#111111]">
                        {item.founder_name}
                      </span>
                      <span className="text-xs text-[#5C5C57]">· {item.company_name}</span>
                      <code className="text-[11px] font-mono bg-[#FAF9F6] px-1.5 py-0.5 rounded border border-[#E5E5E0] text-[#5C5C57]">
                        {item.predicted_email}
                      </code>
                    </div>

                    <div className="text-sm font-medium text-[#111111] truncate">
                      {item.subject}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[#73736E]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Updated {formatTimestamp(item.updated_at)}
                      </span>
                      {item.last_sent_at ? (
                        <span className="text-[#1E40AF]">
                          TEST SENT {formatTimestamp(item.last_sent_at)} → {item.test_sent_to}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={item.status}
                      disabled={busyId === item.id}
                      onChange={(e) =>
                        void handleStatusChange(item, e.target.value as OutreachStatus)
                      }
                      aria-label={`Status for ${item.company_name}`}
                      className={`text-xs font-mono font-medium px-2.5 py-1.5 rounded-md border cursor-pointer focus:outline-none ${STATUS_BADGE_CLASSES[item.status]}`}
                    >
                      {OUTREACH_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E5E5E0] bg-white hover:bg-[#F4F3EF] text-xs text-[#111111] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {isExpanded ? 'Hide' : 'Preview'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenFounder(item.founder_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E5E5E0] bg-white hover:bg-[#F4F3EF] text-xs text-[#1D4ED8] font-medium cursor-pointer"
                    >
                      Open Dossier
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDelete(item)}
                      aria-label={`Delete outreach to ${item.founder_name}`}
                      className="inline-flex items-center p-1.5 rounded-md border border-[#E5E5E0] text-[#73736E] hover:text-rose-700 hover:border-rose-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1">
                  <input
                    type="text"
                    value={noteValue}
                    onChange={(e) =>
                      setNotesDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    onBlur={() => void handleSaveNotes(item)}
                    placeholder="Notes (follow-up date, reply summary, referral context)…"
                    className="flex-1 rounded-md border border-[#E5E5E0] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
                  />
                  {noteDirty ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleSaveNotes(item)}
                      className="px-3 py-1.5 rounded-md bg-[#111111] hover:bg-[#262624] text-xs font-medium text-white cursor-pointer"
                    >
                      Save Note
                    </button>
                  ) : savedNotesId === item.id ? (
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-[#166534] px-2">
                      <Check className="h-3.5 w-3.5" />
                      Saved
                    </span>
                  ) : null}
                </div>

                {isExpanded ? (
                  <div className="rounded-md border border-[#E5E5E0] bg-[#FAF9F6] p-3.5 space-y-2.5 text-xs">
                    <div className="whitespace-pre-wrap text-[#111111] leading-relaxed">
                      {item.body}
                    </div>
                    {item.grounded_facts.length > 0 ? (
                      <div className="pt-2 border-t border-[#E5E5E0] font-mono text-[11px] text-[#5C5C57]">
                        <span className="text-[#111111] font-semibold">FACTS: </span>
                        {item.grounded_facts.join(' · ')}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
