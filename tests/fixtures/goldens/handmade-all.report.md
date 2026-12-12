## redact-bench: PASS

Redactor `my-redactor` 0.3.1 on `corpus-handmade`
(5 documents, `sha256:6de14b7a`).

| Metric | Value |
| --- | --- |
| Recall (entities fully redacted) | 100.0% (11 of 11; 95% interval 74.1% to 100.0%) |
| Partially redacted | 0 |
| Missed | 0 |
| Documents with a leak | 0 of 5 |
| Precision (characters) | 100.0% |
| Over-redaction | 0.0% of other text |
| Decoys redacted | 0 of 6 |
| Errors | 0 |
| Label agreement | none (0 of 0 found entities with a known label; no map) |
| Found with no known label | 11 |
| Spans with an unknown label | 0 |

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |
| --- | --- | --- | --- | --- | --- | --- |
| CREDIT_CARD | 2 | 100.0% | 34.2% to 100.0% | 0 | 0 | none (0 of 0) |
| PERSON | 4 | 100.0% | 51.0% to 100.0% | 0 | 0 | none (0 of 0) |
| PHONE | 1 | 100.0% | 20.7% to 100.0% | 0 | 0 | none (0 of 0) |
| US_SSN | 4 | 100.0% | 51.0% to 100.0% | 0 | 0 | none (0 of 0) |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |
| none | 1 | 100.0% | 1 of 1 | 0 (0.0%) |
| confusable | 0 | none | 0 of 0 | 0 (none) |
| label-split | 0 | none | 0 of 0 | 0 (none) |
| linebreak | 1 | 100.0% | 1 of 1 | 0 (0.0%) |
| regroup | 1 | 100.0% | 1 of 1 | 0 (0.0%) |

### Gate

- PASS: every check passed
