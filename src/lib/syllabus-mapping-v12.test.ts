import { describe, it, expect } from 'vitest';
import { syllabusAccess, syllabusCoverage, type SyllabusSubject } from './syllabus-mapping-v12';
const row: SyllabusSubject = {standard:4,medium:'MARATHI',subjectId:'sample',subjectKind:'OTHER',languageCode:null,textbookId:'sample-book',sourceUrl:'https://ebooks.ebalbharati.in/sample.pdf',academicYear:'2026-27',chapters:[{id:'sample-chapter',title:'Synthetic fixture',printedPage:1}],evidenceStatus:'VERIFIED'};
describe('syllabus mapping',()=>{
  it.each(['mr','hi'])('free language %s',languageCode=>expect(syllabusAccess({subjectKind:'LANGUAGE',languageCode})).toBe('FREE'));
  it.each(['en','sa',null])('paid language %s',languageCode=>expect(syllabusAccess({subjectKind:'LANGUAGE',languageCode})).toBe('PAID'));
  it('instructional language cannot make other subjects free',()=>expect(syllabusAccess({subjectKind:'OTHER',languageCode:'mr'})).toBe('PAID'));
  it('reports all 21 scopes without claiming completeness',()=>{const result=syllabusCoverage([]);expect(result).toHaveLength(21);expect(result.every(r=>r.completeness==='NOT_ESTABLISHED')).toBe(true);});
  it('counts verified fixture',()=>expect(syllabusCoverage([row])[0].verifiedTextbooks).toBe(1));
  it('does not count pending evidence as verified',()=>expect(syllabusCoverage([{...row,evidenceStatus:'PENDING'}])[0].verifiedTextbooks).toBe(0));
  it('rejects duplicate mapping',()=>expect(()=>syllabusCoverage([row,row])).toThrow());
  it('rejects unofficial source',()=>expect(()=>syllabusCoverage([{...row,sourceUrl:'https://example.com/book.pdf'}])).toThrow());
  it('rejects missing chapters',()=>expect(()=>syllabusCoverage([{...row,chapters:[]}])).toThrow());
  it('rejects invalid page',()=>expect(()=>syllabusCoverage([{...row,chapters:[{id:'c',title:'Fixture',printedPage:0}]}])).toThrow());
});
