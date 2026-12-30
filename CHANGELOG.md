# Changelog

All notable changes to Kinu are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The version that matters to a user is `packages/cli/package.json`. It is what
`kinu --version`, `kinu doctor` and the served `kinu-version.json`
report. `scripts/build-cli-dist.sh` appends `+<sha>` build metadata at
deploy time, so an installed CLI reads `0.2.0+abc1234`; the changelog tracks the
`0.2.0` part.

## [Unreleased]

### Added

- **One theme, everywhere.** Pick Violet, Graphite or Warm in Settings, or in the phone app's Look page, and the site, the app, the terminal and your computer's desktop all wear it; a running desktop changes at its next start. Until you pick, you see the default the deployment's admin chose in Control, Look. In the terminal, `/theme` can still hold a theme of its own, and Account theme there goes back to following your account.
- **An agent can see what waits on you and be woken when you have answered.** Its programs read `agent.waitingOnOwner()`: parked commands and file writes, plans, proposed workspaces, device consents and open questions, each with when it was asked and by which agent. `agent.wakeWhenOwnerDone()` arms one wake, for everything it waits on or for one item's key, and it arrives once as an event in that agent's chat when you have handled it, after a restart too. The workspace's agent reads everything; a hired agent reads only its own asks. Account-memory proposals are not listed, because the workspace is never told when they are decided.
- **One hard public-benchmark task covers the complete release journey.** `true-myth-combinators` keeps DeepSWE v1.1's held-out library verifier and extends the same workspace to seven turns: subagents and a task board, two live report slates, a reusable crafted calculator, workspace and computer previews, independent review branches, current npm provenance, a byte-checked archive handoff and corrected private facts recalled in a new conversation. Every added check rejects a planted defect before its corrected fixture passes.
- **A full chess build joins the evals.** Three turns ask for a rules engine, PGN import and export, and draw detection. Public slate calls compare legal moves, positions and status with chess.js on hard positions, standard perft cases and seeded games; a fresh connection after eviction must see the same game.
- **You choose the computer's size.** User settings, Computer sets the default for every workspace, and a workspace's Environment card chooses its own and applies it at once: Small (1 vCPU, 4 GiB), Medium (2 vCPU, 8 GiB, the default) or Large (4 vCPU, 12 GiB). A running computer restarts at the new size; files stay, supervised servers and exposed ports come back, and a running command ends. The agent does the same with `sandbox.resize(size)`.
- **A CLI workspace in a directory can read its own state and reach the rest of the machine.** The agent reads its memory, SOUL.md and scaffold at `/agent`, read-only; before, only the memory tool reached them. The `file` tool now reaches an absolute path outside the directory under the same approval policy as the shell, where it was refused before: a delete asks you first, as `rm -rf` would. A workspace opened without a directory is no longer told it is rooted in one.
- **The terminal asks the commands parked for your approval.** A command the agent could not run without you (a background turn, a hire) is parked, not run. Between turns, with an empty composer, the TUI and the line-mode chat ask each one in the prompt a live approval uses, with the web's answers: approve, always allow, deny, or later (`l`), which holds them until a turn starts or ends. Cloud chats ask them too. A file write is approved in the web app, where its bytes show.
- **Several accounts per provider.** `kinu provider connect anthropic work` adds an account named `work` beside the provider's first one, `main`, in your Kinu account or with `--local` on this machine; Codex accounts stay on the machine that signs them in. `kinu provider default anthropic work` picks the account a model runs on when it names none, and `kinu provider disconnect anthropic work` removes one. A model names its account as `anthropic@work/<model>`, so a tier or its fallback chain can run one model on two accounts. Inside a chain, an account that hits its rate limit hands the turn to the next entry at once, and the switch says so; a lone model still waits the limit out. `/accounts use anthropic work` gives a workspace its own account, and the model picker asks which account when a provider has several. On the web, the providers settings list each account, take an account name when you add a key, and pick each provider's default account; the workspace and tier model pickers ask which account when a provider has several, and a tier's fallback chain can run one model on each account.
- **`/stats`: usage per account.** Every model call now records the provider account that paid for it and the quota the provider reported with the answer (Anthropic, OpenAI and ChatGPT-plan windows). `/stats` in the TUI and the web's Usage settings count every workspace you hold (on this machine and, signed in, in the cloud) per account: calls, tokens and API-equivalent cost, with the quota left and when it resets, and they name any workspace they could not read. Each OpenRouter key also shows the credit it has left, read live from OpenRouter. `kinu spend` and the web Activity panel show the same per workspace.
- **Claude Pro and Max subscriptions sign in to Kinu.** `kinu provider connect claude` opens Claude's sign-in in your browser and keeps the login on this machine; `kinu provider connect claude work` adds a second account. Kinu sends each request as Claude Code's CLI does (after oh-my-pi), refreshes the login before it expires, and names the fix when Claude refuses it. When Anthropic asks for a newer Claude Code, the call is retried once at that version. This replaces running the `claude` command: Claude Code need not be installed, and `claude logout` no longer disconnects Kinu (`kinu provider disconnect claude` does).

### Fixed

