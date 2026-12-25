import type { ReportCategory, ReportUrgency } from '../types/civic';

export interface ConversationTurnInput {
  id: string;
  sender: 'Contact' | 'You' | string;
  text: string;
  timestamp?: string;
}

export type ConversationalTacticAxis =
  | 'Authority Impersonation'
  | 'Manufactured Urgency & Secrecy'
  | 'Financial & Credential Harvesting'
  | 'Coercion & Extortion'
  | 'Off-Platform Migration';

export interface TurnRiskFlag {
  turnId: string;
  turnIndex: number;
  sender: string;
  axes: ConversationalTacticAxis[];
  matchedPhrases: string[];
  turnScore: number;
}

export type Stage1Severity = 'Clear' | 'Suspicious' | 'High Risk';

export interface Stage1OnDeviceResult {
  riskScore: number;
  severity: Stage1Severity;
  shouldEscalateToStage2: boolean;
  escalationReason: string;
  multiTurnEscalationDetected: boolean;
  axesTriggered: ConversationalTacticAxis[];
  turnFlags: TurnRiskFlag[];
  recommendedCategory: ReportCategory;
  recommendedUrgency: ReportUrgency;
  networkBytesTransmitted: 0;
  analyzedLocallyMs: number;
  scrubbedTranscript: string;
  redactionCounts: {
    phoneNumbers: number;
    saIdNumbers: number;
    emails: number;
    financialRefs: number;
  };
}

export interface ScamScenarioPreset {
  id: string;
  label: string;
  channel: string;
  summary: string;
  turns: ConversationTurnInput[];
}

interface RulePattern {
  axis: ConversationalTacticAxis;
  weight: number;
  label: string;
  regex: RegExp;
}

