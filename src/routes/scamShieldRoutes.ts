import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { evaluateOnDeviceConversationRisk, parseRawTranscriptToTurns } from '../utils/scamShieldLocal.ts';

export interface Stage2DeepAnalysisResult {
  manipulationAssessment:
    | 'Confirmed Social Engineering'
    | 'Deceptive Coercion'
    | 'Uncertain — Exercise Caution'
    | 'Benign Civic Dialogue';
  confidenceScore: number;
  tacticalPlaybook: string;
  psychologicalTriggers: Array<{
    trigger: string;
    turnReference: string;
    explanation: string;
  }>;
  protectiveActions: string[];
  recommendedIntakeCategory:
    | 'Gender-Based Violence (GBV)'
    | 'Government Corruption'
    | 'Lawlessness & Misconduct'
    | 'Public Service Neglect';
  analyzedAt: string;
  retentionMode: 'zero_server_retention';
}

function createServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function registerScamShieldRoutes(app: Express): void {
  // Stage 2 Opt-In Deep Conversational Context Audit (Interactions API with store: false)
  app.post('/api/scam-shield/analyze', async (req: Request, res: Response) => {
    const body = req.body || {};
    const scrubbedTranscript = String(body.scrubbedTranscript || '').trim();
    const channelContext = String(body.channelContext || 'Encrypted messaging DM').trim().slice(0, 120);

    if (scrubbedTranscript.length < 10 || scrubbedTranscript.length > 6000) {
      return res.status(400).json({
        error: 'Scrubbed conversation transcript must be between 10 and 6000 characters.',
      });
    }

    // Re-verify Stage 1 metrics deterministically on server side using already-redacted turns
    const turns = parseRawTranscriptToTurns(scrubbedTranscript);
    const stage1Summary = evaluateOnDeviceConversationRisk(turns);

    try {
      const ai = createServerGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction: `You are the Stage 2 Conversational Scam & Coercion Context Analyzer for South Africa's "GBV & GCL Transparency and Accountability" platform (inspired by GovTech Singapore & Google DeepMind's two-stage privacy-preserving scam defense architecture).
Analyze the PII-scrubbed multi-turn transcript for multi-message social engineering, government/SAPS/NGO impersonation, GBV shelter/relief fraud, sextortion/coercion, and municipal tender bribery.
Keep protectiveActions concrete for South Africa (e.g. verify SAPS CAS/OB numbers via 10111, never pay bail/docket release via eWallet/CashSend/crypto, never share banking OTP/PIN, GBV Command Centre 0800 428 428, SAFPS fraud helpline, Platform Reporting Line 066 377 7844).
Respond ONLY with valid JSON matching this exact structure:
{
  "manipulationAssessment": "Confirmed Social Engineering" | "Deceptive Coercion" | "Uncertain — Exercise Caution" | "Benign Civic Dialogue",
  "confidenceScore": integer between 0 and 100,
  "tacticalPlaybook": "concise 1-2 sentence explanation of the manipulation pattern",
  "psychologicalTriggers": [{ "trigger": "short label", "turnReference": "Turn #", "explanation": "short explanation" }],
  "protectiveActions": ["concrete South African protective step"],
  "recommendedIntakeCategory": "Gender-Based Violence (GBV)" | "Government Corruption" | "Lawlessness & Misconduct" | "Public Service Neglect"
}`,
        input: `Channel context: ${channelContext}
Stage 1 On-Device Flags: ${stage1Summary.axesTriggered.join(', ') || 'None'} (Local score ${stage1Summary.riskScore}/100, multi-turn escalation: ${stage1Summary.multiTurnEscalationDetected})

PII-Scrubbed Conversation Transcript:
${scrubbedTranscript}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
      });

      const rawOutput = (interaction.output_text || '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if (!rawOutput) {
        throw new Error('Model returned an empty analysis payload.');
      }

      const parsed = JSON.parse(rawOutput) as Record<string, unknown>;

      const allowedAssessments: Stage2DeepAnalysisResult['manipulationAssessment'][] = [
        'Confirmed Social Engineering',
        'Deceptive Coercion',
        'Uncertain — Exercise Caution',
        'Benign Civic Dialogue',
      ];
      const rawAssessment = String(parsed.manipulationAssessment || '').trim();
      const manipulationAssessment =
        allowedAssessments.find((item) => item.toLowerCase() === rawAssessment.toLowerCase()) ||
        (stage1Summary.severity === 'High Risk'
          ? 'Confirmed Social Engineering'
          : stage1Summary.severity === 'Suspicious'
            ? 'Uncertain — Exercise Caution'
            : 'Benign Civic Dialogue');

      const allowedCategories: Stage2DeepAnalysisResult['recommendedIntakeCategory'][] = [
        'Gender-Based Violence (GBV)',
        'Government Corruption',
        'Lawlessness & Misconduct',
        'Public Service Neglect',
      ];
      const rawCategory = String(parsed.recommendedIntakeCategory || '').trim();
      const recommendedIntakeCategory =
        allowedCategories.find((item) => item.toLowerCase() === rawCategory.toLowerCase()) ||
        stage1Summary.recommendedCategory;

      const numericScore = Number(parsed.confidenceScore ?? 0);
      const scaledScore =
        numericScore > 0 && numericScore <= 1 ? Math.round(numericScore * 100) : Math.round(numericScore);

      const rawTriggers = Array.isArray(parsed.psychologicalTriggers) ? parsed.psychologicalTriggers : [];
      const rawActions = Array.isArray(parsed.protectiveActions) ? parsed.protectiveActions : [];

      const analysis: Stage2DeepAnalysisResult = {
        manipulationAssessment,
        confidenceScore: Number.isFinite(scaledScore) ? Math.max(0, Math.min(100, scaledScore)) : 0,
        tacticalPlaybook: String(parsed.tacticalPlaybook || '').slice(0, 1200),
        psychologicalTriggers: rawTriggers.slice(0, 6).map((entry) => {
          const item = (entry || {}) as Record<string, unknown>;
          return {
            trigger: String(item.trigger || '').slice(0, 120),
            turnReference: String(item.turnReference || 'Thread').slice(0, 60),
            explanation: String(item.explanation || '').slice(0, 320),
          };
        }),
        protectiveActions: rawActions.slice(0, 6).map((a) => String(a).slice(0, 260)),
        recommendedIntakeCategory,
        analyzedAt: new Date().toISOString(),
        retentionMode: 'zero_server_retention',
      };

      return res.json({
        ok: true,
        analysis,
        stage1Audit: stage1Summary,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete Stage 2 context analysis.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      return res.status(status).json({ error: message });
    }
  });
}
