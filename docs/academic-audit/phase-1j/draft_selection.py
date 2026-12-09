"""Deterministic draft-only selection. Editorial scores are optional evidence."""
from collections import Counter
import re
from urllib.parse import urlparse

COVERAGE = ("learning_outcome_id", "common_concept_id", "subtopic_id", "topic_id",
            "question_construct", "cognitive_level", "difficulty")
WEIGHTS = (6, 5, 3, 2, 4, 3, 1)

def shape(text):
    return " ".join(re.findall(r"[^\W\d_]+|#", re.sub(r"\d+", "#", text.casefold())))

def eligible(item, key):
    options = item.get("options")
    index = key.get("correct_index")
    pages = (item.get("printed_page"), item.get("pdf_page"))
    url = urlparse(item.get("official_source") or "")
    return (isinstance(options, list) and len(options) == 4
            and all(isinstance(o, str) and o.strip() for o in options)
            and len({o.strip().casefold() for o in options}) == 4
            and type(index) is int and 0 <= index < 4
            and options[index] == key.get("answer")
            and all(type(page) is int and page > 0 for page in pages)
            and url.scheme == "https" and url.hostname == "ebooks.ebalbharati.in"
            and url.path == f"/pdfs/{str(item.get('textbook_id','')).removeprefix('BAL-')}.pdf"
            and item.get("publication_status") == "DRAFT")

def select(items, keys, quota, reserved=(), evidence=None):
    """Return 25 IDs or None if a chapter lacks eligible inventory."""
    if len(quota) not in (1, 2) or any(type(n) is not int or n <= 0 for n in quota.values()) or sum(quota.values()) != 25:
        raise ValueError("Expected a 25-question allocation across one or two chapters")
    reserved = set(reserved)
    evidence = evidence or {}
    pools = {chapter: [] for chapter in quota}
    seen = set()
    for item in items:
        qid = item["question_id"]
        if qid in seen:
            raise ValueError("Duplicate question ID in candidate inventory")
        seen.add(qid)
        chapter = item["chapter_id"]
        if qid not in reserved and chapter in pools and eligible(item, keys.get(qid, {})):
            pools[chapter].append((qid, item, shape(item.get("text", ""))))
    if any(len(pools[ch]) < n for ch, n in quota.items()):
        return None
    counts = {field: Counter() for field in COVERAGE}
    structures = Counter()
    selected = []
    def score(row):
        qid, item, structure = row
        diversity = sum(weight // (1 + counts[field][value]) for field, weight in zip(COVERAGE, WEIGHTS)
                        if (value := item.get(field)))
        review = evidence.get(qid, {})
        quality = sum(review.get(field) is True for field in
                      ("independent_answer", "verified_source", "alignment_candidate", "distractors_reviewed"))
        return -diversity - quality + 5 * structures[structure], qid
    for chapter, n in quota.items():
        pool = pools[chapter]
        for _ in range(n):
            row = min(pool, key=score)
            pool.remove(row)
            qid, item, structure = row
            selected.append(qid)
            structures[structure] += 1
            for field in COVERAGE:
                if value := item.get(field):
                    counts[field][value] += 1
    return selected

def metrics(items):
    return {**{field: len({item[field] for item in items if item.get(field)}) for field in COVERAGE},
            "difficulty_distribution": dict(Counter(item.get("difficulty") or "UNSPECIFIED" for item in items))}