const STAGE1_RULES: RulePattern[] = [
  // Authority Impersonation
  {
    axis: 'Authority Impersonation',
    weight: 22,
    label: 'Law enforcement / agency claim',
    regex: /\b(saps|hawks|siu|public protector|ipid|npa|sars|home affairs|sheriff|high court|magistrate|detective|inspector|constable|colonel|case officer|investigator)\b/i,
  },
  {
    axis: 'Authority Impersonation',
    weight: 20,
    label: 'Official docket / warrant reference',
    regex: /\b(arrest warrant|cas number|ob number|docket release|tender clearance|audit clearance|compliance officer|fraud department|bank security desk)\b/i,
  },
  {
    axis: 'Authority Impersonation',
    weight: 18,
    label: 'Relief / NGO / shelter impersonation',
    regex: /\b(shelter coordinator|gbv relief fund|sassa grant officer|uif payout desk|legal aid registrar|safe-house allocation)\b/i,
  },

  // Manufactured Urgency & Secrecy
  {
    axis: 'Manufactured Urgency & Secrecy',
    weight: 18,
    label: 'Countdown / immediate ultimatum',
    regex: /\b(within \d+ (minutes?|hours?)|right now|immediately|today only|before 5pm|account will be frozen|warrant will be executed|last warning)\b/i,
  },
  {
    axis: 'Manufactured Urgency & Secrecy',
    weight: 22,
    label: 'Secrecy & isolation directive',
    regex: /\b(do not tell anyone|don'?t tell (anyone|your family|police)|strictly confidential|classified investigation|keep this between us|do not call the station)\b/i,
  },

  // Financial & Credential Harvesting
  {
    axis: 'Financial & Credential Harvesting',
    weight: 26,
    label: 'Fee / bail / instant transfer demand',
    regex: /\b(release fee|bail deposit|clearance fee|registration fee|processing fee|verification transfer|ewallet|cashsend|instant money|mukuru|crypto|bitcoin|usdt|1voucher|ott voucher)\b/i,
  },
  {
    axis: 'Financial & Credential Harvesting',
    weight: 28,
    label: 'Credential / OTP / PIN / ID harvesting',
    regex: /\b(one[- ]?time pin|otp|banking pin|cvv|card pin|remote access|anydesk|teamviewer|send (a )?photo of your id|id copy and bank statement)\b/i,
  },

  // Coercion & Extortion
  {
    axis: 'Coercion & Extortion',
    weight: 30,
    label: 'Extortion / blackmail / sextortion threat',
    regex: /\b(leak your (photos|pictures|videos|nudes)|send (more )?(photos|pictures|videos)|publish to your contacts|destroy your reputation|pay or else|i have your contacts)\b/i,
  },
  {
    axis: 'Coercion & Extortion',
    weight: 18,
    label: 'Quid-pro-quo / tender coercion',
    regex: /\b(kickback|facilitate the award|suppress the docket|withdraw the charge for|pay to cancel the complaint)\b/i,
  },

  // Off-Platform Migration
  {
    axis: 'Off-Platform Migration',
    weight: 14,
    label: 'Move conversation off monitored channel',
    regex: /\b(switch to (my private )?telegram|whatsapp me privately|delete this chat|message my personal number)\b/i,
  },
];

export const SCAM_SCENARIO_PRESETS: ScamScenarioPreset[] = [
  {
    id: 'saps-docket-impersonation',
    label: 'SAPS Docket Fee Scam',
    channel: 'WhatsApp Encrypted Chat',
    summary: 'Multi-turn authority impersonation escalating from fake investigation claim to eWallet release demand.',
    turns: [
      {
        id: 't-1',
        sender: 'Unknown (+27 82 555 0194)',
        timestamp: '09:12',
        text: 'Good morning, this is Detective Mkhize from SAPS Commercial Crime Desk regarding a fraud docket opened against your ID 8904125109084.',
      },
      {
        id: 't-2',
        sender: 'You',
        timestamp: '09:14',
        text: 'Wait what? I have never been contacted about any case. Which station is this?',
      },
      {
        id: 't-3',
        sender: 'Unknown (+27 82 555 0194)',
        timestamp: '09:15',
        text: 'Keep this strictly confidential and do not call the station or tell your family while our clearance check runs, otherwise the arrest warrant will be executed within 30 minutes.',
      },
      {
        id: 't-4',
        sender: 'Unknown (+27 82 555 0194)',
        timestamp: '09:17',
        text: 'To pause the warrant and verify your account, send the R1,500 docket release fee via eWallet and reply with your banking OTP immediately.',
      },
    ],
  },
  {
    id: 'gbv-shelter-fee',
    label: 'Fake GBV Relief Fee',
    channel: 'Telegram DM',
    summary: 'Fraudster impersonating a GBV safe-house coordinator asking for an upfront processing fee and private ID.',
    turns: [
      {
        id: 'g-1',
        sender: 'Relief Coordinator Desk',
        timestamp: '14:02',
        text: 'Hi sister, I saw your community post. I am a shelter coordinator managing emergency GBV relief fund grants in Gauteng.',
      },
      {
        id: 'g-2',
        sender: 'Relief Coordinator Desk',
        timestamp: '14:05',
        text: 'Switch to my private Telegram right now and do not tell anyone. Send a photo of your ID and a R350 registration fee via CashSend today only to unlock safe-house allocation.',
      },
    ],
  },
  {
    id: 'gcl-tender-bribe',
    label: 'GCL Tender Clearance Bribe',
    channel: 'Encrypted Messaging',
    summary: 'Corrupt solicitation offering municipal audit suppression and tender clearance for crypto transfer.',
    turns: [
      {
        id: 'c-1',
        sender: 'Procurement Liaison',
        timestamp: '11:20',
        text: 'Our compliance officer reviewed your municipal supplier application. We can fast-track tender clearance before 5pm.',
      },
      {
        id: 'c-2',
        sender: 'Procurement Liaison',
        timestamp: '11:23',
        text: 'Delete this chat after reading. Transfer the R4,000 clearance fee in USDT and we will also suppress the docket from the audit registry.',
      },
    ],
  },
  {
    id: 'benign-civic-help',
    label: 'Benign Civic Support Thread',
    channel: 'Community Helpdesk',
    summary: 'Legitimate South African legal-aid routing exchange cleared 100% locally with zero cloud egress.',
    turns: [
      {
        id: 'b-1',
        sender: 'Citizen Member',
        timestamp: '10:05',
        text: 'Can someone confirm the toll-free number for the national GBV Command Centre and where to get a protection order in Cape Town?',
      },
      {
        id: 'b-2',
        sender: 'Volunteer Caseworker',
        timestamp: '10:07',
        text: 'You can reach the GBV Command Centre on 0800 428 428 free of charge, or visit your nearest Magistrate Court Clerk for a free Domestic Violence Act protection order form. Never pay anyone for court or police forms.',
      },
    ],
  },
];

export function redactSensitivePii(rawText: string): {
  redacted: string;
  counts: Stage1OnDeviceResult['redactionCounts'];
} {
  let phoneNumbers = 0;
  let saIdNumbers = 0;
  let emails = 0;
  let financialRefs = 0;

  let out = String(rawText || '');

  // 13-digit South African ID numbers
  out = out.replace(/\b\d{13}\b/g, () => {
    saIdNumbers += 1;
    return '[REDACTED_SA_ID]';
  });

  // Email addresses
  out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, () => {
    emails += 1;
    return '[REDACTED_EMAIL]';
  });

  // South African & international phone numbers (skip well-known public hotlines like 0800 428 428 / 10111)
  out = out.replace(/(?:\+27|0)[\s-]?(?:\d[\s-]?){8,10}\d/g, (match) => {
    const compact = match.replace(/[\s-]/g, '');
    if (
      compact === '0800428428' ||
      compact === '0800150150' ||
      compact === '0663777844' ||
      compact === '0790856376'
    ) {
      return match;
    }
    phoneNumbers += 1;
    return '[REDACTED_PHONE]';
  });

  // Long bank card / account digits (10-16 digits) or explicit OTP digits
  out = out.replace(/\b(?:\d{4}[\s-]?){3,4}\b/g, () => {
    financialRefs += 1;
    return '[REDACTED_ACCOUNT]';
  });

  out = out.replace(/\b(otp|pin)\s*(?:is|:)?\s*\d{4,8}\b/gi, (_m, label: string) => {
    financialRefs += 1;
    return `${label}: [REDACTED_CODE]`;
  });

  return {
    redacted: out,
    counts: { phoneNumbers, saIdNumbers, emails, financialRefs },
  };
}

