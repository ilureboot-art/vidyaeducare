import unittest
from practice_mapping import map_practice

class PracticeMappingTest(unittest.TestCase):
    def setUp(self):
        self.item=dict(question_id="synthetic-1",section_id="example",textbook_id="fixture",curriculum_version="v1",
                       stem="Synthetic privacy fixture",options=["a","b","c","d"],source_url="https://example.org/",
                       printed_page=1,pdf_page=2,access="FREE",category="PRACTICE",publication="DRAFT",
                       competitive=False,cash_reward=False,monthly_topper=False,scheduled=False)
        self.key=dict(question_id="synthetic-1",correct_index=2,explanation="Synthetic test explanation")
    def test_round_trip_isolation(self):
        mapped=map_practice(self.item,self.key)
        self.assertEqual(mapped,map_practice(self.item,self.key))
        self.assertEqual(mapped.student["id"],mapped.private_key["id"])
        self.assertNotIn("explanation",mapped.student)
        self.assertNotIn("correct_index",mapped.student)
        self.assertNotEqual(mapped.student["id"],map_practice({**self.item,"curriculum_version":"v2"},self.key).student["id"])
    def test_reject_invalid(self):
        for flag in ("competitive","scheduled","cash_reward","monthly_topper"):
            with self.assertRaises(ValueError):map_practice({**self.item,flag:True},self.key)
        for key in ({**self.key,"correct_index":True},{**self.key,"question_id":"another"}):
            with self.assertRaises(ValueError):map_practice(self.item,key)
