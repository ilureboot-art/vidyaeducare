import { ACADEMIC_MEDIA, type AcademicMedium, type Access } from './academic-policy-v2';

export const SYLLABUS_STANDARDS = [4,5,6,7,8,9,10] as const;
export type SyllabusStandard = typeof SYLLABUS_STANDARDS[number];
export type SyllabusSubject = {
  standard: SyllabusStandard;
  medium: AcademicMedium;
  subjectId: string;
  subjectKind: 'LANGUAGE' | 'OTHER';
  languageCode: string | null;
  textbookId: string;
  sourceUrl: string;
  academicYear: string;
  chapters: readonly { id: string; title: string; printedPage: number }[];
  evidenceStatus: 'PENDING' | 'VERIFIED';
};
export function syllabusAccess(subject: Pick<SyllabusSubject,'subjectKind'|'languageCode'>): Access {
  return subject.subjectKind === 'LANGUAGE' && ['mr','hi'].includes(subject.languageCode ?? '') ? 'FREE' : 'PAID';
}
export function syllabusCoverage(rows: readonly SyllabusSubject[]) {
  const keys = new Set<string>();
  for (const row of rows) {
    if (!SYLLABUS_STANDARDS.includes(row.standard) || !ACADEMIC_MEDIA.includes(row.medium)) throw Error('Invalid scope');
    if (!row.subjectId.trim() || !row.textbookId.trim()) throw Error('Missing identifiers');
    const key = JSON.stringify([row.standard,row.medium,row.subjectId,row.textbookId]);
    if (keys.has(key)) throw Error('Duplicate textbook mapping');
    keys.add(key);
    if (row.evidenceStatus === 'VERIFIED') {
      const url = new URL(row.sourceUrl);
      if (url.protocol !== 'https:' || url.hostname !== 'ebooks.ebalbharati.in' || url.username || url.password) throw Error('Official source required');
      if (!row.chapters.length || new Set(row.chapters.map(c=>c.id)).size !== row.chapters.length ||
          row.chapters.some(c=>!c.id.trim() || !c.title.trim() || !Number.isInteger(c.printedPage) || c.printedPage < 1)) throw Error('Invalid chapter evidence');
    }
  }
  return SYLLABUS_STANDARDS.flatMap(standard=>ACADEMIC_MEDIA.map(medium=>{
    const matches=rows.filter(r=>r.standard===standard && r.medium===medium);
    return {standard,medium,textbooks:matches.length,verifiedTextbooks:matches.filter(r=>r.evidenceStatus==='VERIFIED').length, completeness:'NOT_ESTABLISHED' as const};
  }));
}
