import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const CLARIFY_TIMEOUT_MS = 6500;

interface ClarifyRequestBody {
  text?: unknown;
  notes?: unknown;
  activeProjects?: unknown;
  projects?: unknown;
  frequentPlaces?: unknown;
}

const VALID_CONTEXTS = new Set([
  '@Calls',
  '@At Computer',
  '@Errands',
  '@At Office',
  '@At Home',
  '@Agendas',
  '@Read/Review',
  '@Anywhere',
]);

const VALID_BUCKETS = new Set([
  'two-min',
  'next-action',
  'calendar',
  'delegate',
  'someday',
  'reference',
  'tickler',
]);

const CLARIFY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    actionable: {
      type: 'boolean',
      description: 'Whether this item requires physical or mental execution.',
    },
    recommendedBucket: {
      type: 'string',
      enum: [
        'two-min',
        'next-action',
        'calendar',
        'delegate',
        'someday',
        'reference',
        'tickler',
      ],
      description: 'Best GTD bucket for this item.',
    },
    isMultiStepProject: {
      type: 'boolean',
      description: 'True if achieving the outcome requires more than one step.',
    },
    suggestedProjectTitle: {
      type: 'string',
      description: 'Concise project title if multi-step, otherwise empty string.',
    },
    suggestedProjectOutcome: {
      type: 'string',
      description: 'Desired done outcome if multi-step, otherwise empty string.',
    },
    projectSteps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 concrete steps if multi-step.',
    },
    suggestedTitle: {
      type: 'string',
      description:
        'Verb-first, concrete physical Next Action or clean Reference/Someday title.',
    },
    suggestedContext: {
      type: 'string',
      enum: [
        '@Calls',
        '@At Computer',
        '@Errands',
        '@At Office',
        '@At Home',
        '@Agendas',
        '@Read/Review',
        '@Anywhere',
      ],
    },
    timeMinutes: {
      type: 'integer',
      enum: [5, 15, 30, 60],
    },
    energy: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
    },
    priority: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
    },
    suggestedPerson: {
      type: 'string',
      description: 'Person or vendor if delegating or @Agendas, else empty string.',
    },
    suggestedLocation: {
      type: 'string',
      description: 'Store, place, or address if @Errands or Calendar, else empty string.',
    },
    suggestedTag: {
      type: 'string',
      description: 'Short A-Z Reference tag if non-actionable Reference, else empty.',
    },
    rationale: {
      type: 'string',
      description: 'Calm 1-sentence GTD rationale explaining the suggestion.',
    },
  },
  required: [
    'actionable',
    'recommendedBucket',
    'isMultiStepProject',
    'suggestedTitle',
    'suggestedContext',
    'timeMinutes',
    'energy',
    'priority',
    'rationale',
  ],
};

function sanitizeResponse(raw: Record<string, unknown>, fallbackText: string) {
  const bucket = VALID_BUCKETS.has(String(raw.recommendedBucket))
    ? String(raw.recommendedBucket)
    : 'next-action';
  const context = VALID_CONTEXTS.has(String(raw.suggestedContext))
    ? String(raw.suggestedContext)
    : '@At Computer';
  const rawMinutes = Number(raw.timeMinutes);
  const timeMinutes =
    rawMinutes === 5 || rawMinutes === 15 || rawMinutes === 30 || rawMinutes === 60
      ? rawMinutes
      : 15;
  const energy =
    raw.energy === 'low' || raw.energy === 'medium' || raw.energy === 'high'
      ? raw.energy
      : 'medium';
  const priority =
    raw.priority === 'high' || raw.priority === 'medium' || raw.priority === 'low'
      ? raw.priority
      : 'medium';

  const steps = Array.isArray(raw.projectSteps)
    ? raw.projectSteps
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    actionable: Boolean(
      raw.actionable ??
        (bucket !== 'someday' && bucket !== 'reference' && bucket !== 'tickler')
    ),
    recommendedBucket: bucket,
    isMultiStepProject: Boolean(raw.isMultiStepProject),
    suggestedProjectTitle: String(raw.suggestedProjectTitle || '').trim(),
    suggestedProjectOutcome: String(raw.suggestedProjectOutcome || '').trim(),
    projectSteps: steps,
    suggestedTitle: String(raw.suggestedTitle || fallbackText).trim() || fallbackText,
    suggestedContext: context,
    timeMinutes,
    energy,
    priority,
    suggestedPerson: String(raw.suggestedPerson || '').trim(),
    suggestedLocation: String(raw.suggestedLocation || '').trim(),
    suggestedTag: String(raw.suggestedTag || '').trim() || 'General',
    rationale:
      String(raw.rationale || '').trim() ||
      'Suggested using Getting Things Done physical-action clarity.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/clarify', async (req: Request, res: Response) => {
    const body = (req.body || {}) as ClarifyRequestBody;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!text) {
      res.status(400).json({ error: 'Provide an Inbox item text to clarify.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'AI Clarify Assist is unavailable because GEMINI_API_KEY is not configured.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const rawProjects = Array.isArray(body.activeProjects)
      ? body.activeProjects
      : Array.isArray(body.projects)
      ? body.projects
      : [];

    const activeProjects = rawProjects
      .slice(0, 20)
      .map((p) => {
        if (typeof p === 'string') return p.trim();
        if (p && typeof p === 'object' && 'title' in p) {
          return String((p as { title?: unknown }).title || '').trim();
        }
        return '';
      })
      .filter(Boolean);

    const frequentPlaces = Array.isArray(body.frequentPlaces)
      ? body.frequentPlaces
          .slice(0, 10)
          .map((p) => String(p || '').trim())
          .filter(Boolean)
      : [];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const promptParts = [
        `Inbox item: "${text.slice(0, 1000)}"`,
        notes ? `Additional notes: "${notes.slice(0, 1000)}"` : '',
        activeProjects.length > 0
          ? `User's active projects: ${activeProjects.join(', ')}`
          : '',
        frequentPlaces.length > 0
          ? `User's frequent @Errands places: ${frequentPlaces.join(', ')}`
          : '',
      ].filter(Boolean);

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are a calm, practical Getting Things Done (GTD) clarify assistant. Turn vague captured thoughts or voice transcripts into concrete, verb-first physical Next Actions, or cleanly identify non-actionable Reference, Someday/Maybe, or Tickler items. Keep suggestions concise, realistic, and respectful of the user’s autonomy.',
          input: promptParts.join('\n'),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CLARIFY_RESPONSE_SCHEMA,
          },
          store: false,
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('AI Clarify Assist request timed out.')),
            CLARIFY_TIMEOUT_MS
          );
        }),
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: 'AI Clarify Assist returned an empty response.',
        });
        return;
      }

      const parsed = JSON.parse(rawOutput) as Record<string, unknown>;
      res.json({ suggestion: sanitizeResponse(parsed, text) });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to generate GTD Clarify suggestion.';
      res.status(502).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: disableHmr ? false : { server: httpServer },
        hmr: disableHmr ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ClearMind GTD server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
