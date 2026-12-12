# Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

# A complete redact-bench redactor: it reads one JSON message per line on stdin and
# answers on stdout. Try it with:
#   redact-bench bench --corpus <corpus> -- python3 examples/python-regex/redactor.py
import io
import json
import re
import sys

PATTERNS = [
    ("EMAIL", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("US_SSN", re.compile(r"[0-9]{3}-[0-9]{2}-[0-9]{4}")),
    ("PHONE", re.compile(r"\([0-9]{3}\) [0-9]{3}-[0-9]{4}")),
]

# The protocol is UTF-8 with LF, whatever the platform's defaults are.
stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8", newline="\n")
stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", newline="\n")


def send(message):
    stdout.write(json.dumps(message) + "\n")
    stdout.flush()


for line in stdin:
    message = json.loads(line)
    if message["type"] == "hello":
        # Python strings count in code points, so that is the unit to declare.
        send({"type": "ready", "protocol": 1, "name": "python-regex", "version": "1.0.0", "offsets": "codepoint"})
    elif message["type"] == "redact":
        spans = [
            {"start": match.start(), "end": match.end(), "label": label}
            for label, pattern in PATTERNS
            for match in pattern.finditer(message["text"])
        ]
        send({"type": "result", "id": message["id"], "spans": spans})
    elif message["type"] == "bye":
        break
