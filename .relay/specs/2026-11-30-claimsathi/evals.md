# Evaluation plan

M1 synthetic cases: complete claim; messy abbreviations; ambiguous policy; duplicate/previously settled invoice; conflicting bill and receipt. Ground truth is separate from runtime fixtures. Measure exact extraction fields, correct expense normalization, policy identification, arithmetic, missing-document recall, abstention correctness, package validity and approval enforcement. Financial and approval invariants require 100% passing.

M2 five required cases from brief, including Hindi, English, Hinglish, image, PDF, SIE run logs, guard outcomes, messages and final JSON. Run baseline lexical/alias matching and SIE-enhanced embedding + reranking over identical cases. Report per-case scores, latency, model IDs and cost only when actually measured. Unavailable key/model means no live SIE claim and blocks SIE-compliance assertion. Any guard failure blocks outgoing agent text. Never tune against hidden expected answers.
