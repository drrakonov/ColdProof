import { useEffect, useState } from 'react';
import type { OutreachRecord, UserProfile } from '@founder-outreach/shared';
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { MatchesWorkspace } from './components/MatchesWorkspace';
import { OnboardingView } from './components/OnboardingView';
import { OutreachTrackerView } from './components/OutreachTrackerView';
import {
  checkHealth,
  getProfile,
  listOutreach,
  type HealthStatus,
} from './lib/api';

type ActiveTab = 'onboarding' | 'matches' | 'tracker';

export function App() {
  const [tab, setTab] = useState<ActiveTab>('onboarding');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [outreachItems, setOutreachItems] = useState<OutreachRecord[]>([]);
  const [selectedFounderId, setSelectedFounderId] = useState<string | null>(null);

  const [bootstrapping, setBootstrapping] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    async function bootstrap() {
      setBootstrapping(true);
      setBootError(null);
      try {
        const [healthRes, profileRes, outreachRes] = await Promise.all([
          checkHealth(),
          getProfile('default'),
          listOutreach({ profile_id: 'default' }),
        ]);
        setHealth(healthRes);
        setProfile(profileRes.profile);
        setOutreachItems(outreachRes.items);
        if (profileRes.profile) {
          setTab('matches');
        }
      } catch (err) {
        setBootError(err instanceof Error ? err.message : 'Unable to reach backend API');
      } finally {
        setBootstrapping(false);
      }
    }

    void bootstrap();
  }, []);

  function handleProfileSaved(savedProfile: UserProfile) {
    setProfile(savedProfile);
    setTab('matches');
  }

  function handleOutreachUpdated(updated: OutreachRecord) {
    setOutreachItems((prev) => {
      const idx = prev.findIndex((item) => item.id === updated.id);
      if (idx === -1) {
        return [updated, ...prev];
      }
      const next = [...prev];
      next[idx] = updated;
      return next.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    });
  }

  function handleOutreachDeleted(id: string) {
    setOutreachItems((prev) => prev.filter((item) => item.id !== id));
  }

  function handleOpenFounderFromTracker(founderId: string) {
    if (!profile) {
      setTab('onboarding');
      return;
    }
    setSelectedFounderId(founderId);
    setTab('matches');
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111111] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-[#E5E5E0] bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="h-7 w-7 rounded bg-[#111111] text-[#FAF9F6] flex items-center justify-center font-mono text-[11px] font-semibold tracking-tight">
              CP
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-semibold tracking-tight text-sm sm:text-base text-[#111111]">
                ColdProof<span className="text-[#1D4ED8]">.</span>
              </span>
              <span className="hidden md:inline font-mono text-[10px] uppercase tracking-widest text-[#73736E]">
                India
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1 bg-[#F4F3EF] p-1 rounded-md border border-[#E5E5E0]">
            <button
              type="button"
              onClick={() => setTab('onboarding')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                tab === 'onboarding'
                  ? 'bg-white text-[#111111] border border-[#E5E5E0]'
                  : 'text-[#5C5C57] hover:text-[#111111] border border-transparent'
              }`}
            >
              <span className="font-mono tabular-nums text-[10px] text-[#73736E]">01</span>
              Profile
              {profile ? (
                <span className="h-1.5 w-1.5 rounded-full bg-[#166534]" title="Profile saved" />
              ) : null}
            </button>

            <button
              type="button"
              disabled={!profile}
              title={!profile ? 'Save your profile first' : undefined}
              onClick={() => setTab('matches')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
                !profile
                  ? 'text-[#A3A39E] cursor-not-allowed border border-transparent'
                  : tab === 'matches'
                    ? 'bg-white text-[#111111] border border-[#E5E5E0] cursor-pointer'
                    : 'text-[#5C5C57] hover:text-[#111111] border border-transparent cursor-pointer'
              }`}
            >
              <span className="font-mono tabular-nums text-[10px] text-[#73736E]">02</span>
              Shortlist
              {health ? (
                <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE6] text-[#111111]">
                  {health.founders_count}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setTab('tracker')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                tab === 'tracker'
                  ? 'bg-white text-[#111111] border border-[#E5E5E0]'
                  : 'text-[#5C5C57] hover:text-[#111111] border border-transparent'
              }`}
            >
              <span className="font-mono tabular-nums text-[10px] text-[#73736E]">03</span>
              Ledger
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE6] text-[#111111]">
                {outreachItems.length}
              </span>
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-2 text-[11px] font-mono">
            {health ? (
              <>
                <span
                  className="px-2 py-0.5 rounded border border-[#E5E5E0] bg-[#FAF9F6] text-[#5C5C57]"
                  title="Retrieval & reranking pipeline status"
                >
                  {health.jina_configured && health.founder_embeddings_loaded
                    ? 'JINA V3 · HYBRID'
                    : health.jina_configured
                      ? 'JINA V3 · BM25+RERANK'
                      : 'BM25 RETRIEVAL'}
                </span>
                <span
                  className="px-2 py-0.5 rounded border border-[#E5E5E0] bg-[#FAF9F6] text-[#5C5C57]"
                  title="Groq is used strictly for resume parsing and cold email drafting"
                >
                  {health.groq_configured ? `GROQ DRAFT · ${health.groq_model}` : 'TEMPLATE DRAFT'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                    health.smtp_dry_run
                      ? 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]'
                      : health.smtp_configured
                        ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]'
                        : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0]'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {health.smtp_dry_run
                    ? 'DRY-RUN SANDBOX'
                    : health.smtp_configured
                      ? 'SAFE SMTP'
                      : 'SMTP UNSET'}
                </span>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {bootstrapping ? (
          <div className="py-28 flex flex-col items-center justify-center gap-2 text-[#5C5C57] font-mono text-xs">
            <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
            INITIALIZING WORKBENCH…
          </div>
        ) : bootError ? (
          <div className="mx-auto max-w-xl px-6 py-16">
            <div className="rounded-md border border-rose-300 bg-white p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                <AlertCircle className="h-4 w-4 text-rose-700" />
                API Connection Unavailable
              </div>
              <p className="text-xs text-[#5C5C57] leading-relaxed">{bootError}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3.5 py-1.5 rounded-md bg-[#111111] text-white text-xs font-medium cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : tab === 'onboarding' ? (
          <OnboardingView existingProfile={profile} onProfileSaved={handleProfileSaved} />
        ) : tab === 'matches' && profile ? (
          <MatchesWorkspace
            profile={profile}
            outreachItems={outreachItems}
            health={health}
            selectedFounderId={selectedFounderId}
            onSelectFounderId={setSelectedFounderId}
            onOutreachUpdated={handleOutreachUpdated}
            onEditProfile={() => setTab('onboarding')}
          />
        ) : (
          <OutreachTrackerView
            items={outreachItems}
            onItemUpdated={handleOutreachUpdated}
            onItemDeleted={handleOutreachDeleted}
            onOpenFounder={handleOpenFounderFromTracker}
            onGoToMatches={() => setTab(profile ? 'matches' : 'onboarding')}
          />
        )}
      </main>

      <footer className="border-t border-[#E5E5E0] bg-white mt-auto">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] font-mono text-[#73736E]">
          <span>
            <span className="font-semibold text-[#111111]">ColdProof.</span> · Indian Founder
            Outreach Sandbox
          </span>
          <span>38 MX-verified domains · Real founders are never emailed</span>
        </div>
      </footer>
    </div>
  );
}
