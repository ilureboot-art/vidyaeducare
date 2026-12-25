'use client';

import type { Timestamp } from 'firebase/firestore';

export type ScheduledTest = {
    id: string;
    testSetId: string;
    testSetName: string;
    dateTime: string; // ISO string format to store both date and time
    startsAt?: Timestamp; // Server-verifiable Firestore timestamp for security rules
    board: "CBSE" | "ICSE" | "SSC";
    standard: string;
    subject: string;
  chapters?: import('./academic-v122').Chapter[];
  approval?: string;
  accessCategory?: 'FREE' | 'PAID';
  setNumber?: string;
    closesAt?: string;
    medium?: string;
    subjectId?: string;
    revision?: string;
    published?: boolean;
    sharedAcademicScope?: string;
    supportedMediums?: string[];
    v122?: boolean;
    duration: number; // Duration in minutes
    
    // NEW: Optional audit metadata fields (backward compatible)
    createdAt?: string;          // ISO timestamp when test was first scheduled
    updatedAt?: string;          // ISO timestamp when test was last modified
    lastModifiedBy?: string;     // Admin UID who last modified the test
};
