import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  INDIAN_CITIES,
  STARTUP_SECTORS,
  STARTUP_STAGES,
  TARGET_ROLES,
  type StartupStage,
  type UserProfile,
} from '@founder-outreach/shared';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { parseResumePdf, parseResumeText, saveProfile } from '../lib/api';
import { TagEditor } from './TagEditor';

interface OnboardingViewProps {
  existingProfile: UserProfile | null;
  onProfileSaved: (profile: UserProfile) => void;
}

const SAMPLE_RESUME_TEXT = `Aarav Mehta
Bengaluru, India | aarav.sandbox@gmail.com

Education
IIT Bombay — B.Tech in Computer Science & Engineering (2020–2024)

Experience
Software Engineer — Razorpay (2024–Present)
- Built low-latency Go and TypeScript payment webhook pipelines handling 4k+ RPS on Kubernetes and PostgreSQL.

Projects
- AgentRouter: Open-source TypeScript & Python gateway for multi-agent LLM tool-calling, Redis caching, and FastAPI observability.
- UPI Telemetry Inspector: Real-time PostgreSQL & React monitoring dashboard for checkout latency.

Technical Skills
TypeScript, Python, Go, React, Node.js, FastAPI, PostgreSQL, Redis, Kubernetes, Docker, AWS, LLM

Interests
AI & Infra, DevTools, Fintech`;

