# RegLens

**Check a product journey or policy against the RBI's rules, step by step, with every point linked to the exact paragraph it comes from, and checked.**

**Live app:** https://reglens-app.vercel.app

<!-- Add a screenshot: save it as public/screenshot.png and keep the line below -->
![RegLens answering a question with verified citations](public/screenshot.png)

---

## The problem

Since November 2025 the RBI's rules for banks, NBFCs, co-operative banks and other regulated entities sit in about 240 Master Directions, one set per kind of entity: thousands of pages, amended several times a year. Before a product manager can launch a loan journey, someone has to work out which of those rules apply to each step and whether the flow meets them. That review takes days, and general-purpose chatbots answer confidently without saying where the answer came from, or invent it.

RegLens takes the journey as written (pasted, a PDF, or a picture of the flowchart), finds the requirements that govern each step across every Direction for that kind of entity, and shows where the flow conflicts with them and what it doesn't say enough about. Every point cites the paragraph it relies on, citations are checked in code, and it never calls a flow "compliant".

## What it does

| Feature | What the user gets |
| --- | --- |
| **Policy check** | Describe a journey, process or policy, upload a PDF, or upload an image of the flow. RegLens splits it into steps, finds the requirements for each step, and reports gaps ("the flow does something the rule forbids") and open questions ("the flow doesn't say whether…"), each with what to change, a quote from the rule and its paragraph. Export as a PDF report or a spreadsheet |
| **All RBI-regulated entities** | Commercial, small finance, payments, local area and regional rural banks; urban and rural co-operative banks; NBFCs (including HFCs, CICs and other types); All India Financial Institutions; asset reconstruction and credit information companies. Questions are answered from the Directions for the kind of entity they name; when they name none and the rule differs, the answer gives it per kind |
| **Ask the rules** | A short answer, the details, exceptions, and terms explained, with a citation on every rule |
| **Verified citations** | Every cited paragraph is checked against the source text in code; unverifiable citations are flagged, not hidden |
| **Claim checking** | A second AI pass checks that each cited paragraph actually supports the sentence citing it |
| **Follow-up questions** | "Who can they report to?" is understood in the context of the previous answer |
| **List questions** | "Which rules require a Board-approved policy?" searches every Direction, not just the top matches |
| **Stays current** | A weekly job checks the RBI website and proposes updates for review (see below) |
| **Audit log and feedback** | Every question, answer, citation check and thumbs-up/down is logged |

## How it works

```
Journey (text, PDF, or image read by Gemini)
  -> split into steps, each with a search in RBI vocabulary; work out which kind of entity runs it
  -> hybrid search per step, limited to the Directions for that kind of entity
  -> one AI pass checks every step against the retrieved paragraphs: gap / needs more detail / meets
       a gap only when the description shows the conflict; silence is "needs more detail", never a gap
  -> citations checked in code (paragraph exists in that Direction, quote appears in it); uncited points dropped

Question
  -> rewrite into RBI vocabulary ("pulled back" -> "repealed"), resolve follow-ups
  -> detect the kind of entity it names (SFB, UCB, NBFC ...) and search only those Directions
  -> hybrid search: BM25 keywords + vector embeddings, merged with Reciprocal Rank Fusion
       near-identical copies of a paragraph from other entities' Directions are merged into one
       list questions: best passage from every Direction
       cross-references ("as specified in paragraph 25") are followed and added
  -> answer generation with strict citation rules and a plain-English structure
  -> citation verification in code (right Direction AND the paragraph exists in the cited text)
  -> claim-support check (AI judge, per claim, against all the paragraphs it cites)
  -> streamed to the UI with progress steps, verified notes and support badges
```

