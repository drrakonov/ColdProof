import Groq from 'groq-sdk';
import type { z } from 'zod';
import { env, isGroqConfigured } from '../config/env.js';

let groqClient: Groq | null = null;

function getClient(): Groq | null {
  if (!isGroqConfigured()) {
    return null;
  }
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: env.GROQ_API_KEY.trim(),
      timeout: 15000,
      maxRetries: 1,
    });
  }
  return groqClient;
}

// Strip markdown code fences and parse the outermost JSON object from LLM output.
export function parseJsonObject(raw: string): unknown {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? stripped.slice(firstBrace, lastBrace + 1)
      : stripped;

  return JSON.parse(jsonSlice);
}

export interface GroqJsonResult<T> {
  data: T;
  model: string;
}

// Tries GROQ_MODEL then GROQ_FALLBACK_MODEL; returns null when unconfigured or on failure.
export async function completeGroqJson<TSchema extends z.ZodTypeAny>(options: {
  systemPrompt: string;
  userPrompt: string;
  schema: TSchema;
  maxCompletionTokens?: number;
  temperature?: number;
}): Promise<GroqJsonResult<z.output<TSchema>> | null> {
  const client = getClient();
  if (!client) {
    return null;
  }

  const models = Array.from(new Set([env.GROQ_MODEL, env.GROQ_FALLBACK_MODEL].filter(Boolean)));

  for (const model of models) {
    try {
      const supportsReasoningEffort = model.toLowerCase().includes('gpt-oss');
      const response = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
        temperature: options.temperature ?? 0.2,
        max_completion_tokens: options.maxCompletionTokens ?? 1800,
        ...(supportsReasoningEffort ? { reasoning_effort: 'low' as const } : {}),
        response_format: { type: 'json_object' },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        continue;
      }

      const parsedJson = parseJsonObject(content);
      const validated = options.schema.safeParse(parsedJson);
      if (validated.success) {
        return { data: validated.data, model };
      }
      console.warn(`[Groq:${model}] Schema validation mismatch:`, validated.error.flatten());
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[Groq:${model}] Request failed, trying fallback if available:`, message);
    }
  }

  return null;
}
