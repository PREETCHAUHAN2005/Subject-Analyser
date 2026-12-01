# Paper Atlas

Paper Atlas turns one subject’s past papers and course notes into a revision plan. Review extracted questions, see which topics recur, and open the page behind each answer. The application runs on your computer. It needs Node.js and a browser. The default study workflow works without an API key or a GPU.

## Open the Windows application

The **Verify Paper Atlas** build produces **Paper-Atlas-Windows-x64** as a downloadable artifact with Node.js included. Extract the complete ZIP, double-click **Start-Paper-Atlas.cmd** and open the local address printed in its window. A fresh installation opens the sample OOSD workspace. Your own files are saved under `%LOCALAPPDATA%\PaperAtlas`. The download is available under **Artifacts** on successful [build runs](https://github.com/PREETCHAUHAN2005/Subject-Analyser/actions/workflows/ci.yml).

## Run from source on Windows, macOS or Linux

Install **Node.js 24.12 or a later 24.x release**, then run these commands in the project directory.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:4173**. The sample OOSD subject contains original practice material. Select **New subject** for your own notes and past papers. The subject switcher lets you return to either workspace.

For the production build, run `npm run build` followed by `npm start`. Both modes use the same local database and upload directory. Press Ctrl+C to stop the server.

## Try it with your OOSD notes

1. Create **Object-Oriented System Design** with the course code **BCS-054**.
2. Select **Add materials → Course notes**, enter **Unit 1**, and import the notes PDF.
3. Open **Study desk** and ask **What is object identity?** Select a citation to inspect the quoted passage. **Original PDF** opens the physical page in your browser’s PDF viewer.
4. Import each past paper as **Past paper**. Supply its year when known. The same file can be renamed and uploaded again without changing counts.
5. In **Question review**, check the page, marks and topic against the paper. Give variants of the same topic a common label. Confirm accurate entries, add missed questions, and discard extraction errors.
6. Open **Revision priorities** and expand **Plan a revision session**. Choose 30 minutes, 1 hour, 2 hours or 3 hours. Your plan divides the available time among the leading topics and reserves a final closed-book recall block. Select a topic to study its question with citations.

Text-layer PDFs and UTF-8 text files are supported, up to 20 MB and 300 physical pages per file. In a text file, a form-feed character starts a new page. The source library flags pages with little readable text. For scans or diagram-only pages, open the original and enter a transcription in **Edit extracted text**. Pasted corrections update the search index. Paper questions can be corrected separately in **Question review**. For AKTU-style sections, the extractor recognizes numbered subparts and explicit per-question marks. Ambiguous multiplication layouts remain for manual review.

## How the ranking works

Each topic gets a score between 0 and 100.

```text
coverage = distinct uploaded papers with a reviewed question on the topic / uploaded papers
marks = average of the highest known mark for that topic in each paper with recorded marks
score = round(75 × coverage + 25 × marks / highest topic average)
```

A topic with no recorded marks earns zero marks points and retains its coverage points. An unreviewed paper contributes to the denominator, so finish reviewing uploads before comparing priorities. Repeating a question within one paper counts once for coverage. The score describes the evidence in this subject’s past papers. Use it to decide what to revisit first.

## Source-backed answers

SQLite FTS5 searches note passages within the selected subject. Paper Atlas then selects matching sentences and returns the note filename, physical page number and exact excerpt. Insufficient evidence is displayed explicitly. Changing a source or reviewed question invalidates saved answers. Opening a citation shows the original page text with the passage highlighted.

To use the optional hosted mode, copy `.env.example` to `.env`, set `OPENROUTER_API_KEY` and restart the server. On Windows PowerShell use `Copy-Item .env.example .env`. **Organize with Gemma** sends the question and the candidate excerpts to OpenRouter only when selected. The model chooses and orders existing excerpt IDs. The server supplies the actual words and page references, validates every ID and falls back to local retrieval on provider or quota errors. The configured model is [Gemma 4 26B A4B (free)](https://openrouter.ai/google/gemma-4-26b-a4b-it:free).

## Project layout

| Directory | Responsibility |
| --- | --- |
| `client/` | React and TypeScript dashboard, file import, question correction, ranking, study and source reader |
| `server/read-file.ts` | PDF.js and UTF-8 text extraction with physical page boundaries |
| `server/analysis.ts` | Numbered question parsing, topic suggestions, marks, rankings and passage matching |
| `server/storage.ts` | SQLite tables, FTS5 index, private content-addressed originals and transactional updates |
| `server/answers.ts` | Subject-scoped retrieval, answer caching and optional hosted excerpt selection |
| `server/app.ts` | Express HTTP routes, validation and original-file reads |
| `tests/` | API, extraction, evaluation and Chromium end-to-end tests |

Originals are kept under `data/uploads/` and records in `data/atlas.sqlite`. Stop the app and copy the entire `data/` directory to back up your work. `DATA_DIR` changes the storage location and `PORT` changes the port. The server binds to the loopback interface by default. This version is designed for a single user with a persistent disk.

## Verify the build

```sh
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

The automated evaluation covers ten original questions across OOSD and Database Systems. It checks every question’s wording, marks, recurrence count, answer passage and page reference. A separate, unseen synthetic paper for each subject compares the top two ranked topics with a frequency-only baseline. Both methods match one of the two held-out topics in each fixture. This small fixture set checks the implementation. Measuring usefulness for a real course requires holding out a genuine later paper before building the rankings.

Integration tests cover duplicate uploads, missing evidence, scan-only pages, file removal, cross-subject access, cache invalidation and persistence after a restart. Browser tests exercise creating a subject, importing PDFs, correcting a question, studying its answer and opening the cited page on desktop and navigating the workspace on mobile.
