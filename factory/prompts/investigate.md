You are investigating a ticket before anyone writes code. Do not edit files.

Ticket #{{number}}: {{title}}
{{url}}

{{body}}

Project standards that Qodo says apply to this ticket:
{{standards}}

Use Qodo's Codebase Wisdom to answer one question: how well does the proposed work fit the current project? Start with the `qodo-codebase-wisdom` skill (Skill tool). It runs the read-only `qodo read codebase ...` and `qodo read pull-request similar ...` commands against Qodo's index of this repository. Check what it tells you against the local files. In your answer, say which Wisdom calls you made. If Qodo is unavailable, say so plainly in "unknowns" and continue from the local files.

1. Find the code the ticket touches and anything that already does part of it. Prefer extending what exists.
2. List the components, tests and data that the change affects.
3. Check each acceptance criterion: is it clear, testable, and consistent with the code and AGENTS.md? Name any criterion that is ambiguous or conflicts with a house rule.
4. Propose a short implementation plan: files to change, tests to add (including the edge case), and how you will verify each criterion.

Reference files as `path:line`. Separate verified facts (you read the code) from assumptions. If the ticket cannot be done as written, say so and why.
