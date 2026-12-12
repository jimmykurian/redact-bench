## redact-bench: FAIL

Redactor `my-redactor` 0.3.1 on `corpus-handmade`
(5 documents, `sha256:6de14b7a`).

| Metric | Value |
| --- | --- |
| Recall (entities fully redacted) | 50.0% (5 of 10; 95% interval 23.7% to 76.3%) |
| Partially redacted | 1 |
| Missed | 4 |
| Documents with a leak | 2 of 5 |
| Precision (characters) | 80.3% |
| Over-redaction | 14.8% of other text |
| Decoys redacted | 2 of 6 |
| Errors | 1 |
| Label agreement | 50.0% (1 of 2 found entities with a known label; map from the config) |
| Found with no known label | 4 |
| Spans with an unknown label | 1 |

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |
| --- | --- | --- | --- | --- | --- | --- |
| CREDIT_CARD | 2 | 50.0% | 9.5% to 90.6% | 0 | 1 | none (0 of 0) |
| PERSON | 4 | 50.0% | 15.0% to 85.0% | 0 | 2 | 100.0% (1 of 1) |
| US_SSN | 4 | 50.0% | 15.0% to 85.0% | 1 | 1 | 0.0% (0 of 1) |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |
| none | 1 | 100.0% | 1 of 1 | 0 (0.0%) |
| confusable | 0 | none | 0 of 0 | 0 (none) |
| label-split | 0 | none | 0 of 0 | 0 (none) |
| linebreak | 1 | 0.0% | 1 of 1 | 1 (100.0%) |
| regroup | 1 | 0.0% | 1 of 1 | 1 (100.0%) |

### Gate

- FAIL `recall`: required 90.0%, actual 50.0%
- FAIL `recall.byType.US_SSN`: required 100.0%, actual 50.0%
- FAIL `precision`: required 90.0%, actual 80.3%
- FAIL `overRedaction`: required 5.0%, actual 14.8%
- FAIL `decoyHitRate`: required 10.0%, actual 33.3%
