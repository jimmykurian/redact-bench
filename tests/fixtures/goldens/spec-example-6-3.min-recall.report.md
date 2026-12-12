## redact-bench: FAIL

Redactor `my-redactor` 0.3.1 on `corpus-spec-example`
(1 document, `sha256:1d802c11`).

| Metric | Value |
| --- | --- |
| Recall (entities fully redacted) | 33.3% (1 of 3; 95% interval 6.2% to 79.2%) |
| Partially redacted | 1 |
| Missed | 1 |
| Documents with a leak | 1 of 1 |
| Precision (characters) | 60.0% |
| Over-redaction | 29.6% of other text |
| Decoys redacted | 1 of 2 |
| Errors | 0 |
| Label agreement | none (0 of 0 found entities with a known label; no map) |
| Found with no known label | 2 |
| Spans with an unknown label | 3 |

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |
| --- | --- | --- | --- | --- | --- | --- |
| CREDIT_CARD | 1 | 0.0% | 0.0% to 79.4% | 0 | 1 | none (0 of 0) |
| PERSON | 1 | 100.0% | 20.7% to 100.0% | 0 | 0 | none (0 of 0) |
| US_SSN | 1 | 0.0% | 0.0% to 79.4% | 1 | 0 | none (0 of 0) |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |
| none | 1 | 100.0% | 0 of 0 | 0 (none) |
| confusable | 0 | none | 0 of 0 | 0 (none) |
| label-split | 0 | none | 0 of 0 | 0 (none) |
| linebreak | 1 | 0.0% | 0 of 0 | 0 (none) |
| regroup | 1 | 0.0% | 0 of 0 | 0 (none) |

### Gate

- FAIL `recall`: required 50.0%, actual 33.3%
- FAIL `precision`: required 75.0%, actual 60.0%