export function parseRawTranscriptToTurns(raw: string): ConversationTurnInput[] {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    // Support "[09:15] Sender: message" or "Sender: message"
    const stamped = line.match(/^\[?(\d{1,2}:\d{2})\]?\s*([^:]{1,40}):\s*(.+)$/);
    if (stamped) {
      return {
        id: `parsed-${idx + 1}`,
        timestamp: stamped[1],
        sender: stamped[2].trim(),
        text: stamped[3].trim(),
      };
    }
    const colon = line.match(/^([^:]{1,36}):\s*(.+)$/);
    if (colon && !/^https?$/i.test(colon[1])) {
      return {
        id: `parsed-${idx + 1}`,
        sender: colon[1].trim(),
        text: colon[2].trim(),
      };
    }
    return {
      id: `parsed-${idx + 1}`,
      sender: idx % 2 === 0 ? 'Contact' : 'You',
      text: line,
    };
  });
}

export function evaluateOnDeviceConversationRisk(
  turns: ConversationTurnInput[]
): Stage1OnDeviceResult {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cleanTurns = turns.filter((t) => t.text && t.text.trim().length > 0);

  const turnFlags: TurnRiskFlag[] = [];
  const allAxes = new Set<ConversationalTacticAxis>();
  let aggregateScore = 0;

  // Negation / educational warning check (e.g., "Never pay anyone for court or police forms")
  const educationalWarningRegex = /\b(never pay|never share your otp|free of charge|do not send money)\b/i;

  cleanTurns.forEach((turn, idx) => {
    const text = turn.text.trim();
    const isAdvisory = educationalWarningRegex.test(text);
    const turnAxes = new Set<ConversationalTacticAxis>();
    const matchedPhrases: string[] = [];
    let turnScore = 0;

    if (!isAdvisory) {
      for (const rule of STAGE1_RULES) {
        const match = text.match(rule.regex);
        if (match) {
          turnAxes.add(rule.axis);
          allAxes.add(rule.axis);
          matchedPhrases.push(`${rule.label} ("${match[0]}")`);
          turnScore += rule.weight;
        }
      }
    }

    if (turnScore > 0) {
      aggregateScore += Math.min(48, turnScore);
      turnFlags.push({
        turnId: turn.id,
        turnIndex: idx + 1,
        sender: turn.sender || `Turn ${idx + 1}`,
        axes: Array.from(turnAxes),
        matchedPhrases,
        turnScore: Math.min(100, turnScore),
      });
    }
  });

  // Detect multi-turn escalation (trust/authority earlier + secrecy/urgency/payment later)
  const hasEarlyImpersonationOrMigration = turnFlags.some(
    (f, i) =>
      i < cleanTurns.length &&
      (f.axes.includes('Authority Impersonation') || f.axes.includes('Off-Platform Migration'))
  );
  const hasLaterExtractionOrUrgency = turnFlags.some(
    (f) =>
      f.axes.includes('Financial & Credential Harvesting') ||
      f.axes.includes('Manufactured Urgency & Secrecy') ||
      f.axes.includes('Coercion & Extortion')
  );

  const multiTurnEscalationDetected =
    cleanTurns.length >= 2 &&
    turnFlags.length >= 2 &&
    hasEarlyImpersonationOrMigration &&
    hasLaterExtractionOrUrgency;

  if (multiTurnEscalationDetected) {
    aggregateScore += 18;
  }

  const riskScore = Math.min(100, aggregateScore);
  const axesTriggered = Array.from(allAxes);

  let severity: Stage1Severity = 'Clear';
  if (riskScore >= 55 || (axesTriggered.length >= 2 && riskScore >= 40)) {
    severity = 'High Risk';
  } else if (riskScore >= 25 || axesTriggered.length >= 2) {
    severity = 'Suspicious';
  }

  const shouldEscalateToStage2 = severity !== 'Clear';

  let escalationReason = 'No social-engineering cues detected; thread cleared locally with zero network egress.';
  if (severity === 'High Risk') {
    escalationReason = multiTurnEscalationDetected
      ? 'Multi-turn escalation detected (authority/trust setup followed by urgency or financial/OTP extraction). Escalate to Stage 2 Deep Context Audit.'
      : 'High-severity coercion or financial/credential harvesting detected. Stage 2 Deep Context Audit recommended.';
  } else if (severity === 'Suspicious') {
    escalationReason =
      'Suspicious conversational manipulation pattern flagged by Stage 1 local classifier. Opt-in Stage 2 context verification available.';
  }

  // Recommend Zero-Knowledge Intake classification
  const fullJoined = cleanTurns.map((t) => `[${t.sender}]: ${t.text}`).join('\n');
  let recommendedCategory: ReportCategory = 'Lawlessness & Misconduct';
  if (/\b(gbv|shelter|safe-house|leak your (photos|nudes)|domestic violence)\b/i.test(fullJoined)) {
    recommendedCategory = 'Gender-Based Violence (GBV)';
  } else if (/\b(tender|procurement|kickback|suppress the docket|bribe|audit clearance)\b/i.test(fullJoined)) {
    recommendedCategory = 'Government Corruption';
  }

  const recommendedUrgency: ReportUrgency =
    severity === 'High Risk' ? 'Immediate Safety Risk' : severity === 'Suspicious' ? 'High Priority' : 'Standard';

  const { redacted, counts } = redactSensitivePii(fullJoined);
  const finished = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    riskScore,
    severity,
    shouldEscalateToStage2,
    escalationReason,
    multiTurnEscalationDetected,
    axesTriggered,
    turnFlags,
    recommendedCategory,
    recommendedUrgency,
    networkBytesTransmitted: 0,
    analyzedLocallyMs: Math.max(0.2, Number((finished - started).toFixed(2))),
    scrubbedTranscript: redacted,
    redactionCounts: counts,
  };
}