- **Models:** Gemini 3.5 Flash writes answers and runs the policy assessment; Gemini 3.5 Flash-Lite does helper work (question rewriting, splitting journeys into steps, claim checks); `gemini-embedding-2` for search, stored at 768 of its 3,072 dimensions (the first 768 keep 95% of the same nearest neighbours, at a quarter of the size, which matters once every entity is indexed). Falls back between models automatically on rate limits.
- **Index:** Directions are split into chunks along chapter and paragraph boundaries (never across chapters), with footnotes attached to the paragraph they amend.
- **Stack:** Next.js 16 (App Router), TypeScript, Vercel, GitHub Actions. No vector database: the index ships with the app as two files.

## Keeping current: the weekly RBI sync

Every Monday a GitHub Action:

1. Reads the RBI Master Directions page and compares each Direction's date with the indexed version.
2. For anything newer, fetches the Direction's text and **diffs it line by line** against the current copy. Many "updates" on the RBI site are re-listings with identical text; those are recorded as verified and skipped.
3. If the text really changed (or new Directions were requested), re-embeds **only the changed documents** and opens a **pull request** listing the exact changed lines.
4. Nothing reaches the live site until a person reviews and merges the pull request.

The RBI's PDF server blocks automated downloads, so the sync reads each Direction's official web page on rbi.org.in instead (same text, cited by paragraph rather than page). It does not attempt to work around the RBI's bot protection.

## AI concepts demonstrated

| Concept | Where it shows up in RegLens |
| --- | --- |
| **Retrieval-augmented generation (RAG)** | Every answer and every policy-check finding is written only from retrieved RBI paragraphs; out-of-scope questions are refused instead of answered from the model's memory |
| **Hybrid search** | BM25 keyword search and vector search run side by side and are merged with Reciprocal Rank Fusion (`src/lib/search.ts`) |
| **Embeddings and dimension truncation** | `gemini-embedding-2` vectors stored at 768 of their 3,072 dimensions: a quarter of the size, 95% of the same nearest neighbours |
| **Structure-aware chunking** | Directions are split along chapter and paragraph boundaries (never across chapters), with footnotes attached to the paragraph they amend |
| **Query rewriting and conversation memory** | Plain-English questions are rewritten into RBI vocabulary before searching, and follow-ups are resolved against the previous answer |
| **Metadata filtering / routing** | The kind of entity a question or journey is about (SFB, UCB, NBFC...) is detected and search is limited to those Directions; list questions go to a separate exhaustive mode |
| **Multimodal input** | A journey can be pasted, uploaded as a PDF, or uploaded as a picture of a flowchart that Gemini reads |
| **Task decomposition** | The policy check splits a journey into steps and searches for the requirements of each step separately |
| **Hallucination controls** | Citations are verified in code (the paragraph exists in that Direction and the quote appears in it); a second AI pass checks each claim against the paragraph it cites (LLM-as-judge); uncited points are dropped |
| **Calibrated output** | The policy check separates "gap" (the description shows a conflict) from "needs more detail" (it is silent), and never calls a flow compliant |
| **Evaluation** | 45 questions and 27 test journeys, across NBFCs, banks, co-operative banks and other regulated entities, scored in code, not by an AI: answer accuracy, citation accuracy, claim support, refusals, false alarms; results published at /quality |
| **Reliability (LLMOps)** | A fallback chain across Gemini models on rate limits and errors, a query cache, per-visitor rate limiting, and an audit log of every question, answer, citation check and thumbs-up/down |
| **Keeping knowledge current** | A weekly GitHub Action diffs the RBI's pages line by line, re-embeds only what changed, and opens a pull request: a person reviews every change before it goes live |

## Quality: how accurate is it?

