# Short SYSTEM_PROMPT, guidance on demand (#1818)

## Why

A host that passes `SYSTEM_PROMPT` pays for every function family on every turn.

## Changes

- `src/core/guidanceTopics.ts`: the sentences, unchanged, by topic.
- `src/core/helpNote.ts`: the reply to the new optional `help` argument, for topics and for function names
  (agentcalc's `describeFunction`).
- `SYSTEM_PROMPT` keeps the basics, says how to ask for help, and lists the topics with
  the names of their main functions: without the names, models typed in a solved answer instead of calling `LINPROG`.
- A call with `help` and no workbook field answers without `data`, so MulmoClaude and MulmoTerminal draw no card; MulmoChat
  draws one for every reply and needs to skip these when it moves to this version. With a workbook, the
  guidance is added to the reply.
- A test caps the prompt's length, so later guidance goes to a topic.

## Checked before merge

- Each old sentence is in the prompt or in exactly one topic.
- The old and new prompts side by side on representative requests, through the real tool.
- `SYSTEM_PROMPT` is merged only on the owner's OK.

## Not done

- Splitting the tool, and shortening `TOOL_DEFINITION`.
