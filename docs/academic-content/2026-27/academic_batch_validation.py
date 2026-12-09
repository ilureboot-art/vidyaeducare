"""Offline validation for unpublished academic batches. Uses only the standard library."""
import re
import unicodedata
from collections import Counter, defaultdict
from itertools import combinations
from urllib.parse import urlsplit

REQUIRED = (
    'question_id','question_family_id','standard_id','parent_subject_id','textbook_id','chapter_id',
    'topic_id','subtopic_id','common_concept_id','learning_outcome_id','medium','academic_year',
    'curriculum_version','printed_page','pdf_page','official_source','text','cognitive_level',
)
MEDIA = {'MARATHI','ENGLISH','SEMI_ENGLISH'}

def normalize(text):
    return ' '.join(unicodedata.normalize('NFKC',text).casefold().split())

def mask(text):
    norm=re.sub(r'\d+(?:[.,:/]\d+)*',' # ',normalize(text))
    return tuple(re.findall(r'\w+|#',norm))

def ngrams(tokens):
    return set(zip(tokens,tokens[1:],tokens[2:]))

def validate(items, keys, source_spans, concept_pairs, minimum=50):
    """Fail closed for structural defects. Similarity is a review signal, not approval."""
    keys_by_id={k['question_id']:k for k in keys}
    if len(keys_by_id)!=len(keys):raise ValueError('Duplicate answer-key ID')
    seen=set();texts=set();chapter_items=defaultdict(list);families=defaultdict(list)
    for q in items:
        if any(field not in q or q[field] is None or q[field]=='' for field in REQUIRED):
            raise ValueError('Required metadata missing')
        qid=q['question_id'];key=keys_by_id.get(qid)
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,150}',qid) or qid in seen:raise ValueError('Invalid or duplicate question ID')
        seen.add(qid)
        if q['medium'] not in MEDIA or q.get('publication_status')!='DRAFT':raise ValueError('Invalid medium or draft status')
        if not isinstance(q['text'],str) or not q['text'].strip():raise ValueError('Blank stem')
        canonical=(q['medium'],normalize(q['text']))
        if canonical in texts:raise ValueError('Duplicate normalized stem')
        texts.add(canonical)
        options=q.get('options',[])
        if not isinstance(options,list) or len(options)!=4 or any(not isinstance(x,str) or not x.strip() for x in options):
            raise ValueError('Four nonblank options required')
        if len(set(map(normalize,options)))!=4:raise ValueError('Non-distinct options')
        if not key or type(key.get('correct_index')) is not int or not (0<=key['correct_index']<=3) or options[key['correct_index']]!=key.get('answer') or not str(key.get('explanation','')).strip():
            raise ValueError('Missing or inconsistent answer key')
        source=source_spans.get(q['chapter_id'])
        url=urlsplit(q['official_source'])
        if (not source or url.scheme!='https' or url.hostname!='ebooks.ebalbharati.in' or url.netloc!=url.hostname
            or url.path!=f"/pdfs/{q['textbook_id'].removeprefix('BAL-')}.pdf" or url.query or url.fragment
            or source['book']!=q['textbook_id'] or source['medium']!=q['medium']
            or q['academic_year']!=source['academic_year'] or q['curriculum_version']!=source['curriculum_version']
            or type(q['printed_page']) is not int or type(q['pdf_page']) is not int
            or not (source['start']<=q['printed_page']<=source['end'])
            or q['pdf_page']!=q['printed_page']+source['offset'] or q['pdf_page']>source['page_count']):
            raise ValueError('Source citation outside verified chapter or edition')
        if (q['chapter_id'],q['topic_id'],q['subtopic_id'],q['common_concept_id'],q['learning_outcome_id']) not in concept_pairs:
            raise ValueError('Unmapped concept or learning outcome')
        chapter_items[(q['chapter_id'],q['medium'])].append(q)
        families[q['question_family_id']].append(q)
    if seen!=set(keys_by_id):raise ValueError('Extra answer-key rows')
    for group in families.values():
        media={q['medium'] for q in group}
        if len(media)!=len(group) or len({(q['standard_id'],q['parent_subject_id'],q['common_concept_id']) for q in group})!=1:
            raise ValueError('Question family mismatch')
    metrics=[]
    for (chapter,medium), group in sorted(chapter_items.items()):
        frequencies=Counter(mask(q['text']) for q in group)
        fingerprints=[ngrams(mask(q['text'])) for q in group]
        similar=sum(1 for a,b in combinations(fingerprints,2) if a and b and len(a&b)/len(a|b)>=0.72)
        balance=[sum(keys_by_id[q['question_id']]['correct_index']==i for q in group) for i in range(4)]
        metrics.append(dict(chapter_id=chapter,medium=medium,active=len(group),coverage_complete=len(group)>=minimum,
            masked_flags=sum(n for n in frequencies.values() if n>1),semantic_proxy_pairs=similar,option_balance=balance,
            distinct_concepts=len({q['common_concept_id'] for q in group}),
            distinct_outcomes=len({q['learning_outcome_id'] for q in group}),
            academic_approval='PENDING'))
    return metrics
