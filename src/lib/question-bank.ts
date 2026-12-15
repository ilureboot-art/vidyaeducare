
'use client';

export type Question = {
  id: string;
  text: { en: string; mr: string };
  options: { en: string[]; mr: string[] };
  correctAnswer: { en: string; mr: string };
};

export type TestSet = {
  id: string;
  name: string;
  board: "CBSE" | "ICSE" | "SSC";
  standard: string;
  subject: string;
  chapters?: import('./academic-v122').Chapter[];
  approval?: string;
  accessCategory?: 'FREE' | 'PAID';
  setNumber?: string;
  medium?: string;
  academicRevision?: string;
  questions: Question[];
};
