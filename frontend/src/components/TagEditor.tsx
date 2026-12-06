import { useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';

interface TagEditorProps {
  label: string;
  hint?: string;
  placeholder: string;
  values: string[];
  onChange: (next: string[]) => void;
  tone?: 'neutral' | 'accent' | 'verified';
}

const TONE_CLASSES: Record<NonNullable<TagEditorProps['tone']>, string> = {
  neutral: 'bg-[#F4F3EF] text-[#111111] border-[#E5E5E0]',
  accent: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
  verified: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
};

export function TagEditor({
  label,
  hint,
  placeholder,
  values,
  onChange,
  tone = 'neutral',
}: TagEditorProps) {
  const [draft, setDraft] = useState('');

  function addItem() {
    const cleaned = draft.trim();
    if (!cleaned) return;
    const exists = values.some((item) => item.toLowerCase() === cleaned.toLowerCase());
    if (!exists) {
      onChange([...values, cleaned]);
    }
    setDraft('');
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      addItem();
    }
  }

  function removeItem(index: number) {
    onChange(values.filter((_, idx) => idx !== index));
  }

  return (
    <div>
      <div className="flex items-baseline justify-between mb-1.5">
        <label className="text-xs font-medium text-[#111111]">{label}</label>
        {hint ? <span className="text-[11px] font-mono text-[#73736E]">{hint}</span> : null}
      </div>

      <div className="flex flex-wrap gap-1.5 mb-2 min-h-[28px]">
        {values.length === 0 ? (
          <span className="text-xs text-[#73736E] py-0.5">None extracted</span>
        ) : (
          values.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className={`inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded border ${TONE_CLASSES[tone]}`}
            >
              <span className="max-w-[260px] truncate" title={item}>
                {item}
              </span>
              <button
                type="button"
                onClick={() => removeItem(idx)}
                aria-label={`Remove ${item}`}
                className="opacity-55 hover:opacity-100 transition-opacity cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))
        )}
      </div>

      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="flex-1 rounded-md border border-[#E5E5E0] bg-white px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#9C9C96] focus:outline-none focus:border-[#1D4ED8]"
        />
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E5E5E0] bg-[#FAF9F6] hover:bg-[#F4F3EF] text-xs font-medium text-[#111111] transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}
