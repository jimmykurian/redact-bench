## redact-bench: FAIL

Redactor `my-redactor` 0.3.1 on `corpus-handmade`
(5 documents, `sha256:6de14b7a`).

| Metric | Value |
| --- | --- |
| Recall (entities fully redacted) | 45.5% (5 of 11; 95% interval 21.3% to 72.0%) |
| Partially redacted | 1 |
| Missed | 5 |
| Documents with a leak | 2 of 5 |
| Precision (characters) | 80.3% |
| Over-redaction | 14.8% of other text |
| Decoys redacted | 2 of 6 |
| Errors | 1 |
| Label agreement | none (0 of 0 found entities with a known label; no map) |
| Found with no known label | 6 |
| Spans with an unknown label | 3 |

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |
| --- | --- | --- | --- | --- | --- | --- |
| CREDIT_CARD | 2 | 50.0% | 9.5% to 90.6% | 0 | 1 | none (0 of 0) |
| PERSON | 4 | 50.0% | 15.0% to 85.0% | 0 | 2 | none (0 of 0) |
| PHONE | 1 | 0.0% | 0.0% to 79.4% | 0 | 1 | none (0 of 0) |
| US_SSN | 4 | 50.0% | 15.0% to 85.0% | 1 | 1 | none (0 of 0) |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |
| none | 1 | 100.0% | 1 of 1 | 0 (0.0%) |
| confusable | 0 | none | 0 of 0 | 0 (none) |
| label-split | 0 | none | 0 of 0 | 0 (none) |
| linebreak | 1 | 0.0% | 1 of 1 | 1 (100.0%) |
| regroup | 1 | 0.0% | 1 of 1 | 1 (100.0%) |

### Gate

- FAIL `errors`: required 0, actual 1
