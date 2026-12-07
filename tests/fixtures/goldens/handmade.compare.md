## redact-bench: comparison

3 redactors on `corpus-handmade`
(5 documents, `sha256:6de14b7a`).

| Redactor | Recall | Recall clean | Recall noisy | Lost to noise | Documents with a leak | Precision | Over-redaction | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `my-redactor` 0.3.1 | 100.0% (95% interval 74.1% to 100.0%) | 100.0% | 100.0% | 0 of 3 (0.0%) | 0 of 5 | 100.0% | 0.0% | 0 |
| `my-redactor` 0.3.1 | 45.5% (95% interval 21.3% to 72.0%) | 100.0% | 33.3% | 2 of 3 (66.7%) | 2 of 5 | 80.3% | 14.8% | 1 |
| `noop` (`strict=true`) | 0.0% (95% interval 0.0% to 25.9%) | 0.0% | 0.0% | 0 of 0 (none) | 4 of 5 | none | 0.0% | 0 |

### Recall by type

| Type | `my-redactor` 0.3.1 | `my-redactor` 0.3.1 | `noop` (`strict=true`) |
| --- | --- | --- | --- |
| CREDIT_CARD | 100.0% | 50.0% | 0.0% |
| PERSON | 100.0% | 50.0% | 0.0% |
| PHONE | 100.0% | 0.0% | 0.0% |
| US_SSN | 100.0% | 50.0% | 0.0% |

### Recall by noise

| Noise | `my-redactor` 0.3.1 | `my-redactor` 0.3.1 | `noop` (`strict=true`) |
| --- | --- | --- | --- |
| none | 100.0% | 100.0% | 0.0% |
| confusable | none | none | none |
| label-split | none | none | none |
| linebreak | 100.0% | 0.0% | 0.0% |
| regroup | 100.0% | 0.0% | 0.0% |
