import unittest
from draft_selection import metrics, select

class SelectionTest(unittest.TestCase):
    def setUp(self):
        self.bank=[dict(question_id=f"Q{i:03d}",chapter_id="A" if i<40 else "B", textbook_id="BAL-test",
                        official_source="https://ebooks.ebalbharati.in/pdfs/test.pdf",printed_page=1,pdf_page=2,
                        publication_status="DRAFT",options=["a","b","c","d"],
                        text=("First kind" if i<25 else f"Another kind {'w'*(i+1)}"),
                        learning_outcome_id="common" if i<25 else f"outcome-{i}")
                   for i in range(80)]
        self.keys={r["question_id"]:dict(correct_index=0,answer="a") for r in self.bank}

    def test_diversity_and_determinism(self):
        ids=select(self.bank,self.keys,{"A":25})
        self.assertEqual(ids,select(reversed(self.bank),self.keys,{"A":25}))
        self.assertGreater(metrics([r for r in self.bank if r["question_id"] in ids])["learning_outcome_id"],1)

    def test_coverage_and_reservation(self):
        ids=select(self.bank,self.keys,{"A":13,"B":12}, {"Q000"})
        self.assertEqual((sum(int(q[1:])<40 for q in ids),len(set(ids))),(13,25))
        self.assertNotIn("Q000",ids)
        self.assertIsNone(select(self.bank[:40],self.keys,{"A":13,"B":12}))
        self.assertIsNone(select(self.bank,self.keys,{"A":25},ids+["Q000","Q001","Q002","Q003","Q004"]))
        double_bank=[dict(r,chapter_id="A") for r in self.bank[:50]]
        first=select(double_bank,self.keys,{"A":25})
        second=select(double_bank,self.keys,{"A":25},first)
        self.assertEqual(len(set(first+second)),50)

    def test_invalid_source_and_keys(self):
        self.assertIsNone(select(self.bank[:25],{**self.keys,"Q000":{"correct_index":1,"answer":"a"}},{"A":25}))
        self.assertIsNone(select([{**self.bank[0],"official_source":"https://test.org/pdfs/test.pdf"},*self.bank[1:25]],self.keys,{"A":25}))
        with self.assertRaises(ValueError): select(self.bank+[self.bank[0]],self.keys,{"A":25})
        with self.assertRaises(ValueError): select(self.bank,self.keys,{"A":25,"B":0})
