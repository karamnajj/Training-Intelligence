---
name: team
description: Run the six-agent team (product manager, architect, backend, frontend, QA, code reviewer) on a change to this app. Use for any feature, bug fix, or release.
---

The main session is the coordinator: it starts agents, passes on their ids, and settles disagreements. Agents live in `.claude/agents/`. If a role isn't available as an agent type, start a `general-purpose` agent and tell it to read its role file first.

## How agents talk

Each ticket in `tickets/` has a **Thread** at the bottom, the shared record. Agents append with `cat >>`, one entry each time: `**role → role:** message`. When the coordinator has given out agent ids, also use SendMessage for anything that blocks someone.

## Steps

1. **Ticket.** Product manager writes it. Done when every acceptance criterion can be checked by running something.
2. **Design.** Architect fills in the ticket's Design section. Done when every file to change has one owner and every function shared by backend and frontend has a written signature.
3. **Build, in parallel.** Backend and frontend work on their own files. QA writes checks from the acceptance criteria at the same time.
4. **Check, in parallel.** QA runs everything; code reviewer reads the full diff. Problems go to the owning developer through the Thread. Done when QA and the reviewer have each written `PASS` for the same state of the code.
5. **Release.** Coordinator verifies the result itself, then asks the owner to approve the push and deploy. After a deploy, QA checks the live site.

Skip a role with nothing to do, and say so in the Thread. After three failed rounds of step 4, stop and take the problem to the owner.