**Policy check.** 27 sample journeys (`data/eval/policy_flows.json`) for NBFCs, commercial banks, small finance banks, urban co-operative banks, regional rural banks, a payments bank, an All India Financial Institution and housing finance companies: 21 break RBI rules on purpose (55 planted breaks: money routed through a partner's pool account, no cooling-off period, an app reading contacts, calls outside permitted hours, penal interest, unsolicited cards, gold and housing loan LTV above the cap, a payments bank lending, data stored abroad, and more), and 6 are written to follow the rules they touch. Each planted break must be cited to that entity's own Direction (for example `RBI_UCB_CreditFacilities`), so a citation to another kind of entity's rule does not count. Scored in code: a planted break is caught only when the check reports it and cites the right Direction and paragraph; any gap on a rule-following journey is a false alarm. Run it with `npm run eval:policy`; results appear on [/quality](https://reglens-app.vercel.app/quality).

**Questions.** RegLens is tested on 45 questions (29 for NBFCs, 16 for banks, co-operative banks, payments banks, AIFIs, HFCs and CICs) with answers checked in code (not by an AI): direct questions, exceptions, list questions, questions the Directions don't cover, and trick questions.

| Last full run (Gemini 3.5 Flash-Lite) | Result |
| --- | --- |
| Questions passed | 28 of 29 |
| Answer accuracy | 100% |
| Citation accuracy | 95% (the one miss was a citation-parsing bug, since fixed) |
| Correct refusals on out-of-scope questions | 100% |
| Claims supported by their cited paragraph | 99% of 153 |
| Median answer time | 7.3 s |

Live results: [/quality](https://reglens-app.vercel.app/quality). Run it yourself with `npm run eval`.

The evaluation found and drove fixes for: list questions being routed to the wrong search mode, combined citations ("para 13 & 14") only being checked for the first paragraph, and the AI attaching RBI citations to its own plain-English definitions.

## Limitations

- Covers RBI Master Directions only (for the kinds of entity whose Directions have been fetched; see `npm run fetch-all`), not circulars, FAQs, or other regulators (SEBI, IRDAI) yet.
- The policy check only knows the rules in the Directions it retrieves for each step. "No gaps found" means exactly that, not that a journey is compliant.
- The test journeys and questions so far are NBFC ones; bank and co-operative bank tests come once those Directions are indexed.
- Directions updated through the sync come from the RBI web page, which does not include annexes (mostly forms).
- The test questions were written by the developer, not by compliance practitioners; real user questions are the next step.
- Runs on the free Gemini tier: the public demo is rate-limited (20 questions per visitor per hour).
- The audit log on the hosted demo is temporary (no database).
- **Information only, not legal advice.**

## Run it locally

```bash
git clone https://github.com/Amoghzzz/reglens.git
cd reglens
npm install
echo GEMINI_API_KEY=your_key_here > .env.local   # free key from https://aistudio.google.com
npm run dev                                      # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app |
| `npm run eval` | Run the 29-question evaluation (`-- --fresh` to start over, or list question IDs) |
| `npm run eval:policy` | Run the policy check test set (`-- --fresh`, or list journey IDs) |
| `npm run fetch-all` | Fetch every Master Direction on the RBI site that RegLens does not have yet, for every kind of entity (`-- --entity=SFB,UCB` for some). Then run `npm run ingest` |
| `npm run sync -- --dry-run` | Check the RBI site for changed or new Directions without changing anything |
| `npm run ingest -- --plan` | Show which documents would need (re-)embedding |
| `npm run ingest` | Chunk and embed documents in `docs/` and rebuild the search index |

## Project structure

```
src/app/            pages (/, /quality, /audit) and API routes (policy-check, ask, extract-text, updates...)
src/components/     the RegLens UI
src/lib/            policy check, entities, search, answering, citation and claim checks, evaluation, RBI sync helpers
scripts/            ingest.ts (index), sync.ts (RBI sync and fetch-all), eval.ts and eval-policy.ts (evaluations)
docs/               the Directions (PDFs, and .txt for ones fetched from the RBI web page)
data/               search index (chunks.json, vectors.bin), eval questions and results
.github/workflows/  weekly RBI sync
```

---

Built by **Amogh Chowdhary**, product manager. <!-- add your LinkedIn URL -->
