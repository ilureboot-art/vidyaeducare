"""Proposed local mapping for supplementary practice, isolated from annual assessments."""
from hashlib import sha256
from typing import NamedTuple

class PracticeMapping(NamedTuple):
    student: dict
    private_key: dict

def map_practice(item, key):
    if (item["access"], item["category"], item["publication"]) != ("FREE", "PRACTICE", "DRAFT"):
        raise ValueError("Expected a FREE practice draft")
    if any(item[flag] is not False for flag in ("competitive", "cash_reward", "monthly_topper", "scheduled")):
        raise ValueError("Practice excludes competition, rewards and annual schedules")
    for field in ("question_id","section_id","textbook_id","curriculum_version","stem","source_url"):
        if not isinstance(item[field],str) or not item[field].strip():
            raise ValueError(f"Invalid practice source field {field}")
    options=item["options"]
    index=key["correct_index"]
    if (key["question_id"]!=item["question_id"] or type(index) is not int or not 0<=index<4
        or not isinstance(options,list) or len(options)!=4
        or any(not isinstance(o,str) or not o.strip() for o in options)
        or len({o.strip() for o in options})!=4 or not str(key["explanation"]).strip()):
        raise ValueError("Invalid practice options or answer key")
    if any(type(item[field]) is not int or item[field]<1 for field in ("printed_page","pdf_page")):
        raise ValueError("Expected source page references")
    item_id="practice_v1_"+sha256((item["curriculum_version"]+"\0"+item["question_id"]).encode()).hexdigest()
    student=dict(id=item_id, original_id=item["question_id"], section=item["section_id"], textbook=item["textbook_id"],
                 version=item["curriculum_version"], stem=item["stem"], options=list(options),
                 source_url=item["source_url"],printed_page=item["printed_page"],pdf_page=item["pdf_page"],
                 access="FREE",category="PRACTICE",status="DRAFT",
                 competitive=False,cash_reward=False,monthly_topper=False,scheduled=False)
    return PracticeMapping(student,dict(id=item_id,correct_index=index,explanation=key["explanation"]))
