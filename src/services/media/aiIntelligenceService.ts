import { GoogleGenAI, Type } from '@google/genai';

export interface MediaAiAdvisoryResult {
  aiAdvisoryOnly: true;
  summary: string;
  suggestedTopics: string[];
  languageCode: string;
  captionSuggestions: string[];
  sensitivityFlag: string | null;
  riskFlag: string | null;
}

export async function analyzeMediaAssetWithGemini(input: {
  assetId: string;
  title: string;
  description: string;
  mediaType: string;
  editorialClassification: string;
  isConfidentialEvidence: boolean;
  transcriptText?: string | null;
}): Promise<MediaAiAdvisoryResult> {
  if (input.isConfidentialEvidence) {
    throw new Error(
      'Confidential survivor evidence is strictly blocked from external AI processing.'
    );
  }

  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const prompt = `Analyze this civic transparency media item and return strictly advisory metadata.
NEVER claim to verify an unverified allegation as an official finding.
Title: ${input.title}
Media Type: ${input.mediaType}
Current Editorial Classification: ${input.editorialClassification}
Description: ${input.description}
Transcript Excerpt: ${(input.transcriptText || 'N/A').slice(0, 600)}

Provide:
- concise neutral summary (2 sentences max)
- 3-5 lowercase hashtag-ready topic tags
- ISO language code (e.g. en-ZA)
- 2 suggested accessible social/reel captions preserving verification disclaimers
- optional sensitivityFlag (if trauma/GBV themes exist) or null
- optional riskFlag (if defamation, unverified PII, or misinformation risk exists) or null`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          suggestedTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          languageCode: { type: Type.STRING },
          captionSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          sensitivityFlag: { type: Type.STRING },
          riskFlag: { type: Type.STRING },
        },
        required: ['summary', 'suggestedTopics', 'languageCode', 'captionSuggestions'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as Partial<MediaAiAdvisoryResult>;
  return {
    aiAdvisoryOnly: true,
    summary: String(parsed.summary || 'Advisory review summary pending.').slice(0, 600),
    suggestedTopics: Array.isArray(parsed.suggestedTopics)
      ? parsed.suggestedTopics.slice(0, 6).map((t) => String(t).slice(0, 40))
      : ['accountability'],
    languageCode: String(parsed.languageCode || 'en-ZA').slice(0, 16),
    captionSuggestions: Array.isArray(parsed.captionSuggestions)
      ? parsed.captionSuggestions.slice(0, 3).map((c) => String(c).slice(0, 220))
      : [],
    sensitivityFlag: parsed.sensitivityFlag ? String(parsed.sensitivityFlag).slice(0, 160) : null,
    riskFlag: parsed.riskFlag ? String(parsed.riskFlag).slice(0, 160) : null,
  };
}
