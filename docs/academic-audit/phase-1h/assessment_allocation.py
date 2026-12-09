"""Approved 2026–27 allocation for draft academic schedules."""
from collections import Counter

MONTHS = (6, 7, 8, 9, 10, 11, 12, 1, 2, 3)
TESTS = 20
QUESTIONS = 25

def allocate(chapter_ids, double_chapter_ids=()):
    """Allocate in canonical chapter order using explicit academic selections."""
    chapters = tuple(chapter_ids)
    doubles = tuple(double_chapter_ids)
    count = len(chapters)
    if not 10 <= count <= 40:
        raise ValueError("Exceptional chapter count requires an approved proposal")
    if any(not isinstance(chapter, str) or not chapter.strip() for chapter in chapters):
        raise ValueError("Expected nonempty stable chapter IDs")
    if len(set(chapters)) != count:
        raise ValueError("Duplicate chapter ID")
    expected_doubles = max(0, TESTS - count)
    if len(doubles) != expected_doubles or len(set(doubles)) != expected_doubles or not set(doubles) <= set(chapters):
        raise ValueError("Expected the exact number of distinct academic double-chapter selections")
    singles = min(count, 2 * TESTS - count)
    groups = [(chapter,) for chapter in chapters[:singles] for _ in range(1 + (chapter in doubles))]
    groups.extend(zip(chapters[singles::2], chapters[singles + 1::2]))
    return tuple(groups)

def validate(chapter_ids, double_chapter_ids, groups):
    """Check draft layout and reject omissions, unauthorized repeats and reordered pairs."""
    chapters = tuple(chapter_ids)
    doubles = tuple(double_chapter_ids)
    observed = tuple(tuple(group) for group in groups)
    if observed != allocate(chapters, doubles):
        raise ValueError("Draft groups differ from the approved canonical layout")
    occurrences = Counter(chapter for group in observed for chapter in group)
    if len(observed) != TESTS or occurrences != {chapter: 1 + (chapter in doubles) for chapter in chapters}:
        raise ValueError("Incorrect test count or chapter coverage")
    return TESTS * QUESTIONS

def validate_question_selections(groups, question_chapters, selections):
    """Validate a proposed schedule against a bank scoped to one language variant."""
    if len(groups) != TESTS or len(selections) != TESTS:
        raise ValueError("Expected 20 draft tests")
    seen = set()
    for group, ids in zip(groups, selections, strict=True):
        if len(ids) != QUESTIONS or len(set(ids)) != QUESTIONS or seen.intersection(ids):
            raise ValueError("Expected 25 unique IDs per test and no annual reuse")
        if {question_chapters.get(question_id) for question_id in ids} != set(group):
            raise ValueError("Selected questions must cover every assigned chapter exclusively")
        seen.update(ids)
    return len(seen)