function toggleArrayItem<T extends string>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function OnboardingView({ existingProfile, onProfileSaved }: OnboardingViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [resumeText, setResumeText] = useState(existingProfile?.raw_resume_excerpt ?? '');
  const [name, setName] = useState(existingProfile?.name ?? '');
  const [testEmail, setTestEmail] = useState(existingProfile?.test_email ?? '');

  const [education, setEducation] = useState<string[]>(existingProfile?.education ?? []);
  const [pastCompanies, setPastCompanies] = useState<string[]>(
    existingProfile?.past_companies ?? []
  );
  const [skills, setSkills] = useState<string[]>(existingProfile?.skills ?? []);
  const [projects, setProjects] = useState<string[]>(existingProfile?.projects ?? []);
  const [interests, setInterests] = useState<string[]>(existingProfile?.interests ?? []);

  const [targetRoles, setTargetRoles] = useState<string[]>(
    existingProfile?.target_roles ?? ['Founding Engineer', 'Full-Stack Engineer']
  );
  const [preferredLocations, setPreferredLocations] = useState<string[]>(
    existingProfile?.preferred_locations ?? ['Bengaluru', 'Remote']
  );
  const [targetSectors, setTargetSectors] = useState<string[]>(
    existingProfile?.target_sectors ?? ['AI & Infra', 'DevTools']
  );
  const [preferredStages, setPreferredStages] = useState<StartupStage[]>(
    existingProfile?.preferred_stages ?? ['Seed', 'Series A']
  );

  const [extracting, setExtracting] = useState(false);
  const [extractionNote, setExtractionNote] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function applyExtractionResult(
    promise: ReturnType<typeof parseResumeText>,
    sourceLabel: string
  ) {
    setExtracting(true);
    setExtractError(null);
    setExtractionNote(null);
    try {
      const result = await promise;
      if (result.extracted.name) {
        setName(result.extracted.name);
      }
      setEducation(result.extracted.education);
      setPastCompanies(result.extracted.past_companies);
      setSkills(result.extracted.skills);
      setProjects(result.extracted.projects);
      setInterests(result.extracted.interests);
      setResumeText(result.raw_resume_excerpt);

      if (result.extracted.interests.length > 0) {
        const matchedSectors = STARTUP_SECTORS.filter((sector) =>
          result.extracted.interests.some((i) => i.toLowerCase() === sector.toLowerCase())
        );
        if (matchedSectors.length > 0) {
          setTargetSectors(matchedSectors);
        }
      }

      const modeLabel =
        result.extraction_mode === 'groq'
          ? `Groq (${result.model_used})`
          : 'Deterministic parser';
      setExtractionNote(`${sourceLabel} · ${modeLabel}`);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Failed to parse resume');
    } finally {
      setExtracting(false);
    }
  }

  function handlePdfSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setExtractError('PDF exceeds 5 MB limit. Upload a smaller file or paste text.');
      return;
    }
    void applyExtractionResult(parseResumePdf(file), file.name);
  }

  function handleExtractText() {
    if (resumeText.trim().length < 25) {
      setExtractError('Paste at least a few lines of resume text before parsing.');
      return;
    }
    void applyExtractionResult(parseResumeText(resumeText), 'Pasted resume');
  }

  function handleLoadSample() {
    setResumeText(SAMPLE_RESUME_TEXT);
    setName('Aarav Mehta');
    setTestEmail('aarav.sandbox@gmail.com');
    setEducation(['IIT Bombay', 'B.Tech Computer Science']);
    setPastCompanies(['Razorpay']);
    setSkills([
      'TypeScript',
      'Python',
      'Go',
      'React',
      'Node.js',
      'FastAPI',
      'PostgreSQL',
      'Kubernetes',
      'LLM',
    ]);
    setProjects([
      'AgentRouter: Open-source TypeScript & Python gateway for multi-agent LLM tool-calling',
      'UPI Telemetry Inspector: Real-time PostgreSQL & React monitoring dashboard',
    ]);
    setInterests(['AI & Infra', 'DevTools', 'Fintech']);
    setTargetRoles(['Founding Engineer', 'Backend Engineer']);
    setPreferredLocations(['Bengaluru', 'Remote']);
    setTargetSectors(['AI & Infra', 'DevTools', 'Fintech']);
    setPreferredStages(['Seed', 'Series A']);
    setExtractError(null);
    setSaveError(null);
    setExtractionNote('Sample profile loaded. Edit any tag or rank founders directly.');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    const trimmedEmail = testEmail.trim();
    if (!trimmedEmail) {
      setSaveError('Enter your own test email address before ranking founders.');
      return;
    }

    setSaving(true);
    try {
      const { profile } = await saveProfile({
        id: 'default',
        name: name.trim(),
        test_email: trimmedEmail,
        education,
        past_companies: pastCompanies,
        skills,
        projects,
        interests,
        target_roles: targetRoles,
        preferred_locations: preferredLocations,
        target_sectors: targetSectors,
        preferred_stages: preferredStages,
        raw_resume_excerpt: resumeText.trim().slice(0, 14000),
      });
      onProfileSaved(profile);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E0] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E] mb-1.5">
            01 · CANDIDATE PROFILE
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111111]">
            Direct Outreach to Indian Founders
          </h1>
          <p className="text-sm text-[#5C5C57] mt-1">
            38 Indian founders. MX-verified domains. Grounded cold emails under 120 words.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-2 rounded-md border border-[#E5E5E0] bg-white hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] transition-colors cursor-pointer"
        >
          Load Sample Profile
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
                SOURCE CV
              </p>
              <h2 className="text-sm font-semibold text-[#111111] flex items-center gap-1.5 mt-0.5">
                <FileText className="h-3.5 w-3.5 text-[#5C5C57]" />
                Resume Input
              </h2>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handlePdfSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E5E5E0] bg-[#FAF9F6] hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload PDF
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#111111]">
                Resume text (max 5 MB PDF or plain text)
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#73736E]">
                {resumeText.trim().length} chars
              </span>
            </div>
            <textarea
              rows={10}
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Paste education, companies, projects, and technical stack..."
              className="w-full rounded-md border border-[#E5E5E0] bg-[#FAF9F6] px-3 py-2.5 text-xs font-mono leading-relaxed text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={extracting || resumeText.trim().length < 25}
              onClick={handleExtractText}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#111111] hover:bg-[#262624] text-xs font-medium text-white disabled:opacity-40 transition-colors cursor-pointer"
            >
              {extracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Parsing…
                </>
              ) : (
                'Parse Resume'
              )}
            </button>
          </div>

          {extractionNote ? (
            <div className="flex items-start gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs font-mono text-[#166534]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{extractionNote}</span>
            </div>
          ) : null}

          {extractError ? (
            <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{extractError}</span>
            </div>
          ) : null}
        </section>

        <section className="lg:col-span-7 rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-5">
          <div className="border-b border-[#E5E5E0] pb-3">
            <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
              TARGETING & SAFE SANDBOX
            </p>
            <h2 className="text-sm font-semibold text-[#111111] mt-0.5">
              Identity & Search Criteria
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#111111] mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                className="w-full rounded-md border border-[#E5E5E0] px-3 py-2 text-sm text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111111] mb-1.5">
                Your Test Inbox <span className="text-rose-600">*</span>
              </label>
              <input
                type="email"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-md border border-[#E5E5E0] px-3 py-2 text-sm font-mono text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#166534]">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              <strong>ColdProof Safe-Send Lock:</strong> Outbound tests deliver only to this inbox.
              Startup domains and founder patterns are blocked.
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111111] mb-2">
              <span className="font-mono text-[11px] text-[#73736E] mr-1.5">01</span>
              Target Roles
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TARGET_ROLES.map((role) => {
                const active = targetRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setTargetRoles(toggleArrayItem(targetRoles, role))}
                    className={`px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0] hover:border-[#B5B5AE] hover:text-[#111111]'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111111] mb-2">
              <span className="font-mono text-[11px] text-[#73736E] mr-1.5">02</span>
              Locations & Remote
            </label>
            <div className="flex flex-wrap gap-1.5">
              {INDIAN_CITIES.map((city) => {
                const active = preferredLocations.includes(city);
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() =>
                      setPreferredLocations(toggleArrayItem(preferredLocations, city))
                    }
                    className={`px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0] hover:border-[#B5B5AE] hover:text-[#111111]'
                    }`}
                  >
                    {city}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111111] mb-2">
              <span className="font-mono text-[11px] text-[#73736E] mr-1.5">03</span>
              Sectors
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STARTUP_SECTORS.map((sector) => {
                const active = targetSectors.includes(sector);
                return (
                  <button
                    key={sector}
                    type="button"
                    onClick={() => setTargetSectors(toggleArrayItem(targetSectors, sector))}
                    className={`px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0] hover:border-[#B5B5AE] hover:text-[#111111]'
                    }`}
                  >
                    {sector}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111111] mb-2">
              <span className="font-mono text-[11px] text-[#73736E] mr-1.5">04</span>
              Startup Stage
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STARTUP_STAGES.map((stage) => {
                const active = preferredStages.includes(stage);
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => setPreferredStages(toggleArrayItem(preferredStages, stage))}
                    className={`px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#FAF9F6] text-[#5C5C57] border-[#E5E5E0] hover:border-[#B5B5AE] hover:text-[#111111]'
                    }`}
                  >
                    {stage}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-lg border border-[#E5E5E0] bg-white p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E5E0] pb-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-[#73736E]">
              VERIFIED FACTS
            </p>
            <h2 className="text-sm font-semibold text-[#111111] mt-0.5">
              Extracted Background Tags
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#5C5C57]">
            {skills.length} skills · {education.length} edu · {projects.length} projects
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <TagEditor
            label="Education & Institutions"
            hint="alumni matching"
            placeholder="e.g. IIT Bombay, BITS Pilani"
            values={education}
            onChange={setEducation}
            tone="accent"
          />

          <TagEditor
            label="Past Companies"
            hint="employer overlap"
            placeholder="e.g. Razorpay, Freshworks"
            values={pastCompanies}
            onChange={setPastCompanies}
            tone="verified"
          />

          <TagEditor
            label="Technical Skills"
            placeholder="e.g. TypeScript, PostgreSQL, PyTorch"
            values={skills}
            onChange={setSkills}
            tone="neutral"
          />

          <TagEditor
            label="Sector Interests"
            placeholder="e.g. AI & Infra, DevTools"
            values={interests}
            onChange={setInterests}
            tone="accent"
          />
        </div>

        <TagEditor
          label="Key Projects"
          hint="proof-of-work lines"
          placeholder="e.g. Open-source TypeScript agent router with Postgres"
          values={projects}
          onChange={setProjects}
          tone="neutral"
        />

        {saveError ? (
          <div className="flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
            <span>{saveError}</span>
          </div>
        ) : null}

        <div className="flex items-center justify-end pt-3 border-t border-[#E5E5E0]">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-sm font-medium text-white disabled:opacity-45 transition-colors cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Ranking Founders…
              </>
            ) : (
              <>
                Rank Founders
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </section>
    </form>
  );
}
