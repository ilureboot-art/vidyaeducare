import { describe, expect, it } from 'vitest';
import { academicPerformanceReport } from './academic-performance-report-v12';

const result = (scheduledAt = '2026-06-01T00:00:00+05:30') => ({
 studentId: 'student-1', parentId: 'parent-1', standard: 4, access: 'PAID',
 medium: 'MARATHI', parentSubjectId: 'math', scheduledAt, score: 21, max: 25,
 responses: Array.from({length:25}, (_,i) => ({
 chapterId: 'chapter-1', topicId: 'topic-1', conceptId: 'concept-1',
 outcome: i < 21 ? 'correct' : i < 24 ? 'incorrect' : 'unanswered'
 }))
});

describe('academic performance report V12', () => {
 it('rejects cross-parent and cross-student records', () => {
  expect(() => academicPerformanceReport([result()], 'student-1', 'other', 2026)).toThrow('ownership');
  expect(() => academicPerformanceReport([result()], 'other', 'parent-1', 2026)).toThrow('ownership');
 });
 it('uses June through March in Asia/Kolkata', () => {
  const rows = ['2026-05-31T18:29:59Z','2026-05-31T18:30:00Z','2027-03-31T18:29:59Z','2027-03-31T18:30:00Z'].map(result);
  const report = academicPerformanceReport(rows,'student-1','parent-1',2026);
  expect(report.tests).toBe(2);
  expect(report.groups.find(g=>g.dimension==='annual')?.counts).toEqual({correct:42,incorrect:6,unanswered:2,total:50});
 });
 it('rejects inconsistent score and response evidence', () => {
  expect(() => academicPerformanceReport([{...result(),score:25}], 'student-1','parent-1',2026)).toThrow('Invalid result evidence');
  expect(() => academicPerformanceReport([{...result(),responses:[]}], 'student-1','parent-1',2026)).toThrow('Invalid result evidence');
 });
 it('does not expose raw responses or ownership identifiers', () => {
  const report = academicPerformanceReport([result()],'student-1','parent-1',2026);
  expect(report.groups.find(g=>g.dimension==='annual')?.percentage).toBe(84);
  expect(JSON.stringify(report)).not.toMatch(/student-1|parent-1|responses/);
 });
});
