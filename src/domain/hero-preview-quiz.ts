export interface HeroPreviewQuestion {
  id: string;
  discipline: string;
  prompt: string;
  options: [string, string, string];
  correctIndex: 0 | 1 | 2;
  rationale: string;
}

export const HERO_PREVIEW_QUESTIONS: readonly HeroPreviewQuestion[] = [
  {
    id: 'preview-adherence',
    discipline: 'Clinical Pharmacy',
    prompt: 'Which factor matters most when assessing a patient’s medication adherence?',
    options: [
      'Prescription length alone',
      'Patient understanding and practical barriers',
      'Brand name recognition',
    ],
    correctIndex: 1,
    rationale: 'Addressing understanding and daily barriers improves sustained adherence far more than regimen length.',
  },
  {
    id: 'preview-warfarin',
    discipline: 'Pharmacology',
    prompt: 'Why should patients taking warfarin keep daily vitamin K intake consistent?',
    options: [
      'Sudden shifts can move INR outside the therapeutic range',
      'Vitamin K permanently blocks warfarin absorption',
      'Warfarin is inactive unless taken with leafy greens',
    ],
    correctIndex: 0,
    rationale: 'Consistent vitamin K intake keeps anticoagulation stable and helps avoid bleeding or clotting risk.',
  },
  {
    id: 'preview-reconciliation',
    discipline: 'Patient Safety',
    prompt: 'What is the primary goal of medication reconciliation during care transitions?',
    options: [
      'Swapping generic therapies for branded alternatives',
      'Identifying and resolving unintentional regimen discrepancies',
      'Reducing the total number of pharmacy visits',
    ],
    correctIndex: 1,
    rationale: 'Reconciling accurate medication lists prevents omissions, duplications, and dosing errors.',
  },
  {
    id: 'preview-stewardship',
    discipline: 'Antimicrobial Stewardship',
    prompt: 'Which prescribing principle best supports antimicrobial stewardship?',
    options: [
      'Use the narrowest effective spectrum for the shortest evidence-based duration',
      'Continue broad-spectrum empiric therapy for the full course',
      'Extend treatment until all laboratory values return to baseline',
    ],
    correctIndex: 0,
    rationale: 'Targeted therapy and evidence-based duration treat infection effectively while limiting resistance.',
  },
  {
    id: 'preview-pharmacovigilance',
    discipline: 'Pharmacovigilance',
    prompt: 'When a patient reports an unexpected severe drug reaction, what comes first?',
    options: [
      'Wait for a repeat episode before documenting',
      'Assess immediate clinical safety, then escalate and report',
      'Advise doubling the next dose to build tolerance',
    ],
    correctIndex: 1,
    rationale: 'Immediate patient safety comes first, followed by clinical escalation and safety reporting.',
  },
  {
    id: 'preview-inhaler',
    discipline: 'Patient Counseling',
    prompt: 'What counseling step helps prevent oral thrush with an inhaled corticosteroid?',
    options: [
      'Rinse and spit with water after each dose',
      'Use the inhaler only immediately before meals',
      'Store the inhaler canister in the refrigerator',
    ],
    correctIndex: 0,
    rationale: 'Rinsing and spitting clears residual corticosteroid from the mouth and lowers candidiasis risk.',
  },
];

export const HERO_PREVIEW_ROUND_SIZE = 3;
export const HERO_PREVIEW_QUESTION_SECONDS = 15;
export const HERO_PREVIEW_ADVANCE_SECONDS = 3;

export function selectPreviewRound(roundIndex: number, count = HERO_PREVIEW_ROUND_SIZE): HeroPreviewQuestion[] {
  const total = HERO_PREVIEW_QUESTIONS.length;
  if (total === 0 || count <= 0) return [];
  const safeCount = Math.min(count, total);
  const start = ((roundIndex % total) * safeCount) % total;
  const selected: HeroPreviewQuestion[] = [];
  for (let offset = 0; offset < safeCount; offset += 1) {
    selected.push(HERO_PREVIEW_QUESTIONS[(start + offset) % total]);
  }
  return selected;
}

export function getPreviewSummaryMessage(correctCount: number, totalCount: number): string {
  if (totalCount <= 0) return 'Explore structured lessons or check back as new live challenges open.';
  const ratio = correctCount / totalCount;
  if (ratio === 1) {
    return 'Clean sweep. Imagine putting that speed and accuracy on a verified live leaderboard.';
  }
  if (ratio >= 0.5) {
    return 'Solid warm-up. Sharpen your recall in the Learn library before the next live sitting.';
  }
  return 'Great first run. Use the Learn library to review key concepts before competition day.';
}