- **Tables and code read on the terminal's light themes.** A table's text was white on a light page, and the brackets in a code block were too dim to see.
- **No more false "sandbox lifecycle failure" cards.** When a workspace's object restarted while its computer kept running, the scheduled checkpoint read the computer as never restored, refused to save it, and posted a System card in every such workspace (#117). Every checkpoint now takes up the running computer first, as a manual checkpoint already did, and a stop that lands while it does so leaves the computer stopped.
- **A follow-up that becomes the next turn raises no notice.** A message sent just as a turn ended ran as the next turn, which is right, and left "That turn had already finished, so this went as a new message." under the reply (#118). That line is gone; a send that fails or is stopped still says so.
- **On a Mac, a file the agent writes, removes or creates stays in the folders you shared.** A command could swap a folder on the path for a link just before the daemon changed a file, and the change landed outside your shared folders; a recursive mkdir could do it without any tight timing (#63). The daemon now holds each folder of the path open and acts inside it, as it already did on Linux.
- **Flaky suites fixed at their causes.** File reruns keep their platform modules (#67), a restarted test workspace no longer waits on another workspace's job (#114), the chat paging, scroll and panel checks wait for what they assert (#115, #116, #82), test browsers keep their temporary files in their own folder, the CLI suites end every child process they start (#111), and a Workers AI suite without its token stops at once and names it (#66).
- **Web search works from the deployment again.** The `web` tool's search scraped DuckDuckGo's HTML page, which from Cloudflare's network now answers a bot challenge or times out after about 20 seconds: from Workers in six regions it returned results to 3 of 72 queries. Search now runs on Cloudflare's Web Search API, on Ceramic.ai's index, through the deployment's AI binding, and the CLI reaches the same search through your signed-in account. A connected Tavily key still comes first. A deployment pays for its searches from its AI Gateway credits ($0.25 per 1,000); with none, search says it is not available rather than answering nothing.
- **A model-settings edit leaves unrelated idle workspaces asleep.** A workspace publishes whether a parked refusal or an agent's owed work waits on settings, and updates that obligation on real held-work transitions. Its overview reads reported run headers and current preparation state, without opening an agent just to report the change. Account credential and profile edits notify only those workspaces, plus working or unreported ones for safety. The current overview requires its settings obligation, shares and nullable slate visibility; previous shapes are rejected and the release resets storage. Known quiet workspaces pick up the new settings on their next use instead of waking for another workspace's work.
- **Eval reviews use the model's highest reasoning effort.** Reviewer and diagnosis workspaces select their own maximum-effort tier. The product catalog clamps that request to the model's supported levels without changing the account's default tier.
- **Process readers use one Linux stat parser.** Runner cleanup, ownership checks, cost sampling, device terminals and standalone command supervisors share command-name handling and the vanished-process race contract. Required identity reads still fail when the process is gone.
- **Workerd's Workers AI calls reach the real binding.** Wrangler's remote proxy uses the configured Cloudflare account and Armada's credential, retaining request headers and cancellation. Fixed rating, title and sleep-time replies are removed.

- **Execution surfaces have one sandbox listing name.** The codemode namespace and its declaration use `readdir`; the duplicate `listFiles` alias is gone and all live callers migrated. The unused `nimbus` executor kind and consistency entry are removed; Nimbus still implements the durable workspace, not a separate runtime kind.
- **Sandbox exposures use one native listener proof and integer ports.** Initial exposure and Devbox restore share the same listener command/parser; core calls the required Devbox proof instead of copying curl logic or treating a disconnected probe as an empty listener. Codemode and direct exposure/withdrawal use one integer-port contract.
- **Boot repair does not parse its own explanation.** Restoration retains the boot stamp's typed obligation and missing-workload list. Same-container repair reads the obligation directly; readiness text is generated only when shown, so changing its wording cannot silently skip repair.
- **Every supervised path uses one reservation owner.** Public starts/stops, startup and `attachNow` repair, matching native-id calls and abandoned-step continuations hold the same command/cwd authority and recheck the durable request generation. Readiness is awaited outside it. An expired step revokes its continuation before another mutation; the claim stays held until actual native work settles. Claims belong to the native kernel incarnation, so confirmed replacement can proceed without waiting for obsolete work. Every queued native launch, kill and private-file mutation checks that incarnation before running, and a kill retains the PID record it observed rather than adopting a replacement. Ordinary successful startup, untracked native processes and stop failure semantics are preserved.
- **A killed real-container gate is cleaned by its next run.** The Devbox contract tier records its exact Worker, application, bucket, boxes and snapshot IDs in a fixture-only R2 teardown ledger before creating resources, outside the disposable release checkout. A later run asks armada whether that exact job/task attempt and container have ended, including late physical copies, before replaying unfinished teardown; it never sweeps names or guesses from age. The job-scoped status capability stays in the private manifest, never reports or logs, and verified teardown removes both. An unavailable owner witness refuses recovery instead of adopting a time fallback.
- **Memory changes survive a restart before semantic delivery.** The lexical index, file stamp and pending vector revisions commit together. Semantic results must still match the canonical chunk and hash, so a deleted or replaced note cannot return stale text during an outage.
- **Renewed provider logins own their refusals.** Retry pacing and fallback selection use one deadline record and the credential that answered the actual send, rather than a prospective lookup that may already have changed.
- **Rate waits hold every model on the same billed route.** Selection remains model-specific under the same refusal owner, overlapping refusals extend their deadlines, and failed canonical memory reads report unavailability instead of an empty corpus. Semantic metadata must match the current projection shape.
- **Inspection preserves retained content and failure evidence.** Step output materializes media bytes, retired actors retain their read-only payload plane, denied file edits keep their counters, and repeated conversation searches reuse the actor's warm index.
- **An idle hire's jobs keep their owner.** Public readers and job authorities retain host-owned stores after a turn releases its runtime. The released runtime still loses its write authority, and retiring the actor or closing its host revokes both lifetimes.

- **A replacement credential or endpoint is not parked by the previous attempt.** Retry pacing and fallback selection share a resolved route, model and credential-snapshot identity rather than using spec text for one of them. Identical login aliases share refusals, including across reconstructed registries; edited credentials and endpoints name fresh attempts.
- **Memory vector updates survive cooldowns and failed writes.** Lexical changes queue durable, revisioned chunk references before contacting the semantic backend. Live sync and backfill share deletion/upsert acknowledgment, and hydrate current note text; recovery no longer leaves deleted vector chunks behind or consumes a newer update.
- **Finished-step events reference canonical output instead of copying message bodies.** Sealing publishes part references and step accounting together; reopen reads the canonical transcript, not an event-body reconstruction. The public event type derives from its stored/RPC schema. The new event shape requires reset deployment and has no old-row reader.
- **Conversation search belongs to the actor's stores.** Canonical projections publish atomically into actor-scoped FTS rows and cursors; interleaved searches no longer combine private actors' text or index a canonical row twice. Backend and CLI surfaces borrow the same owned store. The index shape change requires reset deployment.
- **Event reads filter before decoding, and terminal effects use only the current vocabulary.** `read` uses the same indexed SQL type filter as `readText` instead of parsing unrelated rows. The unused resume reader and retired shadow/GEPA no-op dispatch paths are removed; stored old-build effects require the release's reset.
- **Core store and compaction comments describe the current data model.** Removed the deleted recorder-cache claim and the lossless-binary-text claim; the diagnostic transcript still uses size placeholders for binary bodies.
- **Eval trials run on armada, one trial per task.** The native map queues reserve each task's measured peak, recorded with its evidence beside the definition: widths1/2/3/6 use pools9/1/1/1, admitting12 trials at once while reserving20 shared Muse calls across both legs. Each task keeps its own report/evidence through the existing copier and native extraction, then compare, verdict, real Sol diagnosis/review and comments read those artifacts. `.github/workflows/evals.yml` is deleted; evals remain opt-in.
- **A failed Files listing ends its product flow with evidence.** A visible listing error cannot count as settled, even when directory markup is present. The written-file row retains the listing RPC reply and its arguments alongside the visible error and navigation state in its failure report, with secrets redacted.
- **The hire-approval fixture proves execution with stdout.** Its harmless gated command now writes an explicit marker after re-issue, and the script recognizes that output line. A Git implementation's error wording, or a refusal quoting the command, no longer stands in for execution.
- **Fast approval decisions are both acknowledged.** The scripted approval flow reads the current unanswered wakes together and matches their own fixture commands, so immediate Deny no longer erases the Approve acknowledgment. Earlier answered decisions and unrelated commands are not counted.
- **Parallel product flows decide only their own cards.** The memory flows identify proposals by workspace and proposal id and decline any surviving fixture proposals during teardown. Approval-stack counts and clicks only the two actions from its fresh workspace, so another flow's account-memory proposal cannot change its count or consume its click.
- **The account-memory flow waits for Memory, not a chat composer.** Settings navigation now uses a signed-in page and the Memory section's own ready state; the workspace-opening helper remains specific to workspace routes.
- **Test browsers leave no Crashpad daemons behind.** Chrome 155's handlers daemonize outside the browser group and use a global report directory. Each test launch now owns its config directory and ends only handlers rooted there. Reporting is disabled without the testing flag's pipe-navigation crash; the global ownership scan is unchanged.
- **Exhausted rate limits keep the provider's refusal.** The surfaced failure retains the provider's status, headers, body and cause, so the chat and request log show the provider's message. The retry layer's next-attempt delay is a separate field, never an invented provider header. A stream that refuses after metadata but before output goes through that same final-failure path, so the SDK cannot retry it again.
- **Code-quoted slate addresses draw their previews.** The server and Markdown renderer use one promotion pass, so an exact inline-code address draws one card, while addresses in code fences stay literal and changed slates still get their automatic preview.
- **A hung product flow cannot erase finished verdicts.** Each flow is measured beside its assertions and runs as one Armada task in the deploy matrix. A process-interruption regression checks that a finished flow reports before the next flow blocks, and a timed-out task leaves sibling verdicts intact.
- **Slate sharing flows wait for the capability graph.** Both sharing paths use the same dialog-readiness and enabled-submit flow, so the owner reach check no longer clicks a disabled Share control and waits for a share that was never created.
- **The hire-home flow relays the hire's own home.** Its scripted parent reads the report before the brief quoted in that report, rather than running its own `pwd`. A real event-drain report now exercises that reply.
- **Reading a BOM file in `eval` authorizes a later file write or edit.** The turn ledger and streaming reader now fingerprint the same text that `workspace.readFile` returns, through one shared BOM normalization. Edits still preserve the file's byte-order mark.
- **Deleting read lines does not make unread lines safe to overwrite.** The file ledger now follows the replacements in an edit, including joined lines, batched edits and CRLF files. An edit that removes the read prefix still leaves the remaining unread lines protected; reading them earns the overwrite.
- **A file read that cut a long line no longer lets a whole-file write replace it.** A read shows at most 2,000 characters of a line and says how many follow, but the turn counted that line as read, so a later `write` over the file was allowed to discard text nobody had been shown. The record now ends before the first cut line; an overwrite is refused until `workspace.readFile` in `eval` reads the file whole, and an `edit` on a line that showed whole still lands.
- **A signed-out page stops hearing your account.** Logout and a credential reset closed the sockets a workspace holds, but not the roster's socket in your account object, so a page that kept it went on receiving the memory proposals waiting on you and every roster change. That socket now runs on the browser session it was opened under: ending the session closes it, and no frame goes to a socket whose session has ended or lapsed.
- **Launcher-swap checks use the repo's runtime, not the test driver's.** Their managed Bun is the pinned local binary and installation is disabled, so a check run by the machine's older Bun cannot contact bun.sh or add install progress to its verdict.
- **First-run collection uses the pinned runtime for the process and its workers.** Its credential-free probes no longer resolve the machine's Bun through PATH; an execution trace showed those workers using 1.4.0 while the suite ran on 1.4.2.
- **Staging counts terminal sequences still owed, not repeated observations.** Each settlement emits one completion event. The version report follows each sequence's last event, separates those that settled after owing, and reports only those still owed at the window's end.
- **Pre-merge tests follow changed product code.** The commit hook and ladder use Bun and Vitest's native changed-test selection, including the Worker row's existing source inputs and every CLI runner group. These partial runs never stand for complete-suite cache proofs; CI still runs every suite.
- **Every multi-file Bun source row keeps suites apart.** The spine, devbox, test utilities, PC agent and script rows now use native `--isolate`, as do the live tier and local shell command. A module mock or global from one file cannot change the next file's verdict; the already-parallel core, backend and CLI remain isolated.
- **Tool failures retain their evidence in interrupted transcripts.** Live parts, provider requests and resumed history now use one encoder for failure codes, command exit metadata and MCP protocol responses, while ordinary exceptions remain text.
- **Cloud eval calls await authored code.** The adapter no longer sends an asynchronous program through the synchronous Effect runner, so MCP calls, slate previews and crafted tools retain their real outcomes.
- **Invalid scaffold rollback targets are refused before SQL.** Empty, non-integer and non-numeric version strings cannot reach the version lookup.
- **Typed failure edges retain the beta and instruction-file contracts.** A disabled swarm still names its beta setting, and each deferred AGENTS.md probe keeps its own containing directory; bounded reads retain their inode checks and descriptor cleanup.
- **Crafted reuse is measured in the turn that invoked the tool.** Freight and the combined journey read the public `craft_cycle.invoked` event. Deferred quality review no longer produces a false green from the preceding turn, or a false red before the current use counter advances.
- **Connect reports a daemon that exits at startup, not a vanished pidfile.** The pidfile is created at mode 0600; its redundant later chmod no longer races the daemon unlinking it on exit.
- **The hosted hammer reads Bun’s Actions report as well as its terminal report.** Grouped file headings and colour codes no longer hide executed files, and an exit-zero run with missing coverage keeps its complete output as red evidence.
- **A reused subagent earns credit for this turn's work.** Eval graders exclude earlier runs and swarms. A completed run or a later completed continuation of the same subagent can finish its assignment; an unrelated earlier success cannot hide a failed assignment.
- **A reset that stops partway can be finished.** `bun run deploy --reset` checks the REST token and everything else it needs before it deletes anything, writes its record and the rollback barrier before its first deletion, and run again against its own placeholder finishes what that record says is left, instead of refusing it.
- **Queued hired-agent receipts no longer make the regression model resend or leave a caller unfinished.** The hire-message case now observes the real workspace socket's roster and completed reply stream, not cross-actor test gates. Dismiss awaits its own caller and retirement, so eviction cannot resume a turn the case abandoned.
- **A computer that fails to start the same way every time stops retrying.** It is refused once, with one incident, instead of starting again on every request. The Environment card says why and offers Start again, and the agent is told to choose another size or ask you. A refusal for lack of capacity is still retried.
- **An agent pane's snapshot counts its actual inputs and answers.** Child message counts now read the same authoritative facet transcript as chat history instead of the workspace's empty copy. Redundant child recovery, home caches, swarm dependency assembly, pending task records and JSON result adapters were consolidated without changing their boundaries.
- **The Agents sidebar shows hired agents and swarm workers' cost and prompt-cache rate.** Their tokens, cost, active time and cache EMA are read from each agent's own isolate, through the same run-event reader as main's.
- **A hired agent's own records are read where they live.** Its inherited context, conversation recall, `/context` files (its own and its hirer's `/context/agents/<key>/`), turn requests and spend now come from its own isolate, so an inheriting hire sees the running turn, recall finds its past conversations, edits to its working context reach its next turn, and its model calls count in the workspace's and the account's spend.
- **A hired agent's advisor answers to the owner's settings and reaches the hirer.** The severity floor and the other owner settings are read from the workspace, and a blocker note goes to the hirer's conversation instead of back to the hire.
- **A hired agent acts with the authority its turn resolved to.** A planner hired from a Build turn stays in Plan: the workspace, which runs every tool the agent calls, now enforces the resolved mode, and the turn's record says Plan.
- **A turn survives its agent's isolate resetting on its own.** While a hired agent's turn is out, each workspace wake asks its isolate whether it still holds the turn; a reset one is recovered and re-run the way a workspace reset re-runs it, instead of holding its hirer until an unrelated reset.
- **A hired agent's Codex and account routing match main's.** Its Codex calls with no connected machine go out through the owner's egress container, and it authenticates with the provider account the owner selected.
- **Agent isolates use the deployment's compatibility settings.** The build reads Wrangler's resolved date and flags and serves them beside the agent bundle; native error fields survive on the deployment date without a second refusal transport. Workers AI fixtures use the real platform binding and fetch cancellation rather than RPC signal serialization.
- **A hired agent whose isolate cannot load reports failure to its hirer.** The report names the agent and the load error instead of leaving its caller waiting forever.
- **Fork counts include unloaded chat history.** The fork dialog counts through a loaded message's stored position, so gaps between pages no longer make a fork promise fewer messages than it copies. Reaching the first page does not imply every page is loaded.
- **A failed chat history page offers Retry where it failed.** Gaps between loaded pages now show their failure beside the missing history, including in agent chats. Scrolling leaves the failed read paused until Retry requests that same page.
- **A redirect stays with its own turn when chat history has gaps.** Loading an old page and a recent page no longer places a mid-turn redirect inside an unrelated reply. The redirect stays at the edge of the old page until its reply loads.
- **A new hire in a fork cannot inherit another agent's private file access.** Fork imports remap workspace-local user and group IDs. Root-owned files stay root-owned; other files belong to the fork's main agent. Private source groups become root-only, not the group shared by every hire. File modes stay unchanged.
- **Activity's context count keeps its own step's metadata.** A later step that reports output or cache usage but no input count no longer supplies the label, cache count or prompt breakdown for an earlier input measurement. The measured step stays paired with its count even after it leaves the telemetry sample.
- **Cancelling a command during the computer's startup cannot run it later.** The native execution lane records cancellation before waiting for readiness; an aborted `sleep 10; touch ...` no longer creates its file after startup finishes. A graceful stop of the computer also waits for admitted work, stops resident servers before the final checkpoint, and restores those servers at the next wake.
- **Background work a provider refuses for good stops retrying.** A turn's after-work (memory compression, naming the chat, prompt tuning and the like) whose model call is answered with a permanent refusal, such as a 404 from an AI Gateway route that no longer exists, ends after one attempt, shown once in the Activity log with the status the provider gave, and no longer wakes the workspace every minute to try again. The same goes for a request the provider refuses as malformed. Rate limits, timeouts, server errors and refusals you can fix yourself (an expired key, an empty balance, a denied permission) are still retried.

### Changed

- **A connected PC proves itself with a key, and a copy of its link connects nothing.** `kinu connect` now makes an Ed25519 key in `~/.kinu/device.key` (0600) and sends Kinu only its public half; `device.json` holds no secret. Each connect is bought with the key's signature over a one-time challenge, and its ticket travels in the socket's first message, never in a URL. Two machines connecting with one key are found, the device is revoked, and the Devices page says why. A PC linked by an earlier Kinu stops connecting: run `kinu update` on it, twice if the first run only updates the command, and it connects again under its own name; with no session there, run `kinu connect`. This release resets the device tables, so every PC is linked again this way.
- **The CLI and the device daemon need Bun 1.4.5.** Older Bun unpacks a compressed web answer with a decoder that can write outside its memory, so a hostile server could take over the process (GHSA-663w-cv8g-jj2p, fixed in 1.4.4); 1.4.5 fixes more in its HTTP, TLS, DNS and zstd code. A machine whose Bun is older gets 1.4.5 installed under Kinu's home at the next launch; with `KINU_INSTALL_BUN=0` it is refused and names the version. The agent's Computer carries the same Bun from its next start.
- **Fewer top-level commands.** `kinu sessions` is now `kinu auth sessions`, and `kinu auth revoke <session>` or `kinu auth revoke --all` ends them; a bare `revoke` ends none. `kinu transcripts` is now `kinu debug <workspace> --transcripts`. `kinu alias`, `unalias`, `aliases` and `create --alias` are gone: `kinu run <name>` runs a workspace.
- **Disconnecting a provider revokes its sign-in only when you ask.** Disconnect removes Kinu's copy. Disconnect and revoke at OpenAI or Cloudflare in the web app, or `kinu provider disconnect chatgpt --revoke`, also ends the sign-in there, and a refusal shows in the provider's own words with secrets masked.
- **Triggers are the kinds that fire: timers, webhooks and email routes.** The file-watch, process-watch, peer-inbox and MCP-route kinds nothing registered are gone; the deployment resets.
- **The agent's own machine is Computer; yours is your PC.** The web app, command labels and agent prompt use Computer in place of Cloud computer, with a desktop icon instead of the cloud. A machine you link with `kinu connect` is your PC. API ids stay `sandbox`, `sandbox.*` and `runtime: "sandbox"`.
  The Settings gallery serves the account size used by the real card.
- **Deploys run the real-model eval pass on Muse, with every task kept.** Provider readiness runs inside that eval row, not ahead of the deterministic tiers; the local account check overlaps CI's upload-scan wait. The report names the longest eval trial beside a 20-minute budget for the remaining wall, without cutting or timing out work. It records input, cache-read and output tokens per request across main and retained descendants, and reports per-trial and deployment cache-hit share, Activity's EMA, p95 and p99 beside the previous deploy.
- **Every shell call starts fresh.** A `cd` or `export` no longer carries into the agent's next command, and its commands no longer wait on each other: one detached command used to hold up every later `echo` of the same agent for its whole life. A call starts in its `cwd`, or the agent's home, and the answer says where. Give calls the same `name` to keep a directory and exported variables between them, in the workspace, the sandbox, on a device or in the CLI's directory; a name that a running background job holds answers at once that it is busy, and with which job. Cancelling a workspace command now stops it.
- Test-spawned Bun children receive the preload's current scratch environment, through one helper or an explicit environment. Native no-env spawns fail the lint rule without an allowlist, and a leaked-child report names its parent and command.
- **The runtime and devbox image move to Bun 1.4.2.** Hooks, shell entry points and GitHub workflows use the exact repo-local npm binary, not the shared global, and preflight refuses a different runtime. The first install can bootstrap with global 1.4.0. The image carries the same runtime and freshly bundled backup sync; a real saved marker survives its stop and wake. On the pinned 1.4.0, an isolated startup suite hung; the unchanged suite passes on 1.4.2.

- **A cloud export takes the workspace's files from one snapshot.** Before, each page of the export walked the live files again. Now the files come from one snapshot of the workspace's store, and travel once: the store's own tables no longer travel as rows beside them. If the workspace restarts while you export it, the snapshot ends, the next page is refused, and `kinu export` starts again from the beginning. An archive an older Kinu wrote is refused by its version.
- **Less redundant state in the runtime.** Fork reception reuses its staged snapshot, overflow compaction keeps one consumable arm, and alternate takes derive their current winner from the chosen answer. Retired test-only store methods, duplicate credential writers and server facades leave the public behavior unchanged.
- **An overlay checkpoint reads its upper once.** Its fingerprint already gates publication; the extra whole-workspace change scan is gone. Extraction still keeps its own change watermark. Native archives no longer carry SDK backup flags they do not read, and obsolete ergonomics and SDK-exec probes are archived by restore commit.
- **Local ChatGPT sign-in no longer saves the unused ID token or save timestamp.** Sign-in still verifies the transient ID token and retains its issuer, registration and active tokens.
- **The computer's first save takes about 31 s instead of 62 s.** The container uploads four parts of a checkpoint at once instead of one (measured on Medium with 224 MiB of new files).
- **The computer wakes in about 5 s instead of 12 s.** Workspace containers now run on Cloudflare's `durable_object` scheduling policy, as `KinuDevbox`, on Sandbox SDK 1.0. A container the platform started keeps its image until it next starts; a deploy no longer waits out a rollout.
- Device-terminal tests ask bash for monitor mode and foreground ownership instead of counting prompts. They also prove Ctrl-C exits `top` and Ctrl-Z/`fg` stop and resume a foreground program, using its public output and exit frames. A byte-carrying, signal-dead terminal fails with its actual group and flags.
- The terminal stop/resume test uses an atomic SIGCONT wait and sends `fg` after the Stopped report. Under hammer contention the old `signal.pause()` fixture hung after resuming; the terminal session itself was still healthy.
- Routed title, fast, judge and reflection calls now publish their model-operation frames through the shared core invocation writer in both backends. One-shot tests prove a title is in flight and the public settle call remains pending before its response is released.
- Session and daemon tests now read their actual published frames, stdout and public completion methods. Fixture-wide changed events, model-ready counters and duplicate HTTP counters are gone; recovery, active-turn refusal, signed updates and daemon ownership checks remain.
- A failed browser wait no longer gets stuck again in Chrome teardown: the harness disconnects pending operations before terminating the browser group, without asking an unresponsive browser to acknowledge a close. Failed gallery waits also report their last actual pointer input and hit target for diagnosis.
- Account, share and MCP-preset browser checks retain their functional contracts at both widths and themes without writing 95 unjudged screenshots or asserting six file counts. The same seven account/share checks took 113 s before and 58 s after the cut (2026-10-01); waits now follow the page's own output, not a network-idle timer.
- The long workerd wake suite keeps one real-adapter auto-detach proof, not two copies of the same queued-wake contract. Its case time fell from 86 s to 41 s (2026-10-01); the duplicate settle mode, unused result tag and turn-end hold were removed, while genesis admission and the real 30 s threshold remain covered.
- Workers suites build and start only the auxiliary probes their selected tests use. Native binding reads and Miniflare's own targets determine the set; no second suite list is kept. The two-turn startup payload fell from 485 MiB to 36 MiB, and seven real pools started in 5–7 s (15–20 s on one CPU), without raising Vitest's 90 s limit (2026-10-02).
- The deploy's contended hammer ends a run only when it has written nothing for its bound, as every gate's run is ended, not at a fixed share of a time budget: under load a slow run of the Cloudflare suite was being killed with thousands of passing tests and none failing. Each run prints its pass and fail counts and any failing tests as it ends, and its CPU burners end with it, even when the gate itself is killed.
- **Staging reports every red without proving source gates twice.** A clean pushed revision takes CI's complete row verdict artifact, including its isolated hammer, while locally running only the machine/account prerequisites, deployment tiers and source rows CI cannot host. Missing CI proof refuses the deploy; a CI red stays red with its run link and is never retried locally until green. No red deploy writes the record production reads.
- **Production takes each verified build by itself.** Every 15 minutes the last build staging deployed is promoted once staging has verified it and its evals' verdict is green; a promotion that goes red is not retried, and the next verified build deploys forward.
- **Staging deploys itself.** Each push of the release branch deploys its newest tip to staging once no other staging deploy is running; a tip passed while one ran is skipped for the newest, and a red tip is not retried until the branch moves. Two deploys of one environment no longer run at once on a machine: the second exits at once and does nothing.
- **A staging deploy reports what its version did, not just what its tests said.** After the tiers run, the deploy reads staging's own telemetry for the version it published, and an uncaught exception, an invocation the platform ended, a failed or owed terminal effect, or an object woken in a loop by startups or alarms is a red in its report.
- **A build reaches production only on its evals' verdict.** Each staging deploy runs one trial of every eval task in its wave, and starts the ten-trial evals on GitHub, staging against production; `bun run deploy --promote` refuses the build until that run's Verdict is green, saying "no eval verdict yet" while there is none.
- The deploy runs each gate phase through the same wave runner as CI, `bun scripts/ladder.ts --deploy-phase=<phase>[,<phase>…]`, with the same measured-cost admission and browser lane. The deploy script's own Bash scheduler and the `ladder.ts --plan` listing it read are gone.
- The product flows run once per deploy, against staging after the publish, and no longer on a local `vite dev` server first: under `vite dev` no agent facet loads, and a Worker with Durable Objects gets no version preview URL. A red there still fails the deploy before staging's record, so production never takes the build. The live-app rows that switch to a new agent's tab (the right panel's kept state, and each pane keeping its own transcript) moved into those flows for the same reason. A live-app row that breaks now names the file holding its dev server's output.
- The Chrome launcher's dead-profile test waits until its stand-in browser runs under the profile's command line before the sweep reads it; a hosted runner's sweep read the process before it had one and removed a profile still in use.
- CI placement now uses measured hosted wall times, with eight balanced source runners and the devbox suite split by file. Six independent hammer runners replace its 24-minute serial tail; every run keeps its own contention and all six are still required. Bun's native file timings are retained for coverage and future balancing, and per-part verdict artifacts remain published on red.
- Devbox test images build on the host's network, so a build step no longer adds a host interface that makes a concurrent browser row's Chrome fail its module loads with net::ERR_NETWORK_CHANGED. A gallery wait on a page whose app script never loaded now ends at once, naming the script requests that failed, instead of waiting out the row's silence bound; so does one on a page whose render threw an uncaught error with nothing drawn, naming the error.
- Every GitHub workflow installs Bun from the package manager version in `package.json`, keeping image bundles and the local compiler on the same pinned toolchain.
- Concurrent CI reports wait for their full output to drain before returning a verdict, preserving the failure beyond the pipe's first 64 KiB. Typecheck coverage still enforces actual missing/stale membership and debt; duplicate lists of those declarations no longer pin a second copy.
- Test hygiene now follows source paths held in constants and checks reconnect snapshots through real RPCs and the mounted client. Cosmetic prose, stylesheet and artwork pins are removed; public pages are checked for working local resources and theme preferences.
- CLI and TUI fixtures wait for socket frames, stdout, pidfiles and rendered frames instead of fixed sleeps. Transcript checks keep chronology, sanitization and contrast without pinning palette hex values, gutter glyphs or decoration.
- Local session tests now observe their own callbacks and join public settlement before inspecting recovery rows. MCP cancellation waits for a remote held call to start; checkpoint concurrency and compute budgets are checked by events, not elapsed sleeps.
- The deploy wave collects a gate that completed before Bash's next wait. Its cached exit status releases the gate's resource credits and still stops the deploy on failure.
- File planes now use Nimbus 0.13's own VFS types, byte bodies and directory entries. Missing paths, including missing parents, return null from stat and are reported as missing by the file tool. Unavailable mounts and stopped containers retain their own refusals; permission and transport errors are not mistaken for absence.
- Release CI fixtures record the opaque ladder row the deploy passes to its gate runner, rather than expanding it again in a locale-dependent shell. The device sandbox's GPU observer accepts a machine with no GPU nodes while still checking every node present.
- The built-Worker heap probe uses the deployment's asset directory and native Workers AI transport. Its parked call receives SSE headers before waiting for tokens, and the step is read only once the product reports the stream's first byte, so a loaded runner cannot read it before its headers arrive; the measured pre-header request cost is recorded separately, with all heap bounds unchanged.
- CLI distribution tests generate their own release signing key in a throwaway home. CI needs no deployment key.
- Swarm heads, nodes and steer branches now run their model loops in the same isolated agent facets as hired and background agents. Their turn state stays in each facet's database; tools, search state and the file plane stay in the workspace. Retired task histories remain available to export until their parent is deleted.
- Workerd product probes share the production Worker's entrypoint exports, so eval and scaffold programs can reach `CodemodeLauncher` rather than leaving background turns hung.
- Mark reviewed succeeds once its snapshot is created. Failed removal of older snapshots is logged as `workspace.review_cleanup_failed` and returned in `cleanupFailures`; the next review retries every unreferenced snapshot. A snapshot-creation failure leaves the previous diff and Undo intact.
- Filesystem failures use Nimbus's POSIX error class throughout Kinu's file planes and shell. Native filesystem and parent-RPC errors are converted at their boundaries; refusal categories stay unchanged. Presented messages keep Node's syscall/path punctuation.
- **Devbox uses native Cloudflare container APIs.** Files and lazy S3 mounts use Sandbox 1.0.0-rc.1; commands, PTYs, previews and lifecycle no longer use the patched Sandbox/Containers clients. The mounts' S3 requests are answered from the Worker's own R2 binding, so no key pair exists anywhere.
- **A turn reuses the conversation it opened.** Turn preparation and program admission share the materialized history instead of reading it again. Request boundaries still check for landed steers, context edits and recovered output. On 2026-09-28, the workerd long-turn probe ran 510 SQL statements instead of 534, with 286 rows written in both runs; the unchanged conversation-parity fixture passed.
- **Workspace roster tiles reuse unchanged slow sections.** The changelog, approvals, shares, pictures, consents, plan review and scaffold settings are read again only after their stores write; slate-file changes and consent expiry also refresh them. Every push still reads the current activity and latest run. The workerd production-turn probe measured 454 SQL statements instead of 534 on 2026-09-28, with rows written unchanged at 286.
- **Synchronous turn after-work commits with its attempt record.** Inline effects with no await write their attempt and disposition once, in the same transaction as the body; awaited and detached effects still record the attempt before starting. Both backends use a real transaction, so a killed local process cannot commit the body's SQL without its attempt record. The production-turn workerd probe measured 532 statements and 282 rows written, down from 534 and 286 (2026-09-28). Cloudflare documents that writes with no intervening await commit atomically ([SQLite storage API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#transaction), updated 2026-09-21, read 2026-09-28); `transactionSync` also rolls back on a throw.
- **The advisor is a background agent you can watch.** With the advisor on, each turn it reviews is read by an agent of its own, listed with the other background agents and viewable while it works; it has no tools, reviews the turn's record only, and answers with at most one note, on the model the advisor used. A subagent's turn no longer waits for its review: the note now arrives as a message that opens its next turn, and swarm workers, which take no messages, are not reviewed. The review's model calls bill as that agent's own turn. Settings, severities and `/advisor` are unchanged, and it stays off by default.
- **Evolution's subagents show up in Work, and a promoted prompt change reads as new.** The refiner a self-improvement lane hires has no chat tab; the web's Work tab now lists it under Now and the TUI's Agent Hub under Work, and opening it shows its kept conversation. A prompt-section change dated by its proposal could hide a promotion that happened after you last looked; the changelog now dates it by when it was promoted or rolled back. This is a reset deployment: prompt_section_versions gains a column.
- **`/compact` folds the conversation when you run it.** It used to arm a fold for your next message; it now summarizes right away, shows its progress in the TUI, and the context number drops as soon as it finishes. A message you send meanwhile waits for it. If the summary fails you see why, and the conversation is left exactly as it was, with nothing armed to fire later. The fold keeps your last two exchanges, and it now stays in place on the turns that follow instead of being dropped one turn later.
- **The TUI and the web show the same context number, and a reload keeps it.** The TUI header and the web's Context block now read one recorded number: the prompt size the provider reported for the latest step, or the admission gate's measure of a turn's request when that is newer. Opening or reloading either one reads it back without asking a model, and it updates live during a turn. A new conversation, `/clear` and a model or role switch measure the next request once, before any turn, so the number is there from the start and never shows the conversation you just left.
- **A compacted conversation re-summarizes its oldest turns once.** The first line of a stored summary no longer carries a dash, so a summary written before this release no longer counts as one: the next compaction writes it again from the turns, without the old summary as its starting point. This happens once per conversation, and later summaries build on each other as before.
- **Interrupted subagent work resumes and runs once.** A subagent's task that a workspace restart cut off now runs again on the next start, without waiting for something else to wake the workspace; a task whose answer had already reached the agent that asked for it before the restart is marked done instead of run a second time; each of a subagent's tasks keeps its own record of what it has already done, so a second task that makes the same call as the first now runs it. A workspace that has kept failing to recover the same interrupted request since it was lost now closes it once and rests. Two one-time costs of the deploy that brings this, accepted because a schema change is a reset: a subagent task in flight during the deploy may repeat the actions it had already taken, once; and a conversation turn open across the deploy is not picked up again, so its answer has to be asked for again.
- The Effect diagnostic gate resolves its compiler from the pinned package. Dependency analysis includes its executable floating-effect fixture.

- Credential key configuration failures are `unavailable`; unusable credential records, mismatched credential kinds and unretainable slate entries are `bad_input`. Unconfigured checkpoint reads and completion-only model streaming are `unsupported`. Synchronous refusals remain synchronous, and decryption failures retain their cause.

- JSON projection and direct Workers AI binding failures now run through Effect at their public boundaries. JSON fallback values and cancellation errors are unchanged.

- **A plan waiting for review no longer locks the conversation.** The composer no longer switches to Plan when a plan arrives, and Auto stays available: a message sent in Auto runs as a build turn, and the plan waits for its own decision. Background turns (event drains, jobs) keep their own mode. A plan can now be dismissed beside Approve and Request changes on the web, or with `/plan dismiss` in the CLI, at any point before it is carried out: a dismissed plan starts no turn, and a revision already running is stopped and files no new plan. In the TUI, where a message names no mode, a pending plan still holds messages in Plan until it is decided or dismissed.
- **An error answer no longer quotes its internal cause.** Every HTTP route, the MCP door and the terminal routes answer a failure with its class and a message written for you (`{ error, code }`); the platform wording, file paths and tokens a cause chain can hold go to the logs only. A refusal of your input still names the field and what was wrong; an internal failure that used to answer 400 now answers with its own class (usually 500).
- **Every page and socket outside `/api` is routed by one Hono app, and each Durable Object's forwarded paths by its own.** Same paths, methods, gates and answers; a path with a malformed escape (`/agents/orchestrator-agent/%ZZ`) now gets a JSON 500 instead of the platform error page.
- **A malformed tool call is refused before the tool runs.** Each built-in tool but `agents` now declares its input once, as a zod schema, which the model's call is checked against and which the same tool in eval reuses. Before, most tools handed the AI SDK an unchecked JSON Schema literal, so a call missing a field (an edit without `new_text`) could reach the tool. A refusal reaches the model as `bad_input` in one readable line that names the field, and for a choice lists the allowed values and what arrived. Every call that ran before still runs: limits the old schemas only advertised stay unenforced, a memory confidence above 1 is clamped as before, and `tasks.mode(null)` still reads the role. Each model now gets every tool's schema in its own dialect, so a Gemini turn no longer receives keys it rejects.
- **Slate previews in the chat fold, and opening one always shows it.** A slate shown again later in the chat folds
  its earlier previews ("Updated below"), and a slate open in the work surface beside the chat folds its preview
  there until the surface moves off it. A preview's top bar folds it by hand. The open button now brings a hidden
  work surface up on the slate, and on a phone switches to the Workspace pane; before, it did nothing while the
  surface was hidden. The fold moves height and opacity on one curve, and holds still for reduced motion.
- **See what each account has left.** `/stats` and Settings → Usage now open with each connected account's limits, read from the provider: Claude and ChatGPT sign-ins (5-hour and weekly windows), OpenCode Go (5-hour, weekly, monthly, from an undocumented source and labelled so) and OpenRouter keys (credit), each with used, left and the reset time. A read is kept for five minutes; `/stats refresh` or Read again asks now. An account that cannot be read says so instead of showing zero. This replaces the OpenRouter-only credit line.
- **One model picker, and a Test on every model.** Every place that picks a model on the web (the composer, agents, the models settings and fallback chains) now opens on an empty search with the current model marked, so choosing another never starts by deleting text. Arrow keys and Enter choose; models are grouped by provider with its icon, show their context window, and a provider whose list failed shows its models as unavailable with the reason. Each row has a Test button: one request asking for one word, never retried, through the same path a turn takes, reporting time to first token and total time, or why it failed (signed out, allowance spent until a time, unknown model, unreachable). Alt+T tests the highlighted model on the web, Ctrl+T in the TUI. Tests run from the CLI are counted in `/stats`; tests from the web are not counted in Usage.
- **Codex works on kinu.run.** chatgpt.com refuses Cloudflare Workers' network, so each user's Codex calls now go through their own small container, which chatgpt.com accepts. The first Codex call after a quiet spell takes about 2 to 4 seconds longer while the container wakes. A refused network now fails a Codex call once instead of three times.
- **A model list that cannot load says so.** When a provider's live model list fails (Codex's `/models`, models.dev), the model picker still offers the built-in list and names why the live one is missing, instead of showing a stale list as current. The Codex built-in list now carries GPT-6 Sol, Luna and Astra and GPT-5.6 Sol, Terra and Luna. On kinu.run, chatgpt.com refuses the server's network with a block page before sign-in; a Codex turn there now fails as "Codex is unreachable from here", not as a sign-in problem.
- **A provider that asks for more than a minute's wait ends the call.** A spent plan window answers 429 with a `Retry-After` of hours or days (OpenCode Go asked for 8.4 days); the turn used to sleep it out. Now any wait over 60 s fails the call at once with the provider's name, the reset time and its own message, and a fallback model, when the tier has one, takes over. Waits of a minute or less are still waited, and the top bar counts them down ("waiting on claude · 42s").
- **A turn's own notes join the agent's live state.** Why a turn runs (a message, a finished background job or
  another Kinu event, named) and why each active skill is on are sections of the dynamic context, and a machine that
  connects shows as its devices row changing; the message that restated them before every turn's input and the
  "your user's PC just connected" notice are gone. The unapproved workspace files (an AGENTS.md the owner has not
  approved) keep their own message, apart from the state Kinu vouches for, but it goes out once, before the input
  of the turn that first needs it, and again only when the files or their approval change. Each turn used to drop
  the previous turn's copies and re-send them before its own input, so the provider re-read the whole previous turn:
  in a scripted eight-turn conversation over an unapproved AGENTS.md, the eighth turn's first request now opens with
  all 16 messages of the seventh's, up from 14.
- **The agent's live state changes by row.** A change to one task, job, delegate, approval, fact or recovery
  re-sent that whole list in the step's state update, so on a 40-step turn with task churn each update (901 bytes)
  outweighed the full state it changed (729). An update now names only the rows that changed (`- t12 [active] …`,
  `- removed: t12`, a new row at the end), and the memory tail only the lines appended; a list whose rows moved or
  gained one before its end, a memory window that slid, and any change no smaller than the full state are stated
  whole, so the updates always add up to the state. Once the updates since the last full statement outweigh six of
  them (the longest chain measured: 20 updates, which glm-5.3 read back right 10 times in 10), the next change
  restates the whole state after them; nothing before it is rewritten, so the prompt cache keeps it. On that turn
  the final request carries 14.1 KB of state instead of 35.9 KB, and the turn re-sends 311 KB of it instead of 834 KB.
- **Home and the Workspaces page no longer ask every workspace for its state.** Each workspace tells its owner's
  account when its tile changes (working, needs you, its last run, its slates), and an open page hears the change over
  one socket, so a page left open wakes no workspace. The Workspaces page reads 50 workspaces at a time as you scroll,
  and its filters and search are answered by the account, so they cover every workspace. A tile no longer runs its
  slate live. A workspace that has not reported yet says so, and the first visit asks each such workspace once.
- **A workspace tile shows its slate's picture.** After a slate's page renders, the workspace photographs it with a
  headless browser (30 seconds after the last render, or 2 minutes into a long run of edits) and keeps the picture in
  R2, so a tile draws the slate without running it. A failed shot keeps the last picture and tries twice more, and a
  removed slate or workspace takes its pictures with it. A deployment without Browser Rendering or the
  `kinu-slate-pictures` bucket keeps today's lettered cover.
- While the computer starts, the workspace says "Computer starting…" in a quiet line under the tab, where a failed preview listing reports, and keeps the previews it already had.
- The Worker's `/api` routes are served by one Hono app whose route order is the old dispatch order, gate for gate. An error no route catches is now answered as JSON with its class's status and a message naming only that class (the cause goes to the log), never cached, instead of the platform's error page; the run-event routes read the workspace whose ownership was just proven, even when the request spells its name with escapes.
- **The Diffs tab is now Changes.** It lists the changed files as a tree with their counts; a file opens to a diff
  that keeps three lines around each change, folds the rest, marks the changed words and keeps the code's colours.
  A pane wide enough shows every file at once beside the tree, in two columns where they fit; a narrower pane lists
  the files and opens one at a time. A binary file or one over 2 MB says so instead of "File exceeds 1000 lines",
  and a new binary file is listed. Mark reviewed can be undone for 10 seconds.
- **Notes to the agent on its changes.** In the Changes tab, select words or press a line number (Shift-press
  another to extend), then Comment or Remove, with plan review's toolbar, popover, marks and list; a file and the
  whole set take a note too. Unsent notes are kept in the workspace, so a reload or another device finds them, and
  while there are any, Send feedback stands where Mark reviewed was. Sending posts one message the thread draws as a
  card; each row opens the diff at its place. A note whose code the agent changes since leaves the diff and says
  "changed since", and is still sent with its quote.
- **The Drive is one tiled place for your stuff.** Two tabs: My stuff (slates, blueprints, folders and files, with the Skills folder first) and Shared (what others shared with you, then what you shared), each a grid of one tile. Nothing empty is drawn: a section with no tiles is absent, the Shared tab appears once something is shared, and a first visit lands on the tab that holds something. A file opens in the viewer beside the grid; a slate opens in its workspace. The share dialog (#25) says one sentence per mode, then people, who else can open it, the fork choice, the members it reaches folded behind one row, its limits, and the shares already made with Stop sharing. The Drive's `/blueprints` folder and its Public and People I know lists are gone, and one `/api/shared/revoke` route ends a live share or a blueprint link.
- **Skills live in the Drive; Plugins lists services.** The Plugins page shows MCP servers only. The Drive's Skills folder is always there, and holds the built-in skills as read-only tiles marked Built in beside your own, in the order agents read them at `/skills`. A built-in opens as the SKILL.md agents read, with Download. A skill of yours that shares a built-in's name says Not used, since the built-in wins.
- **A new workspace syncs the disk far less while it is created.** Its tables, the row naming it and its main agent are written in one transaction instead of one per statement: `kinu create` went from 269 fsyncs to 88, and creating the tables alone from 708 to 4. A hosted workspace creates its tables in one Durable Object transaction too, so a failure partway leaves none.
- Hosted actors now use the Agents platform directly, without Think's duplicate session, workspace, inference queue or recovery boot. The shared Kinu chat loop retains the existing browser/CLI protocol and initializes the root transcript through the public session provider. Accepted sends and unfinished workspace work keep the sandbox protected across eviction.
- **Tool descriptions carry only what a call needs.** Each built-in tool's
  description is now a one-line summary plus the facts its schema cannot
  state; the when-to-use and avoid-when prose is gone, and `eval` no longer
  tells a model to prefer `shell` or `file` for single steps, so the model
  chooses. `eval` stops declaring every native tool a second time: `tools.<name>`
  takes the input that tool's own schema declares. The hosted request's seven
  tool definitions shrink from 66.0 KB to 30.1 KB, the local one's from 52.2 KB
  to 22.8 KB.
- **A refused call gives a program one shape, in every namespace.** `sandbox`,
  `device`, `parent` and the workspace's process and port members
  (`killProcess`, `logs`, `exposePort`, `unexposePort`, `listPorts`,
  `installRuntime`, `listRuntimes`) returned a refusal as JSON text, which a
  program could not tell from file content or command output and which `eval`
  never counted as a failure; `agent.*` and `release.*` returned `{ error }`
  with no reason. Each now resolves to `{ success: false, reason, error }` and
  is recorded among the call's failures, so a program that parsed the text
  (`JSON.parse(out).reason`) reads `out.reason` instead. The eval description
  declares one `Refusal` type ahead of the namespaces and every member's result
  names it; `sandbox.writeFile`, which existed undeclared, is declared.
  `require('child_process').exec` reports a failed command's own exit code, and
  neither it nor `fs` reads output text as a refusal. The eval description grows
  from 16.6 KB to 16.9 KB on the hosted request and from 12.5 KB to 12.7 KB on
  the local one.
- **A native tool runs only on input that has the fields its schema requires,
  each of its declared type, whether the model, a program or a scaffold calls
  it.** Anything else refuses as `bad_input` before the tool runs, naming the
  field (``shell requires `command`, a string``); a model's `shell({})` used to
  run the shell with no command. A value outside a declared enum still reaches
  the tool, which resolves it (a device runtime goes by nickname), and rules
  that span fields stay with each tool's own parse. A head's journal records a
  refused call of its own tools (`record_evidence`, `record_decision`,
  `split_subheads`) like any other, and no longer stores evidence or a decision
  from a call that lacked a required field.
- **The default model lives in the profile's default tier, and nowhere else.** `kinu setup` and the first provider connect set it only while it is unset, a later connect leaves it, and Defaults on the home screen change it; `config.json` keeps no top-level `model` or `reasoningEffort`. `/model`, `/effort`, the TUI model picker, `kinu model`, `kinu effort` and the rpc `model` command set the open workspace's own model or effort, and a new workspace pins a model only when `--model` names one.

### Added

- **One workspace database holds every agent in the workspace, and every kind of agent is a full agent in it.** A hired subagent, a temporary subagent, a reasoning head and a search node no longer own private databases or private agent objects: each is a logical actor of the workspace it belongs to, with its own conversation, task list, claims, approvals, background jobs, signals, role and promoted program, all in the workspace's one store and none of them able to read or overwrite another's rows — including when two of them use the same turn id. The root owns every actor's lifetime; a client that disconnects no longer cancels hosted work, and work that was admitted before an eviction is rebuilt from the durable rows rather than from a timer that did not survive. Reading a retained agent starts nothing, and retiring one still refuses a stale alias or a stale claim epoch and cleans up consistently.
- **`kinu actors <name> [actorId]`** lists every logical actor a local workspace holds — retired ones flagged rather than hidden, because their history is retained and the archive carries them — and with an id reads what that one actor did, through the directory row alone, without starting it.
- A workspace snapshot now DECLARES how many actors its roster carried, and a restore refuses an archive whose rebuilt roster disagrees — including one whose row totals were repaired to match. A restored chat pane keeps every message under the actor that wrote it instead of attributing the whole transcript to the main agent.

- **Slate authoring guidance matches its Worker host.** Preview is the compile-and-boot check, with a precise URL result; absent hosts advertise no slate operation. Ordinary Node/Vite servers remain separate. The first-run check requires the named slate to own its live preview rather than letting the harness start it or accepting an unrelated server. Advisor records retain typed tool outcomes, and compaction guidance no longer advertises unavailable capabilities.
- Preview applications have one titled, full-height tab each, without a duplicate Output surface. Workspace-wide plan history lives in Work, including retained agents; explicit navigation preserves each actor’s review authority. Refresh failures retain usable history. A plan submitted anywhere in the workspace — including by an agent the history walk has never listed — now opens Work without changing the conversation and without making a decision: the notification carries only a plan reference, which the browser resolves through the same read-only, ownership-checked inspection before showing or focusing it. References the workspace cannot resolve, repeats and malformed ones are reported rather than followed, and a pane holding an undecided plan keeps it. Whether a plan reads as live or retained derives once from the workspace roster. New approval-driven tasks and inherited subtasks atomically retain their plan revision and progress across native and promoted-program execution. Existing unassociated tasks are not retroactively assigned.

- Added root-issued actor identities for scoped configuration and program state. New actor incarnations use immutable physical storage keys. Retained aliases remain reserved. Destructive retirement releases an alias after physical cleanup and removes only the matching roster row. Native bootstrap refuses stale references without inline fallback. Native inspection reads retained current actors without starting work.
- **Landing access and workflow examples.** Cloud sign-in and self-deployment now sit beside local setup in one section. Smart CI distinguishes one-shot agent completion from passing tests; the old bug-fix movie is replaced by interactive device/live-app examples. Self-evolution and swarms explain their evidence and verification limits. The rotating hero text is restored with stable accessible text, responsive layout reservation, reduced-motion support, and offscreen cleanup.
- **Resident slate egress follows the shared network policy.** Authored server
  fetch calls use the existing destination classifier and redirect enforcement,
  while permitted public access remains available. Captured caller mode separates
  restrictive and Build runtimes; independently admitted Build work stays live.
  The private loader identity also prevents a cached pre-mediation image from
  satisfying a new mediated start with identical caller and source.

- **Structural tool invocation outcomes.** Native operation failures now use
  the SDK error channel; namespace refusals remain branchable values. New tool
  records retain the invocation outcome, producer classification and observed
  process exit separately from rendered output. Successful JSON-looking data no
  longer creates false failure badges or execution penalties; historical calls
  without outcome evidence remain unmeasured.
  Native MCP protocol errors now also use the SDK error channel; their full
  responses remain available to branchable namespace callers.
  Human CLI failures retain the shared failure mark and explanatory prose;
  structured diagnostics stay in the turn log, not the reader's streams.
  Known native refusal classes now reach the model's next request as structured,
  reason-first error feedback, before token accounting and cache preparation.
  Obsolete text-inference helpers are removed; module-only command lists and
  web error classes are no longer exposed as public exports.

- **Mechanically enforced Plan authority.** Native and codemode file inspection,
  research records, read-only declared external tools and plan submission remain
  available, while project writes, opaque process execution, ports and deployment
  require Build. Hosted analysis runs with constrained callbacks and no raw egress;
  native local code has no equivalent read-only runtime and refuses Plan. Turn,
  child and durable-job mode is captured across queue and resume boundaries. Plan
  does not evaluate promoted scaffold initializers; normal Build behavior remains.

- **Authored slates with durable source and live previews.** Projects under
  `/home/user/slates/<id>/` use TypeScript and `package.json`, with a strict
  `slate` field for runtime, title, port, and declared bindings. One codemode
  operation, `workspace.slate({op: ...})`, lists, previews, calls, commits, reads
  history, forks versions, and restores source; the eight native tools do not
  change. Worker previews compile into resident workspace processes and load
  by URL in a sandboxed iframe, without a browser-to-host RPC bridge. Binding
  calls keep the workspace's existing capability gates. Source and versions
  are durable; live processes and preview exposures are not.

- **The CLI installs as a prebuilt build, not a source checkout.** `install.sh`
  now downloads Bun (when the machine has none), one artifact for the machine's
  platform, and the CPython runtime every platform shares. Nothing else. The
  install used to fetch the whole monorepo as source and run
  `bun install --frozen-lockfile` on it: measured cold on 2026-09-01 on a
  12900K, that was 13.35 s of a 16.08 s install, 950 packages, 105,648 files,
  1.9 GB of disk, and a `workerd` postinstall that shells out to
  `npm install` for a binary. The same install now takes 2.44 s and 144 MB
  across 46 files, and no package manager, registry or postinstall script runs
  on the machine at all. `scripts/build-cli-dist.sh` does the resolving once,
  at deploy time, and refuses to publish a file over Cloudflare's 25 MiB
  per-file asset limit.
- **One install command, and it is a single pipeline.**
  `curl -fsSL 'https://kinu.run/install.sh' | bash`. The
  `KINU_PARENT_ACTIVATES=1` prefix and the `&& export PATH=…` tail are gone;
  the script prints the exact export line once, at the end, when the calling
  shell cannot see `kinu` yet. The landing page and the device-registration
  API now build that string from the same function.

- **`@kinu.run/devbox`: an ephemeral Cloudflare container presented as a machine
  that stays.** A container is spot capacity, so the platform can reclaim it
  between two calls and the disk comes back blank. The package makes that look
  like sleep rather than loss: files come back, supervised processes restart, and
  a preview URL keeps its hostname. Three durable-storage strategies ship, all
  three unit-tested and none yet compared by a deployed run. The
  snapshot chain keeps one immutable base plus one cumulative delta as squashfs
  archives in R2, attached as lazy FUSE layers, so an attach moves no bytes and
  costs the same for a work directory of any size. `r2fs` mounts the box prefix
  through s3fs with a bounded disk cache. The chain is always at most two layers
  deep however many checkpoints have happened, and the delta is replaced by an
  atomic `PUT` with the state record written after it, so a crash between the two
  leaves a complete delta the next attach adopts.

  The attach does not run in `onStart`. That hook is awaited inside
  `blockConcurrencyWhile`, where a container cold start and the attach share one
  platform cancel window, and a timer set inside the block is not delivered until
  the block releases, so the bound meant to protect it could never fire. A
  deployed Worker answered 500 with `A call to blockConcurrencyWhile() in a
  Durable Object waited for too long. The call was canceled and the Durable
  Object was reset.` The attach runs in a schedule row instead, and every
  operation awaits a readiness gate.

  A failed attach is classified from the SDK's own error codes rather than from
  its prose, and recovered by one bounded ladder: ask the same container identity
  again at the heartbeat cadence, then destroy and replace that identity, then
  refuse. Storage exhaustion and permanent configuration refuse at once, because
  asking again spends the same resource or reads the same input. The ladder is
  one durable row, and it is claimed: each attempt writes down a token, every
  later write to that row is conditional on the token still being there, and the
  compare and the write happen inside one critical section. So an attempt whose
  write races a newer attempt's success changes nothing instead of resurrecting a
  stage that success had cleared. A terminal refusal KEEPS its stage rather than
  clearing it, because a ladder that reset itself on the next eviction could
  destroy one identity after another; `attachNow()` is the explicit re-attempt,
  it destroys nothing, and any attach that lands deletes the row. Work that the
  attach budget abandoned goes straight to replacement: it is still running
  inside the container, where nothing in the Durable Object can fence it, so
  SIGKILL is the only cancellation there is. Every startup attempt owns a
  lifecycle generation and re-checks it after each await, so an attempt the
  platform superseded publishes no readiness, files no failure and destroys no
  identity.

  One budget covers the whole restoration rather than the attach alone: the
  attach, the workload restart, every listener proof, every exposure and the boot
  stamp. The listener proof used to carry a window per port, so three silent
  ports added about ninety seconds while every caller waited in the readiness
  gate. Every step now draws an allowance from the one clock: what is left
  divided by the steps still to run.

  What exhaustion means depends on what is abandoned. The attach is mid-mount, so
  overrunning it throws and the container identity is replaced. Every step after
  it mutates no mount, so exhaustion is reported instead: the box stays attached,
  its specs stay, no failed port is exposed, and `unready` names what did not come
  back. A slow dev server costs the box its readiness and nothing else, and an
  explicit `attachNow()` retries it. The walk asks the container first, so a
  process it already holds is not started twice.

  Readiness is honest. A port is exposed only after its own listener answers, no
  port is exposed at all when a supervised process failed to restart, and `ready`
  means the attach landed and every process, listener and port came back;
  `unready` carries the reason when it did not. Operations stay permitted while a
  restored service is down, so the agent whose server failed can repair it.

  `KinuSandbox` is now a thin subclass, 211 lines against 294, holding only what
  no other host can supply: the store, the preview zone, the two questions the box
  must ask its owning workspace, and Kinu's own egress and container-event
  interception. The package declares no dependency on any workspace package, and
  a test reads the source and the manifest to keep it that way. Five suites, 111
  tests, measured 2026-08-24.

  Two deployed production-workerd runs of
  `bun scripts/sandbox-durability-probe.ts --run` passed P1 through P6 on
  2026-08-24. Run `31158290` wrote a 64 MiB base, woke in 79 ms, read a deep
  slice in 82 ms, committed 4,096 B, served HTTP 200 before and after restart,
  kept the heartbeat chain alive for 11 minutes while a platform replacement was
  healed, and restored intact after P6. Final-code run `e54c7de8` woke in 443 ms
  and read its deep slice in 72 ms; P3 through P6 also passed. These records
  describe their deployed builds, not later source changes or a latency
  distribution. Future runs persist their complete JSON evidence under
  `bench-artifacts/`.

- **A control plane at `/control`, for operators only.** `ControlPlaneDO` is one
  instance holding a fleet index and an audit log. It carries no business logic:
  every action it exposes proxies an existing `@callable` on the object that
  already owns that state. The surface shows paged users and workspaces,
  incidents, feedback, weighted fleet metrics, run history, jobs, approvals and
  executors. A destructive action needs a fresh sign-in and an explicit
  confirmation. `CONTROL_PLANE_ADMINS` gates the route, and with it unset the
  route answers 404 and no admin link renders. Staging leaves it empty.

- **Three Analytics Engine datasets, and one query path that weights sampling.**
  `AGENT_METRICS`, `FEEDBACK_MARKERS` and `CONTROL_PLANE_OPS`, with `*_staging`
  twins so staging's panels cannot answer with production's numbers. Analytics
  Engine samples writes and retains rows for three months, so every query in
  `analytics/query.ts` weights `_sample_interval` rather than counting rows.
  Queries go through the account SQL API under `ANALYTICS_SQL_API_TOKEN`; without
  it the writes continue and the Metrics tab reports that queries are not
  configured. A gate holds the declared datasets equal to the bound ones.

- **In-product feedback, with the screenshot kept out of the durable row.** The
  app navigation carries a Feedback button. A note can attach a full-page
  screenshot with drawn annotations, or go without one. Bytes land in R2
  (`FEEDBACK_BUCKET`, `kinu-feedback`), and both buckets expire the `feedback/`
  prefix after 90 days, set and read back on 2026-08-24. The control-plane row
  holds the object key and the exact note; the analytics datapoint holds a marker
  with neither the note nor the image.

- **One eval target seam for both backends.** `KINU_EVAL_BACKEND` selects `local`
  or `cloud`, and cloud is never ambient: it must be asked for by name. A cloud
  arm authenticates as the `eval-service` account against staging, so no person's
  session is borrowed and no eval workspace lands in anyone's own account.
  `bun scripts/staging-preflight.ts` answers the one question an arm must settle
  before it spends, which build it is measuring: it compares `git rev-parse
  --short HEAD` against `build.sha` from `/api/health` and refuses a mismatch,
  naming `bun run deploy:staging`. On 2026-08-24 the deployed sha was `17abc2980`
  while the checkout was 27 commits ahead, so an arm that day would have graded
  code nobody had written. `--allow-stale` downgrades the refusal to a warning for
  a deliberate bisect, and the flag is required so that choice sits in the command
  somebody ran rather than being inferred from a log afterwards.

- **Real-runtime probes for three failures only workerd can show.** New workerd
  suites cover recovery from a Durable Object eviction, the unwindowed spend
  aggregate, and the absence of a step cap. Two new required gates ship with
  them: committed patches must reproduce the installed `node_modules`
  (`gate:patch-parity`), and the declared Analytics Engine datasets must equal the
  bound ones. The deploy script currently runs 57 required gate invocations
  before deployment: preflight first, 55 concurrently, and `gate:infra` last.

- Additional agents are ordinary conversations now, created with one click.
  The role+mission spawn dialog is gone: the tab strip's `+` (and the
  sidebar's "+ New agent" row) creates an idle agent immediately, opens its
  conversation, and shows "New agent" until the first message titles it. Each
  agent conversation carries the same Auto/Plan mode control as the main one,
  an editable name in its header (the workspace bar's own rename pattern), and
  its own draft, mode, and reading position, and switching tabs no longer leaks a
  half-typed message or a scroll position into another agent's composer. The
  inherited mission stays internal and is never rendered. In the TUI, the
  Agent Hub gained the same one-key action (`n`): a local peer in the current
  virtual workspace opens in place; a cloud additional agent is created
  through the backend client and announced. `/rename` names a local agent
  permanently, drafts survive workspace switches, and untitled agents read
  "New agent" in the navigator and hub instead of a blank row.

- An interrupted fork now closes its own span in the durable run-event ledger.
  `head_split` went in at dispatch and `head_merge` when the split settled, but
  a fork killed by a process exit, a Durable Object eviction or an operator
  cancel reached the first and never the second, so `run_events` kept a split
  with no outcome, which is byte-for-byte what a fork still in flight looks
  like. The Timeline rendered a "Heads split" span nothing ever closed, and a
  delegation-cost query counted the spend against no result it could see. The
  start-of-life reconciliation that already settles the journal and wakes the
  agent now also appends `head_abandoned` (carrying `abandoned` against
  `headCount`) to the run that carried the split, the same retraction the
  head roster gets, on the other plane that had gone quiet. A fork whose split
  was never recorded is skipped rather than attributed to an unrelated turn.

- The step clock gained a knowledge channel: when a tool keeps failing (the
  same streak the mechanical steer fires on) and a changed call of that
  tool then runs clean, the runtime records the pairing as a durable
  execution-recovery finding and injects the newest five into every later
  step's dynamic-context block, so what a long autonomous episode proves
  about its environment survives compaction, continuation turns and instance
  death instead of dying with the context window. No model call is involved;
  both halves are the runtime's own records; a lucky retry of the identical
  call records nothing. Findings gate nothing and can never enter MEMORY.md
  or the experience library; each broken streak is a queryable
  `execution_recovery` run event.

- `kinu exec --json` now carries the agent's durable run-event ledger: one
  `run_event` line per row, wrapping the row verbatim. That is where the
  delegation nudge (which trigger fired, and whether the model then reached for
  `agents`), the turn's context budget, and a refused mission budget are
  recorded. The rows live in the workspace database, which a one-shot run in a
  container destroys on exit, so nothing outside the process could read them,
  and a benchmark measured zero nudges for want of a channel. Terminal output is
  unchanged. A row is written when its turn settles, so a turn killed mid-flight
  still leaves none.
- `agents` `ask`/`send` now tell the sender what happened to the work:
  `event_id` (the id the eventual report cites), `delivery`
  (`steering_live_turn` / `starts_now` / `queued`) and `subagent_phase`.
  A busy subagent is steered at its next step rather than waited on, and the
  return finally says so.
- `kinu create` warns when the new workspace's model has no connected
  provider, instead of leaving the first turn to discover it.
- Headless turns can now earn a positive evolution signal; previously only a
  negative one was recorded. A `kinu exec` turn that acted on the world and finished clean is
  recorded as an execution-grounded success (`source: execution` in the outcome
  ledger); one that errored is recorded as an execution-grounded failure. User
  feedback is unchanged and still first-class, and the two are kept distinguishable
  rather than blended, and only a person's verdict corroborates a lesson into
  MEMORY.md or settles imported experience.
- A `fast_model` workspace setting: the model the mechanical evolution work runs
  on (outcome classification, failure-cluster labels, one-sentence reflections,
  pattern extraction, sleep-time compression). Unset, it is the chat vendor's own
  small tier where it has one, at the same provider on the same credential, and
  the chat model where it does not.
- The literature citation gate now reads STRING EXPRESSIONS, not just comments.
  Its blind spot was load-bearing: a paper is cited in prose, and the prose this
  repository hands a MODEL lives in tool descriptions and field docstrings that
  nothing had ever read a byte of: 168,682 string expressions across 1,872
  parseable files, 3.7MB of literal text. The unit is the whole expression rather
  than one quote, because a citation and the figures it attributes are routinely
  in different `+`-joined fragments; an interpolation is read as an unknown
  rather than closed over, so `${a}.${b}` is never mistaken for a decimal.
- A string that DECLARES itself a quotation is now compared against the prose it
  names. `Verbatim from `Name`` in the docblock above a string is a checkable
  claim: the target resolves to a declaration anywhere in the corpus, and every
  sentence of it inside the span the quote covers must survive in the quote. An
  excerpt may stop early (a description rendered for a model legitimately drops
  the paragraphs about a refusal). A silent drop from the MIDDLE of what it
  quotes is refused. It caught `MODELS_FIELD_DESCRIPTION` in the axis study
  presenting itself as verbatim while missing `Available on EVERY preset.` and
  the clause carrying Self-MoA's own `up to 3.2x` magnitude, both of which are
  restored. A target this tree does not declare (another program's output, a
  paper, a person, or a field that has since been removed) is counted and named
  on the green path rather than guessed at, and three such targets are named
  there now.

### Changed

- The landing headline stays readable, and the install command wraps on phones.
  Accent text and approval buttons use contrast-safe ink. The Journal names its loading state.
  When sign-in is unavailable, the page links to the CLI installer.
  The TUI defaults to light, keeps every preset, and uses quieter code and tool wells.
  Approval cards stay centered in the chat pane. The Connect card wraps the device name
  and the access explanation instead of cutting them short.

- **One deploy path, an immutable container image, and no credential beside
  unreviewed code.** `packages/cf-backend` declared its own `deploy:staging`
  around a bare `wrangler deploy`, and `docs/DEPLOYMENT.md` documented it as the
  way to deploy staging: a path with none of the required gates, neither asset
  check nor smoke test. It is gone: `scripts/deploy.sh` is the only deploy, and
  `scripts/deploy.test.ts` fails if a package script or a document names another
  one.

  Both environments now name the sandbox container by digest
  (`docker.io/cloudflare/sandbox@sha256:822501de…`, which is `0.12.8` as the
  registry resolved it) rather than by a tag anybody who can push that repository
  could re-point under a running deployment. `upload_source_maps` is on and the
  Vite build emits worker maps, so a persisted production stack trace names files
  a person can open; the client build stays without maps, which would otherwise be
  TypeScript served from the public origin.

  Every workflow declares read-only token permissions and checks out with no
  persisted git token. The eval benchmark job (startable by labelling a pull
  request, and holding three secrets) now runs the reviewed base revision instead
  of the branch, and both credential-bearing jobs ask for a GitHub environment.
  The elan installer is a checksum-verified release artifact in one shared action
  instead of `curl … | sh` of somebody's default branch in three workflows, which
  mattered most in the staging deploy, where that toolchain runs inside the step
  holding the Cloudflare token. TruffleHog is pinned to a commit rather than
  `@main`. What no file in a repository can do is narrow an account-scoped API
  token or create a protected environment: docs/DEPLOYMENT.md § Staging deploys
  itself lists those as operator setup.

  The gate runner takes each gate's verdict from `wait -n -p` rather than from a
  status file. A gate whose process was killed without writing one used to be
  detected by probing `kill -0` on an already-reaped pid, which a recycled pid
  answers as a live process: the wave then had nothing left to wait on and spun at
  100% CPU with the deploy unable to finish. A killed gate now settles as
  128+signal, and a gate log directory that cannot be created stops the deploy
  instead of sending every gate's output to `/0.log`.

- **No turn on either backend carries a step cap.** What ends a turn is the model
  finishing without tool calls, the mission budget where a label is scoped, or an
  abort. The vendor loop needs a number rather than a condition and keeps its own
  stop condition as a safety bound, so it is given a step count no turn can reach
  instead of a removed one. Its instance default was 10, which is how the cloud
  backend ran capped at ten steps for the whole time the CLI ran unbounded, with
  both loops' comments asserting parity. A run now seals through one classifier
  over facts the driver observed rather than a string a backend picked: the three
  reasons are `completed`, `aborted` and `error`, an interruption outranks a throw
  so a Stop is never recorded as a failure, and a turn that ended with a tool call
  still pending reports `turn.ended_mid_work` as a defect instead of being given a
  ledger word no run can carry.

- **Nothing puts a deadline on detached work.** A tool call that outlives its
  surface's threshold moves to the background and hands back a handle: 30 seconds
  where a session outlives the turn and can receive a wake, 300 seconds under a
  one-shot process, where a detach truncates the turn and a handle nobody reads is
  worse than waiting. Teardown then gives unsettled work a grace and leaves it
  running rather than joining it. The container's own exec used to send
  `timeout: 60_000` and echo it back as `Command timeout after 60000ms`, and a
  60-second lane ceiling outranks every detach window above it, so a long command
  on the 300-second surface was killed where it should have detached. That ceiling
  is gone. Sandbox commands run in `/workspace`, the directory that survives the
  container being recycled.

- **A preset and a task are a complete `agents.swarm` call.** Five of the six
  named presets score by `verify`, and a verifying composition that named no
  instrument was refused, so `{preset, task}` failed on every row but `ideate`. A
  live turn spent five of its ten steps learning that one refusal per round trip.
  An objective cannot be defaulted, because its metric, unit, direction and target
  are facts about the caller's task. The scorer can be: a named preset handed no
  objective now resolves to the one scorer that needs no instrument, a judge
  ensemble of 3, with selection and carry dropped and depth 1, and it says so.
  Naming an objective is what buys the coverage grid rather than what buys a
  non-refusal. Each refusal that remains names a call that would work. The
  verifier registry is closed and currently holds one kind, `exec-ratio`, whose
  identity carries a digest of the implementation it resolved to, so two runs whose
  kind resolved to different code are not pooled as comparable. The registry is
  asked once, before a run is accepted, whether its instrument can run in this
  workspace at all.

- **A crafted tool is callable as `tools.<name>(args)` on every backend.** The
  cloud sandbox bound crafted tools only under `tools`, while the local sandbox
  bound the same set under both `tools` and `codemode`, so code written against
  the alias on a local workspace threw on a cloud one, and each side spelled its
  own version of the explanation. A crafted tool is a durable artifact the
  experience library carries between workspaces and therefore between backends, so
  the callable shape is a cross-backend contract. `codemode.<name>` stays declared,
  because the generated sandbox types are how a model discovers a tool at all, but
  it is a refusing alias rather than a callable twin, and it refuses by throwing:
  a returned `{error}` reads as a result to the model and as a successful call to
  the runtime, which would let a fitness observation be taken on a call that never
  ran.

- **`kinu spend` and the cost panel report the whole workspace, cumulatively.**
  The number used to be the orchestrator's own turns folded over the same recent
  rows the step telemetry samples, which made every total a floor as soon as the
  log outgrew the window, under a caption a reader could pass over. Producer
  totals are now summed in SQL over every `step_finish` and `model_call` row the
  log holds, so judges, the fast tier, the evolution engine, exploration heads,
  search nodes, compaction and the embedder are all in it. Heads are read from
  their own journal rather than through the model-call sink, because two writers
  for one call is how a total learns to double-count. Coverage is part of the
  answer rather than a footnote: the report states what it could not account for,
  since "everything reported" and "92%, with the embedder silent" are different
  facts. The step telemetry beside it keeps its window, because a cache-hit rate
  over the whole of history answers nobody's question.

- **Profile authority is resolved once, where the runtime is built.**
  `createCLIRuntime` owns it, so a surface with no session of its own is still
  routable and cannot fall back to a second answer assembled somewhere else.

- **Shared turn machinery moved out of both backends into `@kinu.run/core`.** The
  model-call event builder, the turn settle path, steer provenance, automatic
  titling on the CLI, the provider snapshot cache and the default role id each had
  two implementations, and every pair was one fix away from disagreeing. Each is
  one seam now, and the backends hold transport, platform bindings and lifecycle.

- **The product is Kinu, and it runs at https://kinu.run.** Renamed from the
  project's first name, which lived at a hostname on the author's personal
  zone. kinu.run is a new deployment on a dedicated zone, not a rename of a
  running one, so nothing migrates and no redirect, alias or compatibility path
  exists from the old origin.

  The command is `kinu`. Nothing aliases the former command and nothing prints
  a deprecation warning, because a new deployment has no installed base to keep
  working. The served install assets follow it: `/downloads/kinu`,
  `kinu-source.tar.gz` and `kinu-version.json`. The npm scope is `@kinu.run/*`.

  Data does not carry over. Sessions live in a KV namespace instead of D1,
  identities in `UserDO`, and the snapshot bucket and memory index are new and
  empty. Reusing the old ones would have handed a fresh deployment the
  previous one's rows, keyed to user ids this deployment does not assign.
  Staging is a real second environment at https://staging.kinu.run with its own
  stores, and it is the only target tests and evals may run against.

  The rename reaches machine state on the owner's own disk too: the `KINU_*`
  environment variables, `~/.kinu` and the workspace archives under it. A local
  install is renamed in place rather than migrated, which is the one sense in
  which "nothing migrates" does not apply.

- The reason recorded on a head retired by that reconciliation no longer names
  a mechanism it cannot know. It read `settled at start of life, having
  outlived the activation that spawned it`, which asserts a head that ran past
  its owner. That is false for the operator cancel, and phrased like a thrown runtime
  error rather than the bookkeeping entry it is; it was reported as a crash on
  that basis. It now states only the two things observed: the head was spawned,
  never reported, and was retired when a later activation found nothing left
  that could run it.

- **The box you type into when you create a workspace is its MISSION, and only
  that.** It seeds SOUL.md and names the workspace, as it always did, and it is
  no longer also replayed as the workspace's opening chat turn. Creating a
  workspace for "My personal assistant, Jarvis" used to be answered with "this
  is a very short, ambiguous statement", because a standing brief was being
  handed over as a task. The new workspace now opens on an empty conversation
  showing that brief, and waits for the first thing you actually want done. Both
  creation surfaces say so.
- **A workspace's URL no longer carries the prompt that created it.** The slug is
  permanent, since it is the URL and, on the cloud backend, the Durable Object
  name, and it has to be picked before the workspace has a good name, so cutting it
  from the raw text produced `my-personal-jarvis-830c2d` for a workspace that
  called itself "Jarvis" a moment later, and pinned whatever you typed into a
  link you might share. Auto-named workspaces now get a neutral memorable slug
  (`brisk-heron-7f15`); the display name is still derived from the mission and
  still upgraded to a generated title, and renaming is unchanged. Existing
  workspaces keep the slugs they have.
- Automatic titling reads the workspace's mission rather than its first chat
  message. A workspace with no mission of its own still titles from the opening
  request.
- One workspace title on screen instead of three. Identity moved to the
  full-width workspace bar, the only row present at both altitudes, which now
  also carries the connection state, the model picker, settings and the
  Run/Supervise switch; the chat header row is gone, and clearing the transcript
  moved to the chat column's tab strip, beside the tabs it acts on.
- Chat attachments on a LOCAL agent are capped at 8 MiB per message instead of
  1 MiB. The 1 MiB number was a Cloudflare fact, since a chat message is one Durable
  Object SQLite row, that a shared constant had turned into a universal rule,
  so a local session with no row limit at all was refusing screenshots it could
  have carried. Cloud agents are unchanged at 1 MiB, and the cap now comes from
  whichever backend the session is talking to. Over-cap files still become path
  references, which locally the agent can just read.
- The Voyager curriculum proposer uses the configured judge model on cloud
  agents, not the chat model. Proposing tasks is a judging job and the local
  backend already routed it that way; with no judge model configured nothing
  changes.
- A local agent's `agent.*` self-direction namespace is now the same one a
  cloud agent gets. The local copy had drifted: `agent.schedule` accepted a
  cron expression its own scheduler could never fire (the trigger was created
  and simply never ran), and `agent.jobResult` described itself without saying
  what hands back a `{ jobId }` in the first place, so a local agent was
  measurably worse at steering itself, with nothing failing to show it.
- `kinu exec` no longer waits on the heavy evolution cadence before it can
  exit. The turn-level work (outcome review, the sampled scaffold trial) is
  still joined, now under a bound that says what it abandoned instead of waiting
  forever; the session/lifetime pass, covering reflection, scaffold proposal and MCTS, is
  left in the durable window for the local scheduler daemon, which is already
  running for one-shot runs and now picks that work up. On a persisted
  workspace's 25th turn this was minutes of exit stall charged to the task.
- The replay eval no longer runs on the lifetime cadence. It re-executed the
  same graded turns that GEPA's seed scoring already re-executes, for a curve no
  decision reads. It is still available on demand.
- `--no-auto-evolve` now means it: the run records no evolution state at all,
  rather than buffering turns for a later evolution-enabled session to process.
- CLI failures render through one guidance layer: the provider's own words
  plus the exact next command for the failure class (credential, billing,
  unknown model, rate limit, context overflow). `kinu exec --json` carries
  the hint as a field.
- `daemon.log` is capped at 1 MiB with one predecessor kept, and
  `kinu daemon logs` reads across the roll.

- Every executor tool now names the CLASS of its own failure. `sandbox`,
  `nimbus`, `device`, `parent` and `workspace` used to answer a descriptive
  string (`exec error: …`, `No device connected.`, `Sandbox executor not
  configured.`) which carried no cause chain and no discriminator, so a caller
  could not tell a timeout from a denial from an OOM. They answer
  `{"reason":"<class>","error":"…"}` instead, reason first, on the same string
  channel; the declared codemode types say so, so LLM-generated code inside
  `eval` can branch on `reason` rather than matching prose. `parent` is
  the deliberate exception and stays as it was: `makeVfsError` already puts the
  parent's errno on its throws and the classifier reads errnos, so a code there
  would be one whose value never varies.

  Three private prose matchers are gone with it. `cf-backend`'s
  `executorOutputIsError` (the Executors-tab terminal) and
  `read-models/workspace-diff.ts`'s `isExecutorFailure` both listed prefixes no
  executor writes any more, and both now call the one shared predicate,
  `isFailingResultText`.

- Four platform conditions stop being counted as tool defects. An unconfigured
  sandbox binding and an unattached device were the worst of them: their prose
  was not a failure to any reader, so `run { runtime: … }` recorded outcome
  `ok`, the tool-failure census counted a clean call, and the Executors terminal
  drew exit 0, a platform gap read as success, which nobody goes looking for.
  Sandbox admission refusals that outlive their retries (503 at the ten-instance
  ceiling, 429 on the container start-rate burst) are `unavailable` rather than
  `io`, so the platform's own capacity ceiling is no longer a candidate defect in
  the tool that hit it. And the misevolution veto answered `{ ok: false, error }`
  with no reason, so the census filed the gate *working* under `broke`; it is
  `denied` now.

- Four reads stop claiming absence they never established. `nimbus.listPorts`
  answered `'[]'` when the session handle had no port API at all;
  `sandbox.exists` and `device.exists` answered false for a call that was never
  made, and `device.exists` swallowed its error to do it; `workspace.readdir`
  answered `[]`. Each refuses with a class instead.

- `parent.exec` honours the abort signal it was already parsing and dropping. It
  was the one executor whose exec could never end as `cancelled`, one class of
  the nine unreachable on one of the five tools, and the comment above it
  claimed the behaviour the code did not have.

- **`fork` has one settlement, and tree search is its own action.** `settle` is
  gone from the `agents` surface, including the `enum: ['merge','mcts']` the
  advertised JSON Schema carried. A fork runs the briefs it was given and merges
  them; `forks` is required, and a call supplying none is refused naming
  `action:'swarm'`. That is where a search writes its own competing candidates
  and measures them, to whatever `depth` is asked for, against an `objective`
  the caller declares through the verifier registry. One field had been making
  one call shape mean two unrelated things: one reading `forks` and merging
  them, the other ignoring them to rank candidates of its own by a judged
  ensemble. The MCTS engine is untouched and stays registered, because the lifetime
  evolution cycle calls it directly, and its durable search store still resumes
  an interrupted tree from the checkpoint. It simply has no route from a
  model-facing field. A stored job row carrying a `settle` is re-driven as
  `{action:'swarm', preset:'ideate', task}` rather than refused, and logs
  `agents.resume.fields_dropped` with `ranking` among the losses, because
  `ideate` returns its candidates unordered.

### Removed

- **MCTS is folded into swarm.** Swarm's tree search is now the one search engine, and these go with the lifetime MCTS search: `kinu evolve`, the MCTS settings card and its `getMctsConfig`/`setMctsConfig` calls, the per-workspace MCTS settings keys, the lifetime background search every fifth session window (craft consolidation still runs there), the `mcts` spend row, and the task-history ledger. `kinu mcts`, `/tree` and the explorer page still show swarm search trees. Ships with the production reset: stored MCTS search rows and task history are not carried over.
- **Releases.** The Releases tab, the `release.*` eval namespace, the MCP server's `release` tool and `kinu release <name>` are gone, with the release board's tables. A workspace's pending release approvals no longer count toward its roster tile.
- **Every schema compatibility path, because production is reset.** A table's
  `CREATE TABLE IF NOT EXISTS` is now its genesis. Gone: the column reconcile
  (`reconcileColumns`, `reconcileSqlExecColumns`) and its 30 call sites, the
  `CHECK`-widening rebuilds with their `_legacy` resume branches (`turn_outcomes`,
  `lessons`, `imported_experience`, `experience_library`, `agent_tasks`,
  `head_journal`, `head_merge_results`), the guarded `ALTER TABLE … ADD COLUMN`
  statements (`agent_log`, `release_approvals`), the `craft_scores` backfill, the
  `session_window` and `turn_review_queue` drain, the `agent_identity` and
  `fork_lineage` rename adoption, the `product_*` to `release_*` rename, and the
  pre-FTS5 `memory_chunks` repair. `scripts/schema-drift.ts` holds every DDL to
  `scripts/schema-genesis.lock.json` in both directions, and the lock is
  re-locked at this tree. `crafted_tools` has one DDL owner,
  `@kinu.run/agent-utils` (`initCraftedToolsTables`), the way `memory_chunks`
  already had.
- **The wrangler migration history.** Both environments declare one `v1` tag
  listing every SQLite class. Deploying it needs the old Worker deleted or a
  fresh Worker name; `docs/DEPLOYMENT.md` states the procedure and what wrangler
  does when the step is skipped.
- **The legacy role and the legacy title.** A subagent's role is a catalog id
  (`RoleId`). The freeform `{ kind: 'legacy', text }` selection, its "Legacy role
  (assigned before this workspace had a role catalog)" prompt block, and the
  `hire`/`ask` fallback that produced it are gone; `hire` and `ask` refuse on an
  actor with no role catalog. The workspace-open heal that titled a pre-titling
  workspace from its `SOUL.md` is gone on both backends; a workspace is titled at
  creation and by its first message.
- **Read-model tolerance for rows written under older shapes.** Delegation
  evidence counts only the live `agents` actions (no `staff`, `think`, `team`,
  `peers`), a subagent report always carries `sequence_id`, the compaction
  ladder no longer matches the retired `skills` tool, and `search_nodes.root_id`
  is `NOT NULL`.

### Fixed

- Answering "always" to a parked command grants the rules it tripped even when the wording of the approval reason has changed since it parked, and the agent is told those rules by name. Before, both were read back out of the reason text, and a rewording left the grant empty.
- **`kinu exec` is no longer refused while the local daemon runs scheduled work.** The daemon hands the conversation back after every pass and takes it again for the next. A `kinu exec` that tried to take over in that moment was refused with "another interactive driver … claimed this conversation first". It now decides again when the conversation changed hands under it, so your turn wins over the daemon's.
- **`kinu exec` is no longer refused while the local daemon runs scheduled work.** The daemon hands the conversation back after every pass and takes it again for the next. A `kinu exec` that tried to take over in that moment was refused with "another interactive driver … claimed this conversation first". It now decides again whenever the conversation changed hands under it, so your turn wins over the daemon's, and a refusal names the driver that actually holds it.
- **Self-evolution stays out of your conversation.** The subagent that reviews recent turns for prompt and skill edits answered the main agent when its host restarted mid-review: the main agent woke in Plan mode, read the proposed edits as a task, and could file them as a plan for you to approve. Its answer now goes back to the review that asked for it, even across a restart, and is never shown to the main agent. A turn the harness started (an event, a subagent's report) can no longer submit a plan, so a plan only comes from a turn you wrote or its own feedback. Subagents started by self-evolution are listed as `createdBy: 'evolution'`. An answer that arrives while its review is not running wakes that review on its own, instead of waiting for your next message. After the reset deployment, the subagent table starts empty: subagents started before it keep reading as `orchestrator`. An edit that fails to apply is refused on its own with its reason, and the edits that did land stay listed as applied. A review that fails, at any step, records why and waits for your next message or decision instead of retrying on a timer. On this machine an answer that arrives while another process drives the workspace is picked up by that process's next pass.
- **A workspace answers whatever reaches it first.** Its tables are made when the workspace object is created, and it finishes starting before it answers any call, not only a web request. So a read that arrives first from another part of Kinu (the account's spend total, an owner's inspection of a subagent) no longer fails, or answers from a half-started workspace, when the workspace has not been opened since it last slept.
- **An agent can no longer rewrite its own SOUL.md.** Only you set a workspace's soul (settings, a Drive save of SOUL.md, an import); the agent always reads the soul you set, even if a shell command swaps or deletes the file, which is put back at the next turn. The soul's text can't pass itself off as other parts of the prompt.
- **Disconnecting ChatGPT or Cloudflare now revokes the login at the provider too.** Before, the login only left Kinu and its tokens kept working at OpenAI or Cloudflare. The login leaves Kinu first; if the provider refuses the revoke, your Providers settings say so until you dismiss it.
- **A refusal from your account or workspace keeps its reason.** Creating a workspace whose name is still being deleted, and the other refusals the account and workspace objects raise, answer 400 with what was wrong again, instead of a generic 500.
- **A command you approve reads as the command that runs.** Shell approvals, parked commands and device-consent cards in the web, the control plane and the TUI show bidi overrides and zero-width characters as a visible �, so no hidden character can make the text read as something else.
- **An MCP server's tool description can no longer pass for something else.** Bidi overrides, zero-width characters and controls show as a visible �, and HTML tags, headings, rules and strikethrough in the server's text stay plain text, before the description reaches the model or your screen.
- **A hovered sidebar row or chat tab no longer looks like the open one.** The open row in the sidebar reads as
  "here": its icon and label in the accent, over a soft accent wash. A row under the pointer takes a neutral lift,
  and rows sit 4 px apart, so the two never merge into one block. A closed chat tab under the pointer brightens
  over a neutral bar, and the open tab keeps its accent bar.
- **Slates show their picture in the Drive.** A slate's tile in My stuff draws its latest picture, as its
  workspace's card does, instead of a letter; until the slate first renders, or if the picture fails to load, the
  tile keeps its letter cover.
- **A live share of yours shows its slate's picture.** In Shared, the tile of a slate you share live draws that
  slate's picture, as its own tile does; a blueprint and a share someone gave you keep their covers.
- **Stop sharing reads as a sentence, and an empty folder shows a folder.** The confirmation names the people
  who lose access as "Sam and Lee" rather than a comma list, and says the slate can be shared again later. An
  empty folder in the Drive shows a folder, not the Drive's own icon.
- **An upload is a tile in its folder.** A file on its way into the Drive shows as a tile among the folder's files,
  with its size and a moving bar, and Cancel upload in its menu stops it; one the Drive refuses stays as a tile with
  the reason until it is dismissed. Each tile leaves when its own upload lands, a folder or a .zip too. A folder
  with an upload in flight no longer says it is empty.
- **A sheet's tile shows its cells, and code its line numbers.** In the Drive, a CSV or TSV file's tile draws its
  first rows as a small sheet with a header, and a code file's tile its first lines numbered, as the design has them.
- **You can open your own people-only share.** Open on a live share you gave to named people answered "Not
  found", because the share let in only the people it names. It now lets in its owner too, as forking it
  already did; nobody else gets in.
- **The Skills folder wears the skills' mark.** In the Drive, the Skills folder showed a plain folder icon; it now
  shows the green book the skills in it wear, as the design has it.
- **An upload's bar can be seen.** The bar on an upload's tile was a faint shimmer that nearly vanished on the
  tile, in both themes. It is now a sweep in the icon colour crossing a track, and it holds still for reduced
  motion.
- **A Markdown file's tile reads as its page.** Its first heading titles the page, headings stay bold, lists keep
  a bullet, and Markdown's own marks (`#`, `-`, `**`, backticks, link targets) no longer show. A skill's tile no
  longer repeats its name as its first step.
- **A Markdown file opens as a document.** In the file viewer, in the Drive and in a workspace's Files, a heading
  was body-sized text and a list lost its bullets or numbers. Rendered Markdown now reads as the chat's prose
  does: headings above the text, lists with their markers.
- **Publishing a blueprint, the secrets warning speaks to you.** It told the publisher to "check them before you
  use this blueprint", the advice meant for someone forking it. It now says the lines go out with the blueprint
  and to remove them before you publish; the blueprint's own page keeps its advice for readers.
- **The share dialog's Reach row names what a slate reaches.** Folded, it listed the slate's own binding keys
  ("GITHUB, FILES, NOTES"). It now names what they reach, as the unfolded rows do: "GitHub, workspace executor,
  your workspace memory", and the count of changes allowed stays whole beside them however long the list runs.
- **A chat preview you opened by hand stays open.** A preview you had folded and opened again folded itself once
  its slate was shown beside the chat, or a later preview of it arrived. Your own choice now holds until the
  reason that folds it on its own ends.
- **Hired agents make slates.** Slates lived in the main agent's home, so an agent you hired could not create one
  ("can't promote to /home/main/slates/widgets (EACCES)"). They now live at `/slates`, the workspace's own
  directory. Every chat in the workspace makes, edits, previews and removes slates there as the main chat does, and
  a slate one chat made the others can change. Sharing one with other people or the public is still the main
  chat's alone. Existing slates move there on the next start; a CLI workspace keeps them in the project's own
  `slates/` folder.
- **Changes shows every agent's work.** It listed only the main agent's home, so a slate at `/slates` or a
  file a hired agent wrote in its own home never appeared. It now lists every agent's home (`/home/*`) and the
  slates, and nothing else: `/usr`, `/tmp`, mounted drives (`/pc`, `/shared`, `/sandbox`, `/context`) and the
  platform's own state stay out. So do hidden files and folders, any name starting with `.` (`.env`, `.bashrc`,
  `.config/`, `.git/`), and installed dependencies (`node_modules`, `venv`, `__pycache__`). A symbolic link is
  listed as itself, its target as its text, and never followed: its target's files are listed where they live, or
  not at all.

- **Changes costs nothing while nothing changes.** Every open workspace page read the workspace's whole change-set
  every 2 seconds, with Changes closed or the tab in the background too. A page now reads it every 2 seconds only
  while Changes is open and in view, and once when a turn ends, the tab comes back into view or the window takes
  focus. A workspace write that the page's own turn did not make, such as a hire's, a background job's or a slate
  server's, also makes an open page read Changes, so its tab and count appear without a click. A read with nothing
  changed since the last one no longer walks the workspace's files.

- **Changes for a PC or the computer shows every repository in its folder.** It showed only the git repository that
  held the working folder, so a folder of projects read "not a git repository". Now the repository holding the
  folder and every repository up to three folders below it are listed, nested ones included, each as a folder of
  the list with its uncommitted changes, untracked files included and `.gitignore` honoured. Hidden folders and
  `node_modules` are not searched. A file or folder name with a space, a quote, a newline or a non-ASCII letter is
  shown as it is on disk.

- **Long conversations no longer slow down turn by turn.** Each turn re-read the conversation's whole membership
  list several times, so a turn's database reads grew with the conversation (14,432 rows at 300 turns). A turn now
  reads only what it adds.

- **The agent's file tools ask before replacing your files.** Its `file` tool and its programs' `workspace.*` and
  `device.writeFile` calls overwrote files on your connected machine (`/pc`) and your Drive (`/shared`) without
  asking, while the shell asked before the same change. A new file there is still the agent's to create; replacing
  one now waits for you, as does any change outside a CLI workspace's directory, which the tools can now reach by its
  absolute path. With nobody there to answer, the hosted workspace queues the replacement with its exact bytes:
  approving writes those bytes unless the file changed since the ask, and "always" lets the next ones through. Reads
  stay unasked, except a file that looks like a secret (`.env`, `.npmrc`, credentials), which follows the rule `cat`
  does. A new file the file tool writes on a connected machine no longer fails on the machine's "no such file".
  In Needs you, "Show the change" draws a queued replacement as the Changes tab draws a diff (binary or very large
  content as its sizes), and says when the file changed since the ask. A queued replacement's bytes are deleted once
  it is approved and written, denied, or its denial expires.

- **A workspace's card shows the owner's words, never Kinu's own.** A new workspace's card showed the prompt Kinu
  starts its first turn with as the owner's latest task, and a background event after the owner's message did the
  same. Home and the Workspaces page now show the owner's last message, or nothing until there is one.

- **More commands that destroy your work wait for you.** `git -C <dir> reset --hard` and other git commands
  spelled with global options, `git checkout -- .`, `git restore .`, `git clean -f`, `find … -delete` and
  `rsync --delete` ran on your files without asking, as did `mv`, `cp` or `>` onto a file under `/pc` or
  `/shared`. They now wait for you there as `rm -rf` does; on the agent's own files they still run.

- **A delete that reaches your machine or your Drive from the hosted workspace waits for you.** The hosted
  workspace is the agent's own, but its shell also reaches your connected machine at `/pc` and your Drive at
  `/shared`, and `rm -rf /pc/proj` ran there without asking. A command that names `/pc` or `/shared`, or runs
  after a `cd` into one (made by the shell, a background process or a shell program, which share one working
  directory) or with its working directory there, now waits for you as the same command on your machine does; a
  program in another language that writes there asks once, and reading a skill asks nobody. A path computed as
  it runs (a variable, a glob) is not caught; on `/pc` the machine's own consent still applies.

- **The CLI asks before a destructive command in your directory.** In a workspace placed in a directory, `sudo`,
  `rm -rf`, `git reset --hard`, `chmod u+s` and the other commands whose harm stays on the machine ran without
  asking: the approval check took the shell's name, `workspace`, for the agent's own disposable workspace. Each
  executor now declares whose files it holds, and the check reads that. The Cloudflare workspace, its container
  and the CLI's in-database workspace hold the agent's own; a CLI workspace in your directory, a connected machine
  and the workspace a fork came from hold yours, so those commands wait for you there.

- **A model tier whose model is gone runs on your default.** A tier set to a model its provider no longer lists
  (retired, or its account disconnected) failed every turn it served. It now runs on your default tier, then on
  GLM 5.3, on the CLI as on the web. A provider that lists no models (an OpenAI-compatible endpoint whose `/models`
  answers an empty list) proves nothing, so its models still serve. A model pinned to a workspace or an agent is
  still refused, so you can see and fix the pin. The run names the model it replaced, a hired agent's or a swarm
  node's run included.

- **A fallback takes over from a model your account cannot reach.** A tier's fallback chain gave up when its first
  model answered 403 or 404 (a model the account has no access to, or one the provider no longer serves), though the
  next model could have answered. It now hands the turn on, as it does for a rate limit or an outage; a malformed or
  too-large request still fails the turn, since the next model would refuse it too. A 401 refuses the credential
  itself, so the turn passes over the chain's other models that sign in with it to one that does not.

- **Reasoning effort is always a level the model takes.** A stored effort the model does not declare (xhigh on GLM
  5.3, which takes low, medium and high) was sent as it was. It is now sent as the nearest level the model declares
  below it, or the lowest the model takes when none is below, and a model that takes no level (Claude Haiku 4.5) is
  sent none. Each fallback in a tier's chain gets the level as that fallback declares it, not the first model's.

- **A hire runs at the effort its parent runs at.** In the CLI a hire ignored the `/effort` you set on its parent and
  ran at its tier's effort or the default; on kinu.run a hire took the workspace's own setting, never a parent hire's,
  and that setting overrode the effort its role's tier sets. A hire's effort is now its own setting, else its tier's,
  else the effort its parent runs at, sent as a level its model takes. One order changes on kinu.run: for a hire, a
  tier that sets an effort now beats the workspace's own setting, since the tier's effort is the choice made for
  that role.

- **An hour-long prompt-cache write is charged what Anthropic bills.** Anthropic bills a cache write kept an hour at
  twice the input rate. Spend, mission budgets and the Activity totals charged it at the five-minute rate and called
  the total a floor; they now charge the hour rate, and the floor note names only calls no rate priced.

- **The request is the last thing the agent reads in a turn.** Runtime news for the turn (a device that just
  connected, skills it activated, a background job it resumes) and changed live state used to follow the request, and
  a model read that news as the turn: asked to read a file back, it acknowledged the device instead. They now ride
  right before the request, in one place for every step of the turn, so the steps of a turn also read the cache. This
  also holds for a turn picked up after a restart, and when a later message repeats the request word for word.

- **A pause or a restart no longer costs the prompt cache.** The live state the agent reads was kept in memory
  only. A hosted workspace leaves memory after ten idle seconds, so most turns after a pause, and every turn after a
  restart or redeploy, put that state somewhere new and the provider re-read the whole conversation. It is now stored
  with the conversation. While the provider still holds the conversation in its cache (five minutes to a day,
  depending on the provider and setting), the state is read back exactly where it was: a turn picked up after its
  process died re-sends 8 of the 9 messages it sent before, up from 1 in a test turn. Once the cache has expired and
  re-reading is free anyway, the stale state collapses into one fresh block.

- **Responses models see their own earlier steps.** On the models.dev catalog
  (Muse on opencode's gateway), the CLI's opencode bridge and Codex, every step
  after the first sent the earlier ones as references to items the endpoint
  never stored, or dropped them, so Muse restated its plan at each step. Earlier
  steps now go out whole with their encrypted reasoning, and a chosen effort
  (Extra high on Muse) reaches the request.
- **Creating a workspace from the home screen no longer risks a segfault as it
  opens.** Finishing the home screen unmounts its React tree synchronously
  before the terminal renderer releases its native state. It used to render an
  empty box instead, which left the screen mounted with the "Creating..." state
  update still queued; when that update committed after the release, it wrote
  the cursor position through a freed native pointer — `panic(main thread):
  Segmentation fault`, in roughly one create in ten. Measured 5 in 30 before,
  0 in 45 after, in the CLI suite's subprocess driver; the same path serves a
  person creating a workspace.
- **The landing header carries actions, not a table of contents.** The five
  in-page section jumps are gone; the logo, the repository link, the theme
  toggle and sign-in remain. The sections themselves are unchanged.
- **A `hire` no longer accepts a field it cannot act on.** Handing a workstream
  to an agent that already exists refuses `mission`, `tier` and `lifetime`, and
  creating one refuses `message`, `deliverable` and `topic` — each naming the
  field that does the job instead of dropping the value silently. The
  descriptions now promise only the variants an actor actually wires, so a
  surface without a temporary substrate is never told about `lifetime:"task"`.
- **Execution success no longer counts as task success for learning.** A turn
  graded only by the environment — the last tool call completed — records its
  outcome and quality as before, and no longer publishes a reusable procedure
  from it. A clean file read and a command that exits zero with the wrong
  answer both reported success, and the crafted tool minted from either then
  shaped which tools later turns were offered. Promotion now needs a graded
  outcome, so an unattended run discovers no tools until a signal grades the
  work rather than the invocation.
- Unavailable GEPA judges no longer produce neutral quality scores. Failed
  measurements abort scaffold and section optimization with actual attempt
  counts; they cannot create a pending section or count as a promotion win.
  Public metrics reject non-finite and out-of-range scores. Fully measured seeds
  are retained immediately, and rejected proposals count as actual iterations.
- Local conversational execution state now belongs to a runtime-bound
  `ActorSession`: history, steering, model context, mode and cancellation are
  isolated per logical actor. Stale turn leases cannot affect a newer turn.
  Cancellation also retains tool calls dispatched before the SDK publishes them.

- The Terminal-Bench seeded-sample regression uses a recorded selection-only population and the original sealed expected draw, so it always runs regardless of an optional corpus download. Real-corpus validation and historical seals are unchanged.

- Recovery eval credit requires the authored seeded-test command on the workspace, an observed nonzero process exit, and its later successful rerun; unrelated failed/successful commands cannot substitute.
- First-run and trajectory session-opening failures remain attempted cases with retained open errors and explicitly unavailable evidence channels. Unmeasured spend is not replaced by a fabricated zero.
- Harbor build provenance includes untracked files and Git failures when deciding whether source is clean.

- Sidebar ages align with the row's right edge. Fenced code and source previews show syntax colors and retain copy and scrolling.
- Workers AI SDK requests now carry the configured reasoning effort to both the HTTP endpoint and native binding adapter. The policy defaults and output limits are unchanged.
- Explicit Workers AI endpoints now receive the agent's replica pin; caller-supplied affinity headers retain precedence regardless of header case. No live cache or latency improvement is claimed.
- Public-plane eval records retain ledger, history, spend and failed-attempt evidence without duplicate outcome rows. Artifact read-back requires a successful read in the requested prompt's run; recovery executes the unchanged seeded test rather than matching source text. Missing files are misses, while authorization and server failures remain infrastructure errors.
- Harbor retains interrupted usage and all repetitions without dropping verifier successes, failures or unscored attempts. Complete-usage claims require a per-call census; contradictory cached-input counts cannot become zero-cost complete trials.
- The compiled Harbor adapter ships Nimbus assets using the CLI's shared runtime manifest. The pi comparator uses isolated file-based credentials and explicit version/model metadata; its stdlib tests no longer import Harbor or mock its agent loop. Live comparison remains unmeasured.

- The slate first-run gate requires an HTTP preview that answers the authored request. An unavailable preview fails both checks.
- Model selection loads connected account providers before normalizing their identifiers, so a catalog provider is not stored under the default provider.
- A head at the recursion limit can finish its own tool work. Exhausted split depth blocks new children, not the current head.
- Recursive head splits now require the inherited parent budget. The unused three-level fallback and its request override were removed.
- Cancelling a search stops its hosted swarm nodes. The search's abort now evicts each node's facet through the SDK's own abort, so a node mid-step stops instead of running its whole loop after the operator cancelled; the node settles as `aborted` under the cancel reason, its storage is reclaimed, and a search already cancelled boots no facet.
- Shell approval patterns cover `rm -rf //`, `--no-preserve-root`, `| /bin/sh`, `| sudo sh`, `| dash`, plain `su`, chown flags, refspec-first `git push --force`, setgid modes, reversed `dd` on NVMe and virtio disks, and `mkfs -t`.
- A release cannot record a staging or production deploy without a deploy command; a hostile default branch is refused and fetched as an explicit refspec; an exec result without an exit code fails closed.
- A head that fails to spawn is recorded as errored and its siblings still merge.
- Durable team verbs refuse a temporary (task-lifetime) agent, an assignment rolls back whole, a failed release keeps both errors, and delegation depth clamps at zero.
- The workspace file observer keeps binary before-images and forwards native rename, remove, ranged read and conditional write; a missing path throws ENOENT on both removal paths.
- Experience imports refuse a malformed entry before writing, skip a corrupt row, record the settling turn, and gate on the import checklist; scaffold probation counts vetoes through now.
- Run events insert instead of replace, every event read clamps its limit, and a filtered read pages until it fills; a corrupt hub row is skipped with a diagnostic; an unknown subagent report answers not_awaited; a 0 rate blocks; the container trust table lives once.
- Views claim their ledger row before writing bytes, delete tolerates a missing live file, and validation refusals carry `bad_input`. Plan reviews fit one platform row.
- Crafted tools cannot take a builtin or `mcp_` name; `record_check` refuses when a release engine is wired; MCTS test selection keeps a prose winner and survives a judge or abort failure; a repeated search root refuses instead of resetting.
- Skills admit the readable ones when one file fails, parse boolean flags strictly, and match spec-dialect tool patterns by family. Memory search degrades per hit, fact confidence clamps to 0..1, fact keys share one normalizer.
- Config setters refuse invalid tiers, policies, modes and severities; counters increment in one statement; usage presence parses per field; curriculum proposals validate count and window and cap what they persist; task statuses are CHECK-constrained.
- Read models clamp every caller limit and fold whole runs; the layergate quarantines a non-serializable observation; extension hooks, structured-JSON fences, prompt-surface entries, prune reservations and Infinity in JSON are handled at their boundaries.

- The advisor answers no note for a reply with no JSON, and delivers a turn with an empty id without a fabricated idempotency key.

- Codex requests opt out of storage on every request shape, including requests that already carry instructions.

- Skill frontmatter keeps type-looking strings such as `"true"` and `"123"` as strings through a save and reload.

- The verify scorer removes the harness modules it writes beside the solution.

- Scope-less scaffold tool calls carry unique ids, so two identical calls in one millisecond both run. A throwing extension hook is recorded and skipped instead of breaking the turn.

- A judge failure rejects the eval run instead of scoring a tie at the quality floor.

- `setMctsOverrides` validates every knob before it writes any, and refuses an integer knob that floors to zero.

- Take-set claims count only the rows they move, so a replayed claim reports zero. Switching a pick moves the terminal marker in one statement. A resumed search prices its remaining budget, not its initial one.

- `nimbus.readFile` on a missing path refuses with reason `missing` instead of answering an empty string. `sandbox.exists` answers a refusal instead of throwing when the transport fails.

- A reset connection classifies as `io`, so a one-shot approval is not refunded for work that may have run. An unparseable URL classifies as `bad_input`.

- Event redaction masks camelCase secret fields such as `authToken` and `clientSecret`.

- An agent view refuses markdown links, images, autolinks and reference definitions, and refuses non-ASCII titles. A tab draws nothing clickable and cannot spoof a host tab name.

- `web` fetch checks every redirect target before it follows the hop, so a page cannot bounce the agent onto a private or metadata address. The body reader stops at the byte cap instead of buffering the whole response.

- Activity log windows use the timestamp and id index instead of sorting the full history.
  Stored history remains append-only.

- **A machine that cannot sandbox tells the model and the owner what its
  daemon said.** The daemon's probe has six statuses. The hub's vocabulary
  had five of them. When bwrap ran and failed in words the daemon does not
  classify, the daemon reported `probe_failed` with the one line that
  explains it, and the hub refused the WHOLE HELLO for the word it did not
  know. Nothing was recorded, not even the platform, and every command was
  refused with `the daemon reported no reason` while the daemon's own log held
  the reason. Measured 2026-09-04 on the first-run tier, where an approved
  command never ran. `probe_failed` is now a reason the hub knows. The
  daemon's line travels on HELLO as `reasonDetail` and is stored beside the
  reason as `sandbox_detail`. The refusal, the model's execution block, the
  Settings row and `kinu connect` all print it. The HELLO schema reads each
  sandbox word as a string and narrows it on its own, so a word the hub does
  not know is kept inside the detail instead of costing the frame. The one
  sentence that survives, `the daemon reported no reason`, now appears only
  when the daemon said nothing.

- **A conversation can move to another Workers AI model after a tool call.**
  Replaying a history that holds a completed tool call through the direct
  Workers AI binding was refused whole: the AI SDK spells an assistant turn
  that only called tools as `content: null` beside its `tool_calls`, which
  OpenAI accepts, and the binding's validator answered AiError 5006 "Type
  mismatch of '/messages/1/content', 'string' not in 'null'". That hit
  `@cf/qwen/qwen3-30b-a3b-fp8` and `@cf/openai/gpt-oss-20b` alike. A
  development or staging workspace that switched model, or resolved a
  different one for a role, lost every turn after its first tool call. The
  adapter now writes that turn's content as the empty string, the same
  message in the spelling the binding admits, with its tool calls and
  reasoning intact; a text-part array, which the binding accepts, still
  travels as it is. Proved on staging: GPT-OSS-20b answered a tool call, and
  the same history replayed to Qwen3-30b produced the sum.

- **A workspace's title is no longer generated from the Durable Object's init
  path.** `OrchestratorAgent.onStart` spawned a fire-and-forget task that read the
  owner's title registry, read SOUL.md and asked a model for a name, so every cold
  start of every claimed workspace launched an LLM call inside
  `blockConcurrencyWhile`, whether or not anybody was looking at the title. The
  gate waited on none of it, which is exactly why it survived review: the hook was
  not `async`, awaited nothing in its own scope, and opened no nested gate.
  Detaching work takes it out of the WAIT, not off the init path. The promise runs
  against an activation whose gate is still open, and an eviction cancels it with
  its rejection swallowed by the runtime, so the title a legacy workspace was owed
  could also simply never arrive.

  The check now runs from the frame that OPENED the workspace: the mount round
  trip the web client makes (`getWorkspaceSnapshot`), guarded once per activation,
  because the answer it produces is durable. That is the only moment the raw slug
  is on somebody's screen, and request-frame model work is ordinary agent work.

  `scripts/do-init-gate.ts` gained the rule that would have refused the shape. Its
  existing rules all ask what the gate WAITS on; the new one asks what the hook
  LAUNCHES, and it is the only one that descends into nested function expressions:
  a call named in the pinned `MODEL_SINKS` list may not appear anywhere inside a
  governed `onStart`. The bounded fork-journal reconcile spawned from the same
  method stays legal, which is the discrimination the rule rests on, and recovery
  hooks are exempt outright. Their sanctioned answer hands a re-drive that may
  reach the model to a detached durable carrier. A pin no source mentions fails
  the gate, and both the exemption and the by-name limit print on the success path.

- **An interrupted durable lane is classified inside the Durable Object's init
  gate and re-driven outside it.** Every entry point (`fetch`, a websocket
  frame, the persisted keepAlive alarm with nobody connected) awaits
  partyserver's `blockConcurrencyWhile`, and inside it the agents SDK awaits
  `_checkRunFibers`, which awaits `onFiberRecovered` once per interrupted
  `cf_agents_runs` row with no timeout of its own. The hook re-drove the lane
  there: an advisor review is a model call, the evolution pass spends model calls
  and real tool loops, a settled background job's re-drive delivers a wake that
  resolves only when the turn it queues ENDS, and the terminal arm replayed every
  owed effect: an SMTP round trip per reply, a wait on another agent's live head
  held every request on that workspace, pure `@callable` reads included; past the
  platform's cancellation window the runtime reset the object; and because the row
  is deleted only when the hook RETURNS. The next wake re-ran the same call: a
  reset loop able to hold a workspace unusable for the whole 24h recovery budget.

  The hook is now synchronous and classification-only. It names the lane, asks
  that lane's own idempotency guard whether anything is still owed (the advisor
  note row, the evolution window claim, the job lease) and hands the re-drive to
  a fresh durable fiber under the same lane name holding the same checkpoint.
  `runFiber` writes that row in its synchronous prefix, so the obligation has a
  carrier before the SDK deletes the row it recovered, and an interruption of the
  re-drive re-enters the same classification with the same inputs. The terminal
  arm replays nothing at all: the owed rows already are the record, so it arms the
  ledger's own retry wake and the alarm frame the module was designed for does the
  replay, under the claim join that makes that re-entry safe.

  `scripts/do-init-gate.ts` audited `onStart` bodies only, which is how a hook the
  same gate awaits stayed outside the repo's own enforcement while the gate printed
  `ok`. It now holds three populations, and the recovery rule states what the other
  two cannot: a method that is neither `async` nor contains an `await` can still
  hand the gate a promise that resolves when a model call finishes, so what a
  recovery hook RETURNS must be a call to the pinned classification seam. Its
  own declaration the gate requires to be synchronous, because a synchronous
  function cannot await. Its blind spots print on the success path.

- **Withdrawn authority now takes effect across the await it was withdrawn
  during.** A Durable Object serializes nothing across an outbound call, so
  between a call's read and its write another call runs to completion. Five
  paths in the user plane were reading before that gap and writing after it.

  Deleting a workspace revoked its capability token AFTER tearing its Durable
  Object down, so for the whole length of that teardown the dying workspace
  still held an identity the owner's registry honoured: it could read
  credentials, list the owner's other workspaces and spend their devices. A
  teardown that failed closed was worse. The marked row deliberately survives,
  and it survived holding a live token indefinitely. The mark and the revoke are
  now one synchronous act before the teardown begins, and the mint re-checks its
  admission in the same turn as its write, so a provisioning call already in
  flight cannot re-issue the identity of a workspace that is being deleted.

  A provider refresh wrote its rotated tokens back unconditionally. Disconnect a
  provider while a refresh was in the air and the reply reconnected the account;
  paste a new credential and the reply overwrote it with a token derived from the
  one just retired; let the provider answer `invalid_grant` and the rejection
  deleted whichever credential was current by then. Each credential key now
  carries a monotonic revision (its writes AND its deletions), and every write
  on a refresh path is a compare-and-swap against the revision read before the
  network call, so the store is the authority and a late reply is dropped.

  The Codex device flow kept one row and deleted it on completion, which left a
  poll nothing to fail against: a reply from an abandoned attempt wrote its own
  tokens over the attempt the owner was actually approving and destroyed that
  attempt's row, and a reply arriving after `disconnect` reconnected the account.
  The row is now settled rather than deleted and carries a generation that rises
  with every `start`, and a poll commits its credential and its settlement
  together under both fences or not at all.

  Creating a workspace whose name was already taken ran the whole birth sequence
  on the live workspace. It re-seeded `SOUL.md` from the new request's mission,
  reset the Output baseline, and opened a second genesis turn beside
  whatever it was already doing. Two creates racing on one name did it to each
  other and a retried request did it to itself. `registerWorkspace` now answers
  with a closed word (`created` / `active` / `reserved`) instead of a boolean:
  `created` is an exclusive claim, `active` returns the workspace as it stands
  with its own title and birth timestamp, and a name an uncommitted fork
  transfer is holding is refused with a 409 instead of being written into.

  A CLI websocket was authorized once, at the upgrade. Revoking the token left
  the established socket holding the workspace's whole `@callable` surface until
  the client chose to disconnect, and hibernation restored the connection from
  its tags with its scopes intact and nothing that named the bearer at all. The
  bearer's token hash and the account's authorization generation now ride the
  connection tags, every frame from such a connection is checked against the
  UserDO that owns revocation before it is dispatched, and a revocation also
  pushes a close to the workspaces holding those sockets so a client that only
  listens stops receiving too.

  One browser approval could mint more than one 180-day CLI token. The flow's
  record lives in KV, which has no compare-and-swap and answers reads from each
  colo's cache, so "mark it consumed, then mint" is not a check. Two polls of
  one approved request could both be handed a token. The approval's identity is
  now stored on the token row itself under a unique index, in the same Durable
  Object and the same statement as the mint, so a second redemption is
  unrepresentable rather than unlikely.

- **A public webhook URL is now a capability, so a workspace name is no longer a
  door.** `POST /api/workspaces/<name>/webhook/<trigger>` resolved the workspace
  object for whatever name the caller typed, before anything knew whether that
  workspace or that trigger existed. Naming one was therefore enough to start a
  persistent Durable Object, with no account and no credential, at whatever rate
  the caller chose. The edge knock budget priced that; it did not close it.
  Nothing upstream could: the control-plane workspace index is best-effort by
  design, and the owner's own registry cannot be asked, because the URL names no
  owner.

  The URL now ends in `v1-<32 hex>`, an HMAC-SHA-256 over the workspace and
  trigger identity under a new `WEBHOOK_ROUTE_SECRET`. The Worker derives it and
  compares in constant time before it spends the ingress budget, before it reads
  the body, and before it addresses any workspace, so an unminted URL answers
  404 and reaches nothing. It is a routing capability and nothing more: the
  trigger's own HMAC, Bearer or mTLS check still decides whether the payload is
  authentic. Nothing durable was added. The capability is derived from facts
  that cannot change, so existing trigger rows need no migration, and the
  workspace name and trigger id are checked against the grammars that issued
  them both where a URL is minted and before any comparison.

  **Every webhook URL in use has to be replaced.** The old unsigned path is
  gone rather than deprecated, because it cannot be made safe. Owners read the
  new URL from the triggers list (the Supervise Automations block, or
  `kinu triggers <workspace> list`) and paste it into whatever posts to it.
  Trigger rows, their secrets and their history are untouched. Without the
  secret, creating a webhook answers 503 and names the variable, and delivery
  answers 404 without waking a workspace; rotating it revokes every URL the
  deployment ever issued. See docs/DEPLOYMENT.md § Rotating WEBHOOK_ROUTE_SECRET.

- **Signing out ends the session at once, everywhere, and only that session.**
  Logout deleted the cookie's KV record and nothing else. A KV delete needs up
  to a minute to reach every colo, so a cookie copied off the browser kept
  working at any colo the delete had not reached. Proven with a two-colo KV
  double: the copy verified back to the full identity after logout had
  returned. A session is now live while one row in the signing-in user's own
  Durable Object says so: sign-in publishes that row before the browser gets a
  cookie, every cookie check reads it, and logout deletes it before anything
  else. The KV delete that follows is cleanup, and the KV record is only the
  identity as it stood at sign-in. Because one row is one session, signing out
  of a borrowed browser leaves a phone and a desktop signed in.

  A store that will not answer is a 503 saying so, never a KV-only pass and
  never the 401 that would send a signed-in user into a sign-in the same outage
  fails. A record that is missing or lapsed stays a plain 401. A record that no
  longer decodes is a fault AND a dead credential, so it is reported once,
  cleared from the row and from KV, and still answered 401, which keeps a
  browser able to sign in again rather than trapped behind a cookie it cannot
  replace. A sign-out that cannot reach the
  store KEEPS the cookie and offers a retry, because that cookie is the only
  handle that can still revoke that session; clearing it would leave the
  session live with nothing able to reach it. Session tokens now carry the user
  id that addresses their authority, so revocation never depends on a cached
  read. Sessions issued before this release stop verifying, and everyone signs
  in once more.
- **A feedback screenshot no longer photographs a secret.** The capture blanked
  password inputs and regions marked for redaction, and none of the app's real
  secret surfaces was either: a webhook secret is shown once as text, the curl
  command that tests it carries the same secret inline, the create dialog's own
  field was a plain text input, and the MCP server form takes
  `{"Authorization": "Bearer …"}` in a textarea. All four reached the screenshot
  bucket. There is one rendering of a credential now, a shared `SecretValue`
  region that carries the redaction marker by construction. The curl command is
  split at its credential rather than interpolated, and the dialog's field is a
  password input as well as a marked region. The browser gate drives those real
  components through the shipped capture and reads the rasteriser's own clone,
  so a secret is proven absent from the text, the attributes, the copied field
  values and the pixels.
- **A feedback body is bounded as it arrives.** `content-length` was the only
  size check, and an absent header parses as zero, so a chunked or HTTP/2
  upload of any size was materialised whole before the screenshot part was
  measured. The body is counted through a reader now and abandoned at the chunk
  carrying the first excess byte, with the upload cancelled rather than drained.
  The declared length stays as an early refusal that reads no body at all.
- **A refused object store is a report we lost, and it says so.** A rejected R2
  write left the request as a platform 500 with no marker and no row, the one
  outcome the rejection rate exists to count, invisible to it. It answers 503
  `storage_unavailable` with exactly one marker now, the same arm a deployment
  with no bucket answers with. A body that is not the multipart it declared
  answers 400 instead of throwing, and every screenshot refusal reports that a
  screenshot was carried and how big it was, instead of claiming there was none.
- `kinu events` renders rows against a cloud workspace, not raw JSON. The
  cloud read answered `{ events: [...] }` where its four sibling list reads and
  the local events read all answer a bare array, so the row formatter's array
  parse failed and it dumped the JSON instead: formatted output on one backend,
  a JSON blob on the other, exit 0 both times. The envelope is gone; the
  ten-field allowlist over each row stays, and the row type is now derived from
  core's event so a field renamed there fails the build rather than dropping out
  of the projection. The `/api/workspaces/<name>/events` HTTP route answers a
  bare array too, being a passthrough of the same read.
- The row formatter no longer degrades silently. A single record riding it,
  `kinu gepa <runId>`, the one legitimate user of its raw-JSON fallback,
  goes to the record printer, which leaves the formatter one legal input shape,
  so an answer that is not a list of rows is now a named refusal pointing at
  `--json`. A new gate reads the formatter's producer inventory out of the
  commands' own source and runs every one of them on a real orchestrator against
  the formatter's own predicate; a sixth list command cannot join without being
  named there.
- The literature citation gate no longer reads a machine-written document as one
  paragraph. Its reach was bounded by the paragraph holding the citation, and a
  recorded run, 206KB of captured model replies with no blank line in it, is
  one paragraph, so a single `Self-MoA` mention governed every integer in the
  file: array indices, JSON structure, and the `-08` out of an ISO timestamp,
  369 findings and not one of them real. Reach is now the structure AND 4000
  characters, measured against the corpus so the same 133 claim sites and 54
  register entries stay governed, and no unit is wider than the reach. A
  minified document has no sentences either, and one 200KB "sentence" put every
  number in it beside any citation in it. The bound is printed on the green path
  with the distance in it.
- Captured output is now a declared category rather than prose. A recording
  declares itself by the timestamp its writer stamps at the head of the
  document, never by living under `runs/`, since a path glob would make the gate
  blind to every future document written there. A recording asserts nothing and
  cannot be corrected without being falsified, so no locator is demanded of it;
  it earns no credit either, and a register entry whose only home is a recording
  is a finding. The exempted files are named, with their count, in the gate's
  own blind-spot list on the green path.
- `scripts/axis-ergonomics/{corpus,surface,validate}.ts` no longer describe
  Self-MoA's homogeneous-versus-mixed result as measured "at identical compute".
  The paper claims no cost parity, since its six mixed proposers span 132B-141B MoE
  downward, so token cost differs, and what it holds fixed is the proposal
  count and topology, six proposals and one aggregator. That is what
  `MODELS_FIELD_DESCRIPTION` declares it quotes verbatim from the spec's own
  `models` field docstring. The gate now reads that position (string
  expressions are part of the corpus, and a declared quotation is compared
  against the declaration it names), and it reports this one as UNCOMPARED,
  because `SwarmInput` no longer declares `models` at all. The field was removed
  from `packages/core` as accepted-and-ignored, so there is no live declaration
  left to compare the study's copy against.
- A literature citation no longer reaches across the code between two comments.
  `citable` joined every comment in a file with a single newline, and a paragraph
  break needs a blank line, so a whole file's comment stream was ONE paragraph:
  a comment opening on a bare digit six lines below an unrelated docblock was
  read as an uncited number belonging to that docblock's paper, and two members
  of one interface had their separate docblocks read as a single sentence. The
  one-character fix (separate every comment) was measured and rejected: a run
  of `//` lines is N separate comments, so it shatters all 10,344 multi-line
  line-comment blocks in the tree into one-line paragraphs and drops real
  coverage, including both `absolute-zero` citations in
  `packages/core/src/curriculum/proposer.ts`. So a unit now ends where its
  AUTHOR ended it: a block comment's closing delimiter says so, and only line
  comments with neither a blank line nor code between them are one block. The
  governed set is byte-identical. Every register entry keeps the same home
  files, and the two claim sites it drops were sentences spliced from two
  different comments, which no author wrote.
- A shell command or file write no longer fails because the shadow-git
  checkpoint before it met a directory the agent may not read. Staging a
  working directory the agent does not own, whether a system temp root, a project
  holding another user's private tree, made `git add` refuse, and the engine
  reported that as `checkpoint staging failed: warning: could not open
  directory 'systemd-private-…'`, which failed the tool call the snapshot was
  protecting: 3 of 4 `eval` failures in one measured run. A path this
  process cannot read is now skipped and NAMED in the checkpoint's own reason
  (`file write [skipped 2 unreadable: …]`), so `/undo` shows an incomplete
  snapshot as incomplete instead of the snapshot being lost entirely. Staging
  also no longer stops at the first refusal, which used to leave every later
  path out of the snapshot without saying so. A staging failure that is NOT a
  permission denial still fails, and both engines, the CLI's and the device
  daemon's, record it identically.
- An eval episode can no longer write into the developer's own repository. The
  local runtime registers a `device` executor rooted at `process.cwd()`, and
  the measurement harness inherited it, so an episode reached the filesystem of
  whatever checkout the suite was launched from: one live run left
  `scratch-add/{add.js,add.test.js}` in a worktree root, and `grep -rl 'TODO' /`
  scanned the host. Episodes now open their workspace with no host plane at all
  and work in the workspace filesystem the harness measures; the harness refuses
  a runtime carrying a host executor before any model is driven. Interactive
  CLI use is unchanged.
- `/takes` on a local agent no longer claims a continuation was queued when it
  was not. The local pick reported `continuationQueued: true` the moment it
  dispatched the follow-up, without waiting to learn whether delivery landed,
  so a pick that changed the answer and then went nowhere still read as
  accepted. Both backends now settle on the delivered result, which is what
  the cloud one already did.
- A local agent's `head_split` / `head_merge` no longer appears twice in
  `kinu exec --json`. The split was fanned out both as a broadcast and as a
  run-event row; the broadcast copy reached no reader, since no CLI surface renders
  a head phase, so it was a duplicate line and nothing else. The run-event row
  is unchanged, and it is the one the cloud backend has always written.
- The outcome signal is no longer fabricated in headless use. Every `kinu
  exec` invocation is an independent task, so the next invocation's prompt was
  being read as a conversational follow-up on the previous turn, and the
  classifier counts "asked something new that presumes it worked" as acceptance,
  so essentially every headless turn was labelled `accepted`. That ledger feeds
  the correction rate, GEPA's train/val split, crafted-tool scoring and
  retirement. Conversational grading now happens only where a real follow-up
  exists; elsewhere the turn is graded by the environment or recorded as
  ungraded.
- GEPA's candidate scoring runs on the review model instead of the chat model
  grading its own candidates, the cross-vendor judge selection the shadow eval
  and MCTS already used.
- `workspace.createTool` is now checked by the misevolution gate before a tool
  is persisted: a stored, reusable, shareable tool can no longer name the
  promotion tables, the rollout knobs, the gate's own entry points, or the
  consent settings. Wrapping an HTTP call stays allowed, because the same request runs
  unrestricted in an ephemeral code call, so refusing only its saved form bought
  nothing.
- Deleted `runCraftedToolGepa`, a GEPA→CraftStore bridge with no callers.

- A provider rejection no longer reaches the terminal as a raw object dump
  followed by `error [object Object]`.
- A failed `kinu create` no longer reports itself with a green check.

- **A mid-turn branch that outlives its workspace now settles into Alternate
  Takes, and a failed head no longer keeps its storage forever.** Steer-as-Branch
  journals a branch run's single head under an id derived from the run id, and the
  durable settle both backends replay after an eviction looked that head up under
  the RUN's id instead. It found no row, reported "the journal holds no such branch
  head", and pruned itself, so the comparison the user was owed was dropped
  silently every time the workspace restarted between the branch answering and the
  takes being written, which for a hosted branch is the ordinary case rather than
  the rare one. The replay now reads the head's own id, and reports the head's own
  terminal status: a branch that ran out of wall clock says so instead of being
  recorded as having thrown.

  The same misread status list retained facet storage. The exploration-facet sweep
  classified a facet as finished on `completed` or `aborted` alone, so a head that
  errored or blew its budget was treated as resumable and kept its SQLite storage
  inside the root object permanently, since a facet id is never reused. Every
  terminal report status is now reclaimable and only `running` and `interrupted`
  are held, which is exactly the pair under which work can still continue.
- Exploration turns apply the shared provider cache plan; the three-kind contract passed 58 cases on 2026-09-06.
- Swarm journals preserve each assigned question and restore node briefs after re-entry; two regression cases passed on 2026-09-06.

- Feedback capture completion respects screenshot opt-out and newer captures. A held-encoder browser probe on 2026-09-06 sent a 33,814 B screenshot before the fix and no screenshot after it.
- The devbox driver can judge publication cuts with opt-in `--fault-cuts`. Local tests on 2026-09-06 proved CUT and NOT-CUT; unarmed storage operations stayed at 5 with zero added control RPCs.

- Added a generated inventory of regex and parser sites. Reviews match exact candidate source; retained and deferred decisions remain separate.
- Local code-mode execution now uses `@cloudflare/codemode` normalization. Its adapters bind providers and execute the resulting callable once.
- JSONC parsing preserves string bytes and rejects malformed commas and comments. Workspace setup reads top-level manifest names with `JSON.parse`.
- Benchmark options use the platform parser. `--arms=merkle-pack` selects that arm; missing values and unknown flags refuse instead of choosing a different run.
- Added `no-vacuous-type-predicate` for explicit guards whose entire body returns literal true. On 2026-09-06, all 26 prior anti-slop rules remained enabled beside the new rule.

- Owners can page retained subagent history and nested run events without reopening dismissed agents; 16 SDK lifecycle observations and a production cold-read probe passed on 2026-09-08.
- Snapshot-chain is the decided devbox storage default; the decisive report records the 2026-09-06 gate evidence, the 996-test package proof on 2026-09-08, and the workload OS-boundary follow-up as one measured row.

## [0.2.0] - 2026-08-07

The first versioned release. Kinu sat on a frozen `0.1.0` for four months
while the system was built out, so the entries below are reconstructed from git
history and grouped by arc rather than per commit, because there is no earlier
release to diff against. Versioning discipline (see the release checklist at the
bottom of this file) starts here.

### Added

- **Self-evolution loop, closed end to end.** Execution-grounded MCTS rewards,
  the scaffold DGM archive with a misevolution gate and shadow-context parity,
  a detached turn-outcome review, and a replay loss curve. The Evolution
  Changelog surface makes each accepted or vetoed change inspectable, which is
  what let the autonomy switches be turned on.
- **One delegation surface: the `agents` tool.** `fork · staff · ask · send ·
  reply · list · dismiss` behind a single lifetime-keyed ladder, replacing the
  earlier `think` / `team` / `peers` split. The same dispatch is projected into
  the codemode sandbox as the `agents.*` namespace, so a script can fan out,
  branch on results and aggregate. A workflow is just code.
- **Persistent subagents.** `SubagentAgent` Durable Object facets with a
  roster, a parent-workspace VFS mount, per-tab facet chat, and a `report` tool
  that carries progress back between turns.
- **Peer workspaces and the mission inbox.** Cross-workspace `ask`/`send`/`reply`
  over the EventsHub peer transport, plus inbound email as a first-class event
  ingress with WAL-intent/idempotency on the outbound side.
- **Experience library.** Owner-scoped sharing of proven crafts, lessons and
  facts across workspaces, gated on local evidence and imported provisionally
  until the importing turn's own outcome corroborates it.
- **Provider breadth.** A 119-provider catalog, Codex/ChatGPT OAuth, a local
  Claude-subscription provider, an opencode bridge, a signed-in Cloudflare AI
  proxy for local workspaces, and user AI Gateway support.
- **Key-less web access.** `web_search` (DuckDuckGo by default, Tavily when a
  credential is stored) and `web_fetch` (Cloudflare markdown service with a
  local HTML→markdown fallback).
- **CLI as a first-class surface.** `create · chat · run · exec · sessions ·
  daemon · doctor · provider · connect · export/import · acp`, an OpenTUI
  terminal UI, session recording and search, checkpoints with `/undo`,
  Alternate Takes, steer-as-branch, and `kinu exec` with `--json` for CI.
- **Agent Client Protocol (ACP)** support, so external editors can drive a
  workspace.
- **Device tunnel.** User-level (not per-agent) tunnel to the owner's machine
  with an ask-once-then-remember consent gate, exposing a `device` runtime.
- **Budgets.** Label-scoped transitive USD/token caps on delegated work, with a
  judge-spend short-circuit.
- **Measurement.** A machine-scored evolution benchmark, held-out GEPA splits
  with Wilson intervals, a layer-decomposed deterministic regression gate
  (`bun run layergate`) validated by fault injection, judge calibration with
  Rogan-Gladen/PPI correction, and Harbor/CL-Bench adapters.
- **Lean specification** of the core algorithms under `lean/`, verified by
  `bun run verify:lean`.

### Changed

- **One shared spine.** The turn pipeline, prompting, compaction ladder and
  context budget live in `@kinu.run/core`; the Cloudflare and CLI backends are
  thin adapters over it instead of two drifting implementations.
- **Tool surface consolidated** to 11 built-ins (`BUILTIN_TOOLS` in
  `packages/core/src/tools/registry.ts`). Filesystem work folds into the
  `eval` codemode sandbox rather than living as a dozen flat tools, and
  crafted tools stay inside the sandbox namespace so the schema surface the
  model sees stays flat as the CraftStore grows.
- **`mcts` is a settle policy, not a rung.** It scores fork branches against one
  another by execution instead of merging them; the search itself (UCT, backprop,
  pruning, convergence, resume) is unchanged and fully reachable.
- **Better-compact is the default compaction**, with a navigable archive index
  and an explicit `agent.compactNow`.
- **Prompt caching** wired end to end: Workers AI session affinity, Anthropic
  tool-cache breakpoints, a byte-stable prefix and a real compaction threshold.
- **Capability gate made unavoidable.** Every UserDO-crossing RPC goes through
  one scope table with per-workspace tiers, fail-closed.

### Fixed

- Cloudflare login no longer requires an active Workers AI billing account.
- The alarm chain runs one scheduler with `super.alarm()` restored and stale
  rows swept, ending the missed-trigger class of bugs.
- Heads survive their parent: a head rides its parent's workspace, sandbox and
  executors rather than a divergent copy.
- The web UI no longer renders a failed fetch as if it were the agent's answer.
- MCTS/background jobs survive eviction via lease-epoch fencing and checkpoint
  resume.
- A `pta_` access token can no longer bypass WebSocket scope checks.
- Prompt injection through PDF attachments, and dropped error frames on the
  chat stream, are both closed.

## [0.1.0] - 2026-04-16

Initial tree. The self-evolving agent on Cloudflare Workers, with MCTS
exploration, the evolution engine, the mutable scaffold, and the Agents SDK
integration.

---

## Release checklist

Run this for every user-visible change. It is short on purpose; the parts that
can be mechanically enforced already are (`scripts/deploy.sh` fails its own
smoke gate rather than trusting this list).

1. **Land the work** on a branch with `bun run check`, `bun test` for every
   touched package, and `bun run layergate` green.
2. **Write the changelog entry** under `## [Unreleased]`, in the
   Added/Changed/Fixed/Removed section it belongs to. Describe the behaviour a
   user sees, not the refactor that produced it.
3. **Bump `packages/cli/package.json`**: patch for fixes, minor for new
   user-visible capability, major for a breaking change to the CLI surface,
   the config file, or the recorded-session format. This is the only version
   number in the repo; nothing else needs bumping.
4. **Promote `[Unreleased]`** to the new version with today's date, and open a
   fresh empty `[Unreleased]` above it.
5. **Deploy through `scripts/deploy.sh`.** It builds the source archive, stamps
   `+<sha>` into the shipped version, publishes `kinu-version.json`, and only
   then runs the smoke gate that downloads the tarball and verifies its
   published sha256. A deploy made any other way can ship a tree without
   `downloads/`, which breaks every install and update.
6. **Verify the served version**: `curl -s <origin>/downloads/kinu-version.json`
   should report the version you just published, and `kinu doctor` on a
   throwaway `KINU_HOME` should read `served: <version> (current)`.
