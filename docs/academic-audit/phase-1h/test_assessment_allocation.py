import unittest
from collections import Counter

from assessment_allocation import allocate, validate, validate_question_selections

class AllocationTest(unittest.TestCase):
    def test_all_31_supported_counts(self):
        for count in range(10, 41):
            with self.subTest(count=count):
                chapters = [f"BAL-SYNTHETIC:CH:{i}" for i in range(1, count + 1)]
                doubles = chapters[-max(0, 20 - count):] if count < 20 else []
                groups = allocate(chapters, doubles)
                self.assertEqual(groups, allocate(chapters, reversed(doubles)))
                self.assertEqual(validate(chapters, doubles, groups), 500)
                self.assertEqual(len(groups), 20)
                self.assertEqual(sum(len(g) == 2 for g in groups), max(0, count - 20))
                self.assertEqual(Counter(x for g in groups for x in g),
                                 {chapter: 1 + (chapter in doubles) for chapter in chapters})
                if count >= 21:
                    self.assertEqual([x for g in groups for x in g], chapters)

    def test_invalid_counts_and_selections(self):
        for count in (0, 9, 41):
            with self.assertRaises(ValueError):
                allocate([str(i) for i in range(count)])
        chapters = [str(i) for i in range(19)]
        for invalid in ((), ("missing",), ("1", "1")):
            with self.assertRaises(ValueError):
                allocate(chapters, invalid)
        with self.assertRaises(ValueError):
            allocate(["duplicate"] * 20)
        with self.assertRaises(ValueError):
            allocate([""] + [str(i) for i in range(19)])

    def test_pair_coverage_and_distinct_annual_selections(self):
        chapters = [str(i) for i in range(40)]
        groups = allocate(chapters)
        rows = [[f"{slot}:{i}" for i in range(25)] for slot in range(20)]
        bank = {qid: groups[slot][i % 2] for slot, row in enumerate(rows) for i, qid in enumerate(row)}
        self.assertEqual(validate_question_selections(groups, bank, rows), 500)
        with self.assertRaises(ValueError):
            validate_question_selections(groups, {**bank, **dict.fromkeys(rows[0], groups[0][0])}, rows)
        rows[1][0] = rows[0][0]
        with self.assertRaises(ValueError):
            validate_question_selections(groups, bank, rows)
        with self.assertRaises(ValueError):
            validate(chapters, (), groups[::-1])
