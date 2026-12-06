import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors.js';
import {
  extractProfileDeterministically,
  extractTextFromPdfBuffer,
} from './resumeParser.js';

// Builds a minimal single-page PDF buffer for parser tests.
function buildMinimalPdfBuffer(lines: string[]): Buffer {
  const escapedLines = lines
    .map((line, index) => {
      const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      const yOffset = index === 0 ? '0 0 Td' : '0 -16 Td';
      return `${yOffset} (${escaped}) Tj`;
    })
    .join('\n');

  const streamContent = `BT\n/F1 12 Tf\n72 720 Td\n${escapedLines}\nET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'ascii')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

describe('resumeParser', () => {
  it('rejects non-PDF files missing %PDF- magic header', async () => {
    await expect(extractTextFromPdfBuffer(Buffer.from('not a pdf file'))).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejects empty / scanned PDFs with an actionable 400 error', async () => {
    const emptyPdf = buildMinimalPdfBuffer([]);
    try {
      await extractTextFromPdfBuffer(emptyPdf);
      expect.fail('Expected empty PDF to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).message).toContain('paste your resume text');
    }
  });

  it('extracts selectable text from a valid PDF buffer', async () => {
    const pdf = buildMinimalPdfBuffer([
      'Aarav Mehta',
      'IIT Bombay B.Tech Computer Science',
      'Software Engineer at Razorpay',
      'Skills: TypeScript, Python, PostgreSQL, Kubernetes, LLM',
    ]);

    const text = await extractTextFromPdfBuffer(pdf);
    expect(text).toContain('Aarav Mehta');
    expect(text).toContain('IIT Bombay');
    expect(text).toContain('TypeScript');
  });

  it('deterministically extracts structured education, skills, projects, and interests', () => {
    const sample = `Aarav Mehta
Education
IIT Bombay - B.Tech Computer Science

Experience
Backend Engineer at Razorpay (2023-2025)

Projects
Built an open-source LLM agent gateway in TypeScript and FastAPI with Postgres caching.

Skills
TypeScript, Python, PostgreSQL, Kubernetes, React, LLM`;

    const extracted = extractProfileDeterministically(sample);
    expect(extracted.name).toBe('Aarav Mehta');
    expect(extracted.education).toContain('IIT Bombay');
    expect(extracted.past_companies).toContain('Razorpay');
    expect(extracted.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Python', 'PostgreSQL', 'Kubernetes', 'React', 'LLM'])
    );
    expect(extracted.projects.length).toBeGreaterThan(0);
    expect(extracted.interests).toContain('AI & Infra');
  });
});
