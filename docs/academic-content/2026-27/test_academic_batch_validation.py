import copy
import unittest
from academic_batch_validation import validate

class Tests(unittest.TestCase):
    def setUp(self):
        self.q=dict(question_id='Q1',question_family_id='F1',standard_id='MH-04',parent_subject_id='S',
            textbook_id='BAL-123',chapter_id='C',topic_id='T',subtopic_id='ST',common_concept_id='X',learning_outcome_id='L',
            medium='ENGLISH',academic_year='2026–27',curriculum_version='2026',printed_page=7,pdf_page=10,
            official_source='https://ebooks.ebalbharati.in/pdfs/123.pdf',text='Which option matches?',cognitive_level='APPLICATION',
            publication_status='DRAFT',options=['a','b','c','d'])
        self.k=dict(question_id='Q1',correct_index=1,answer='b',explanation='Synthetic fixture.')
        self.s={'C':dict(book='BAL-123',medium='ENGLISH',academic_year='2026–27',curriculum_version='2026',start=6,end=9,offset=3,page_count=14)}
        self.m={('C','T','ST','X','L')}
    def test_valid_and_underfilled(self):
        result=validate([self.q],[self.k],self.s,self.m)[0]
        self.assertFalse(result['coverage_complete'])
        self.assertEqual(result['option_balance'],[0,1,0,0])
    def test_invalid_key_and_options(self):
        for q,k in [(self.q,{**self.k,'answer':'c'}),({**self.q,'options':[' A ','a','c','d']},self.k)]:
            with self.subTest(q=q), self.assertRaises(ValueError):validate([q],[k],self.s,self.m)
    def test_cross_chapter_and_unknown_concept(self):
        for q in ({**self.q,'printed_page':15},{**self.q,'learning_outcome_id':'missing'},{**self.q,'official_source':'https://other.example/pdfs/123.pdf'}):
            with self.subTest(q=q), self.assertRaises(ValueError):validate([q],[self.k],self.s,self.m)
    def test_duplicate_normalized_or_duplicate_key(self):
        clone={**self.q,'question_id':'Q2','question_family_id':'F2','text':' WHICH option matches? '}
        with self.assertRaises(ValueError):validate([self.q,clone],[self.k,{**self.k,'question_id':'Q2'}],self.s,self.m)
        with self.assertRaises(ValueError):validate([self.q],[self.k,self.k],self.s,self.m)
    def test_screen_flags_but_keeps_legitimate_practice(self):
        first={**self.q,'text':'Convert 4 cm to metres.'}
        second={**first,'question_id':'Q2','question_family_id':'F2','text':'Convert 5 cm to metres.'}
        result=validate([first,second],[self.k,{**self.k,'question_id':'Q2'}],self.s,self.m)[0]
        self.assertEqual(result['masked_flags'],2)
        self.assertEqual(result['semantic_proxy_pairs'],1)
