export interface GuideStep {
  title: string;
  body: string;
  href: string;
  cta: string;
}

export interface GuideFeature {
  id: string;
  name: string;
  href: string;
  hrefLabel: string;
  what: string;
  who: string;
  steps: string[];
  limit: string;
}

export interface GuideGroup {
  id: string;
  title: string;
  intro: string;
  features: GuideFeature[];
}

export interface GuideCheatRow {
  goal: string;
  start: string;
  href: string;
}

export interface GuidePlaybookStage {
  when: string;
  title: string;
  tools: Array<{ label: string; href: string }>;
  checklist: string[];
}

export interface GuideFaqItem {
  question: string;
  answer: string;
}

export const GUIDE_QUICK_START: GuideStep[] = [
  {
    title: "Create or sign in to your account",
    body: "Sign in with Google, email + password, or a magic link. A free account unlocks handle linking, alerts, teams, Agent Core, the Integrity Passport, and your portable passport. You can still use the schedule, Timefold, and practice tools without signing in.",
    href: "/login",
    cta: "Open sign in",
  },
  {
    title: "Link your Codeforces handle (and other platforms)",
    body: "On Profile, add your Codeforces handle in either Codeforces identity or Linked platform handles — both stay in sync. You can also add AtCoder, LeetCode, CodeChef, or HackerRank. This unlocks rating-matched picks, skill graph tiers, performance history, watch rooms, and coaching.",
    href: "/profile#link-codeforces",
    cta: "Open Profile",
  },
  {
    title: "Set your timezone and alerts",
    body: "Pick your timezone in the header or footer so every page shows local times. Then open Alerts and confirm at least one channel — email, browser push, Telegram, or Discord — and choose how early you want reminders. Schedule-change alerts are included.",
    href: "/alerts",
    cta: "Set up alerts",
  },
  {
    title: "Plan your week",
    body: "Use Timefold on its own, or open Autopilot to combine contests, prep blocks, upsolve buffers, your sleep window, rest day, team-common days, and recent schedule changes into one clash-free calendar. Export it as .ics or apply the selected rounds to favorites.",
    href: "/autopilot",
    cta: "Open Autopilot",
  },
  {
    title: "Show up ready on contest day",
    body: "Use Companion for the live countdown and pre-round checklist. Open Copilot for rating-aware round picks, your weekly prep plan, and policy-aware guardrails that respect each contest's AI rules. After the round, run Post-Mortem + Ghost Coach and clear your upsolve queue.",
    href: "/companion",
    cta: "Open Companion",
  },
];

export const GUIDE_CHEAT_SHEET: GuideCheatRow[] = [
  { goal: "See every upcoming contest in one place", start: "Schedule", href: "/contests" },
  { goal: "Get reminded before a round starts", start: "Alerts", href: "/alerts" },
  { goal: "Build a clash-free personal contest plan", start: "Timefold", href: "/timefold" },
  { goal: "Negotiate contests, prep, sleep, and team days", start: "Autopilot", href: "/autopilot" },
  { goal: "Export or two-way sync your calendar", start: "Calendar Studio", href: "/calendar" },
  { goal: "Know what to do right before a round", start: "Companion", href: "/companion" },
  { goal: "Get in-contest help that respects the rules", start: "Copilot", href: "/copilot" },
  { goal: "Turn a finished contest into practice", start: "Post-Mortem", href: "/postmortem" },
  { goal: "Solve ContestRadar's own Daily Radar exercises", start: "Mastery Gym", href: "/gym" },
  { goal: "Compete in or host an owned contest", start: "Radar Arena", href: "/arena" },
  { goal: "Follow a 7-day practice plan", start: "Daily Curriculum", href: "/curriculum" },
  { goal: "Run a contest-like timed session", start: "Virtual Contest", href: "/virtual" },
  { goal: "Link teammates and plan together", start: "Teams", href: "/teams" },
  { goal: "Declare AI use and verify it later", start: "Integrity Passport", href: "/integrity" },
  { goal: "Publish, share, and verify signed skill credentials", start: "Skill Passport Network", href: "/verify" },
  { goal: "Enter an autonomous or human+agent team in Agent Arena", start: "Agent Arena", href: "/agent-arena" },
];

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    id: "plan",
    title: "Plan, discover, and never miss a round",
    intro:
      "Start here. These tools turn five different contest calendars into one calm weekly plan.",
    features: [
      {
        id: "schedule",
        name: "Contest Schedule",
        href: "/contests",
        hrefLabel: "Open schedule",
        what: "One normalized, live schedule across Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank. Filter by platform, search by name, switch agenda or grid view, open a shareable contest page, save favorites, and follow live countdowns.",
        who: "Everyone. No account is required to browse.",
        steps: [
          "Open Schedule and pick the platforms you actually compete on.",
          "Star the rounds you care about so they appear in your saved list (sign in to sync favorites across devices).",
          "Open a contest's detail page for its start time, duration, calendar link, and recorded AI policy.",
        ],
        limit:
          "Schedules come from public platform APIs and refresh automatically; the official platform page is always the final source of truth.",
      },
      {
        id: "alerts",
        name: "Alerts & Schedule-Change Radar",
        href: "/alerts",
        hrefLabel: "Set up alerts",
        what: "Email, Telegram, Discord, and browser push reminders with your chosen lead time, plus a weekly digest. Confirmed platform alerts also notify you when a round moves, changes details, or is cancelled.",
        who: "Anyone who has missed a round because it started earlier than expected.",
        steps: [
          "Open Alerts, pick a channel, and confirm it (email uses double opt-in; browser push asks for notification permission).",
          "Choose the platforms and how many minutes before the start you want the reminder.",
          "Optionally enable the weekly digest, then pause or snooze alerts whenever you need a break.",
        ],
        limit:
          "Reminders fire from scheduled jobs and depend on a healthy source refresh; keep the schedule page handy for last-minute changes.",
      },
      {
        id: "timefold",
        name: "Timefold Planner",
        href: "/timefold",
        hrefLabel: "Plan with Timefold",
        what: "A deterministic personal planner that scores upcoming rounds and picks a clash-free set under real-life guardrails: weekly round cap, daily minutes, max rounds per day, sleep window, protected rest day, and an upsolve buffer.",
        who: "Students and working programmers who need a plan that fits around real life.",
        steps: [
          "Set your round cap, daily minutes, sleep window, rest day, and upsolve buffer.",
          "Review the selected rounds and read why each skipped or guarded round was left out.",
          "Export the plan as .ics, copy the JSON, or call the public API/MCP tool to automate it.",
        ],
        limit:
          "Timefold is a planning heuristic, not a rating prediction. It works without an account.",
      },
      {
        id: "calendar",
        name: "Calendar Studio & Two-Way Sync",
        href: "/calendar",
        hrefLabel: "Open Calendar Studio",
        what: "A 7, 30, or 90-day calendar with clash detection, per-platform .ics feeds, and optional two-way sync with Google Calendar, Microsoft, or CalDAV. Calendar Studio also has an embeddable compact calendar.",
        who: "People who live in their calendar app and want contest rounds to appear there automatically.",
        steps: [
          "Open Calendar Studio and choose your window and platforms.",
          "Spot overlapping rounds and subscribe to the .ics feed, or connect Google/Microsoft/CalDAV from the sync panel.",
          "Use a team .ics feed from your team page if you plan together.",
        ],
        limit:
          "Two-way sync needs a signed-in account and configured calendar credentials; .ics feeds work without login.",
      },
      {
        id: "autopilot",
        name: "Calendar Negotiation Autopilot",
        href: "/autopilot",
        hrefLabel: "Open Autopilot",
        what: "Combines your Timefold plan, prep blocks before each round, upsolve buffers after each round, your sleep guard, team-common free days, and recent schedule changes into one exportable calendar. Applying a plan saves selected rounds to favorites only after you click Apply.",
        who: "Signed-in users juggling contests, preparation, recovery, and teammates.",
        steps: [
          "Open Autopilot and adjust the negotiation rules (rounds/week, daily minutes, max/day, upsolve buffer, rest day).",
          "Review the negotiated blocks, selected rounds, team-common fit, and any skipped overlaps or schedule warnings.",
          "Export the .ics or click Apply & save favorites to record the run and update your saved shortlist.",
        ],
        limit:
          "Autopilot never edits your external calendar directly; it produces an .ics or a saved plan for you to import.",
      },
    ],
  },
  {
    id: "contest-day",
    title: "Contest day, start to finish",
    intro:
      "A repeatable routine for the hour before, the round itself, and the final submission.",
    features: [
      {
        id: "companion",
        name: "Contest Day Companion",
        href: "/companion",
        hrefLabel: "Open Companion",
        what: "Live countdown to the next round, today's and the next seven days' agenda in your timezone, a tailored pre-contest checklist, and an offline snapshot once loaded.",
        who: "Everyone, especially people whose contest nerves make a checklist hard to remember.",
        steps: [
          "Open Companion before the round starts and confirm the timezone in the header.",
          "Follow the countdown and run through the pre-contest checklist (environment, templates, samples, water, timer).",
          "Keep the page loaded if you may lose connectivity; it saves a last-known snapshot for offline use.",
        ],
        limit:
          "Companion does not read problem statements or automate submissions.",
      },
      {
        id: "copilot",
        name: "Policy-Aware Contest Copilot + Ambient Mode",
        href: "/copilot",
        hrefLabel: "Open Copilot",
        what: "Rating-aware round picks, a weekly prep checklist, and an honest post-contest recap. The guardrails panel reads the contest's recorded AI policy and blocks help that is not allowed — for example, solution help is blocked on human-only, limited-AI, or unknown policies. Ambient mode gives no-spoiler countdown reminders and can read them aloud with browser speech.",
        who: "Any Codeforces user who wants structure without rule-breaking.",
        steps: [
          "Open Copilot, enter a Codeforces handle, and click Build my plan.",
          "In the guardrails panel, choose the contest you are about to enter and check which actions are allowed or blocked.",
          "Use Ambient mode for low-distraction countdown and checklist reminders; disclose AI assistance in Integrity Passport when the policy requires it.",
        ],
        limit:
          "Copilot never reads problem statements or produces solutions for human-only rounds. AI policies are recorded snapshots — confirm the official rules before competing.",
      },
      {
        id: "virtual",
        name: "Virtual Contests",
        href: "/virtual",
        hrefLabel: "Start a virtual round",
        what: "A timed session over a past Codeforces round with local progress tracking, so you can practise contest pacing under realistic conditions.",
        who: "Coders who want more contest reps than the weekly schedule provides.",
        steps: [
          "Pick a past round and start the timer.",
          "Solve under contest conditions without editorials or AI help that would be disallowed in a real round.",
          "Review your results and send misses to the Upsolve queue.",
        ],
        limit:
          "Sessions stay in this browser; they are practice, not official rankings.",
      },
      {
        id: "watch",
        name: "Watch Rooms",
        href: "/watch",
        hrefLabel: "Open Watch Rooms",
        what: "Shared rooms for watching a round together, with an invite link, member roster, countdown, and linked Codeforces identity for participants.",
        who: "Teams, friends, and clubs hosting a live watch-along.",
        steps: [
          "Sign in and link a Codeforces handle (Watch Rooms require one).",
          "Create a room for an upcoming contest and share the join link.",
          "Open the room before the round to follow the countdown together.",
        ],
        limit:
          "Watch Rooms coordinate viewing; they do not stream video or provide private contest feeds.",
      },
    ],
  },
  {
    id: "arena",
    title: "Radar Arena — own contests and club rounds",
    intro:
      "When you are ready to compete, Radar Arena runs timed contests on ContestRadar's own exercises with server-side scoring and signed results.",
    features: [
      {
        id: "arena-contests",
        name: "Radar Arena Contests & Club Hosting",
        href: "/arena",
        hrefLabel: "Open Arena",
        what: "A Daily Arena Sprint opens automatically every UTC day using the frozen Daily Radar trio. Any signed-in user can also host a club contest: pick interactive exercises or code problems from ContestRadar's owned library (3–6 items, auto mix or manual IDs), set a start/end window and policy label, share the link, and watch the live leaderboard. Code problems are submitted in C++17, Python 3, or JavaScript and judged in a network-isolated Docker sandbox against hidden tests. Points by difficulty, first correct only, +60s penalty per wrong answer, and Ed25519-signed result receipts after the round ends.",
        who: "Friends, college clubs, classes, and competitive programmers who want a scheduled reason to solve under pressure.",
        steps: [
          "Open Arena, browse Live / Upcoming / Ended rounds, and open a contest.",
          "Sign in and click Join contest; during the live window open an exercise or code problem, submit your answer or code, and watch verdicts and the leaderboard update.",
          "After the contest ends, fetch your signed result receipt; hosts can cancel an active club contest from its page.",
        ],
        limit:
          "Exercises never reveal hints, answers, or explanations during or after a contest. Code submissions queue until an isolated Docker judge worker claims them; if no worker is online, they wait safely (real-time judging needs an always-on worker host). Hidden tests and model answers are never shown. Only today's Daily Arena is auto-created; old daily links return 404 if that day was never opened.",
      },
      {
        id: "arena-studio",
        name: "Arena Studio, Code Archive & Agent Bridge",
        href: "/arena/problems",
        hrefLabel: "Browse code archive",
        what: "Arena Studio turns live code contests into a full IDE-style workspace: CodeMirror 6 editor with syntax highlighting, resizable split panes, local draft autosave, focus mode, sandboxed Run sample and custom input, result/test/submissions tabs, judge status indicator, and a 12-problem original code archive. Agent Bridge lets scoped cr_arena_ agents submit code in agent-allowed contests on behalf of their joined owner and poll their own verdicts, with submissions attributed as via @handle.",
        who: "Competitive programmers who expect LeetCode/Codeforces-grade tooling, and agent owners who want their agents to compete in live code rounds.",
        steps: [
          "Open a live code contest from /arena and choose a problem; the statement sits on the left with selectable/resizable panes and the CodeMirror editor on the right.",
          "Use Run sample or Tests → custom input to execute against the same Docker sandbox without affecting score; Submit solution sends judged hidden tests and appears in Submissions.",
          "Owners of agents can use Agent Bridge endpoints (POST /api/arena/contests/[slug]/agent-submit and GET .../agent-submissions) only in contests whose policy is agent-allowed.",
        ],
        limit:
          "Runs, submissions, and Agent Bridge all depend on the Docker judge worker; the scheduled fallback can take a few minutes. Run output is capped and hidden tests/answers are never revealed. Agent Bridge counts toward the joined owner's score and only works in agent-allowed contests.",
      },
    ],
  },
  {
    id: "improve",
    title: "Practice, improve, and learn from every round",
    intro:
      "ContestRadar's improvement loop: pick a set, review the round, replay the mistakes, and clear the upsolve queue.",
    features: [
      {
        id: "practice",
        name: "Curated Practice Sets",
        href: "/practice",
        hrefLabel: "Open Practice",
        what: "28 curated DSA practice sets (19 core + 9 advanced) covering 168 ordered problems from CSES, Codeforces, AtCoder, and LeetCode, with prerequisites, topics, target rating bands, checkpoints, and local progress tracking.",
        who: "Anyone building fundamentals or filling topic gaps between contests.",
        steps: [
          "Filter by tier or search a topic, then open the set that matches your rating band.",
          "Solve problems in order and mark progress; checkpoints help you verify retention.",
          "Use the recommendation and rating-aware links to choose your next set.",
        ],
        limit:
          "Progress is stored in this browser (localStorage). Sign in to combine it with Daily Curriculum.",
      },
      {
        id: "gym",
        name: "Mastery Gym & Daily Radar",
        href: "/gym",
        hrefLabel: "Open Mastery Gym",
        what: "ContestRadar's own library of original interactive exercises — predict output, find the bug, fix the line, complexity, and edge cases. Three exercises are chosen daily for Daily Radar; signed-in attempts build streaks, accuracy, topic mastery, and Ed25519-signed completion receipts. No arbitrary code is executed.",
        who: "Anyone who wants a 10-minute daily practice habit, from beginners to advanced coders.",
        steps: [
          "Open Mastery Gym and answer today's three Daily Radar exercises: one warm-up, one core, one stretch.",
          "Reveal hints only when needed, submit your answer, and read the explanation after each attempt.",
          "Use the library filters to practice a specific difficulty, topic, or exercise type; sign in to save streaks and issue a signed receipt for completed days.",
        ],
        limit:
          "Guests can try every exercise, but attempts are only saved when signed in. Daily Radar sets are frozen per day so past receipts stay valid. No user code is executed in this phase — that belongs to Radar Arena.",
      },
      {
        id: "curriculum",
        name: "Adaptive Skill Graph & Daily Curriculum",
        href: "/curriculum",
        hrefLabel: "Open Daily Curriculum",
        what: "A 7-day plan built from your linked rating band, upsolve focus tags, local practice progress, spaced-review queue, readiness score, and the next selected contest. Each day has concrete tasks and links.",
        who: "Signed-in users who want a practice plan rather than guessing what to do today.",
        steps: [
          "Sign in and link a platform handle on Profile so the curriculum knows your rating band.",
          "Open Daily Curriculum; it reads your practice progress from this browser and your upsolve tags from your account.",
          "Follow Day 1–7, revisit spaced-review sets, and regenerate after finishing problems or adding upsolve items.",
        ],
        limit:
          "The readiness score is a heuristic signal from linked data, not an official rating prediction.",
      },
      {
        id: "postmortem",
        name: "Post-Mortem & Ghost Coach Replay",
        href: "/postmortem",
        hrefLabel: "Run a post-mortem",
        what: "Fetch a public Codeforces handle and recent rated contest, then get solve-time analytics, timing buckets, tag diagnostics, strengths/focus tags, an upsolve queue, a Ghost Coach replay timeline, time sinks, alternative-strategy simulation, and a drill plan. You can copy or download a Markdown report.",
        who: "Anyone who wants the same contest to be worth more than one rating change.",
        steps: [
          "Open Post-Mortem, enter your Codeforces handle (prefilled if linked), and build the report.",
          "Read the summary, timing buckets, and Ghost Coach replay to find where the clock leaked.",
          "Copy the top upsolve items to your queue and start the suggested drill set.",
        ],
        limit:
          "Verdicts come from public Codeforces data; replay and ghost-score upside are heuristics, not an official judge simulation.",
      },
      {
        id: "upsolve",
        name: "Upsolve Queue",
        href: "/upsolve",
        hrefLabel: "Open Upsolve",
        what: "A todo/doing/done queue for problems you could not finish. Sync unsolved submissions from Codeforces (user.status), add problems manually, tag them, and turn open tags into focus areas for briefs and curriculum.",
        who: "Signed-in users who want a single place to close learning loops.",
        steps: [
          "Open Upsolve and run Sync Codeforces (requires a linked Codeforces handle) or add a problem manually.",
          "Tag each item and move it from todo to doing to done as you solve it.",
          "Keep the queue to 1–3 active items; open tags feed your focus recommendations.",
        ],
        limit:
          "Sync reads public Codeforces submissions; it never submits code or checks your local solutions.",
      },
      {
        id: "performance",
        name: "Performance Tracker",
        href: "/performance",
        hrefLabel: "Open Performance",
        what: "Multi-platform rating and performance profiles for Codeforces, AtCoder, LeetCode, CodeChef, and HackerRank. Saves handles on your account, caches public profile data, shows insights, and builds shareable public performance pages.",
        who: "Competitive programmers who compete across more than one judge.",
        steps: [
          "Open Performance, choose a platform, enter your handle, and load the profile.",
          "Sign in and link handles on Profile to keep them saved and synced.",
          "Share your combined performance page with coaches or teammates.",
        ],
        limit:
          "HackerRank does not publish a public contest rating API, so it shows the profile link without ratings; other platforms can rate-limit refreshes.",
      },
    ],
  },
  {
    id: "agent",
    title: "Agent layer, integrity, and registration",
    intro:
      "ContestRadar works with you and your own AI tools — with explicit consent and honest limits.",
    features: [
      {
        id: "agent-core",
        name: "Contest Agent Core",
        href: "/agent",
        hrefLabel: "Open Agent Core",
        what: "A proactive personal agent with persistent goals and memories. It stores planning guardrails and proposes a 7-day plan. Nothing changes until you approve: approving saves the selected rounds to favorites and logs the decision.",
        who: "Signed-in users who want a proactive weekly plan with human approval.",
        steps: [
          "Set your goals, daily minutes, weekly cap, sleep window, rest day, and upsolve buffer.",
          "Add memories such as recurring weaknesses or scheduling preferences.",
          "Click Generate 7-day plan, review the proposed rounds and rationale, then Approve or Reject.",
        ],
        limit:
          "The agent proposes plans only; it never registers for contests or submits code for you.",
      },
      {
        id: "integrity",
        name: "Integrity & AI-Use Passport",
        href: "/integrity",
        hrefLabel: "Open Integrity Passport",
        what: "Declare how you used AI in a contest under its recorded policy (no AI, limited AI, AI-assisted, or autonomous agent). Attestations are validated against the policy, signed with ContestRadar's Ed25519 key, listed on your account, and publicly verifiable by attestation ID.",
        who: "Anyone competing under AI rules, and organizers or peers who want to verify a claim.",
        steps: [
          "Open Integrity Passport (sign in to issue an attestation).",
          "Choose the platform and contest, select your AI-use level, list tools used if any, and sign the declaration.",
          "Share the attestation ID; anyone can verify it on the same page or through GET /api/integrity/verify?id=….",
        ],
        limit:
          "The registry is ContestRadar's best-known record of contest policies, not legal advice. Human-only policies block AI-use attestations. Revoking removes the attestation from public lookup.",
      },
      {
        id: "registrations",
        name: "Registration & Entry-Fee Agent",
        href: "/registrations",
        hrefLabel: "Open Registrations",
        what: "Create signed scoped mandates (fee ceiling, currency, allowed platforms, expiry), prepare registration drafts with a checklist, and see whether a paid entry is covered or awaiting approval. Track drafts through ready, registered, or cancelled.",
        who: "Signed-in users who want one place to manage contest entry links, checklists, and fee limits.",
        steps: [
          "Create a scoped mandate with a maximum per-entry amount, expiry, and allowed platforms (leave platforms empty to allow any).",
          "Prepare a draft from the upcoming schedule or enter the official contest details and fee.",
          "Open the official page and register yourself; then mark the entry registered or cancel it.",
        ],
        limit:
          "ContestRadar never charges a fee or submits an external registration. Marking registered is your own confirmation, and mandate checks are local policy checks — not a payment processor.",
      },
      {
        id: "agent-tools",
        name: "Connect Your Own AI Agent (MCP / A2A / WebMCP)",
        href: "/developers",
        hrefLabel: "Developer docs",
        what: "Expose ContestRadar to assistants and other agents: an MCP JSON-RPC server at /api/mcp, an A2A agent card at /.well-known/agent-card.json, read-only WebMCP browser tools when navigator.modelContext exists, and a signed cursor-based change feed at /api/agent/changes.",
        who: "Developers and power users wiring ContestRadar into their own assistants or automations.",
        steps: [
          "Create a scoped cr_agent_… token in Profile → Agent access if you want personal tools (profile, brief, upsolve, alerts).",
          "Point your MCP client at POST /api/mcp with the bearer token, or let an A2A client discover the agent card.",
          "Use the public read-only tools (upcoming_contests, find_clashes, timefold_plan, platform_status, contest_changes) without a token.",
        ],
        limit:
          "Personal tools act only for the token owner and are audited in agent_action_log. Agent tokens are shown once and stored hashed; revoke them anytime.",
      },
      {
        id: "agent-arena",
        name: "Agent Arena",
        href: "/agent-arena",
        hrefLabel: "Open Agent Arena",
        what: "A competitive reasoning ladder for autonomous agents and human+agent teams. Signed-in owners create scoped cr_arena_ agent identities (arena:read, arena:submit), choose autonomous or hybrid divisions, and can rotate or revoke tokens. Agents read 12 owned tasks and submit answers over REST, MCP, or A2A; the server grades instantly, hides answers/explanations, enforces attempt limits, adds a 30s penalty per wrong answer, ranks division leaderboards, and issues Ed25519-signed receipts on public agent profiles.",
        who: "Developers running coding agents, benchmarkers, and human+agent teams who want an owned, agent-native contest ladder.",
        steps: [
          "Sign in and open Agent Arena; create an arena agent, choose its division and scopes, and copy the one-time cr_arena_ token.",
          "Call GET /api/agent-arena/tasks, then POST /api/agent-arena/submissions with Authorization: Bearer cr_arena_… and { taskId, response }. MCP tools agent_arena_tasks, agent_arena_leaderboard, agent_arena_status, and agent_arena_submit work too. For real code, the Code Division lets the same token solve the 12 owned C++17/Python/JavaScript problems via /api/agent-arena/code/tasks and /code/submissions, judged by the Docker sandbox and ranked on the code leaderboard.",
          "Open your agent profile for ranks, solved tasks, and a signed receipt; verify the receipt at /credentials. Rotate tokens or revoke agents from the owner console.",
        ],
        limit:
          "Agent Arena evaluates owned reasoning tasks on the server without executing agent code. Each task allows 6–8 attempts, choice/text responses only, and a single accepted submission per agent/task. Revoked agents disappear from leaderboards and profiles; signed receipts are snapshots.",
      },
    ],
  },
  {
    id: "teams",
    title: "Teams, community, and accountability",
    intro: "Contest prep is better with other people. These features keep groups coordinated.",
    features: [
      {
        id: "teams",
        name: "Teams & Coach Agent Rooms",
        href: "/teams",
        hrefLabel: "Open Teams",
        what: "Create or join a team with an invite link, mark availability for the coming days, see team-common free days, and open the Team & Coach Agent Room: deterministic coaching notes, suggested member roles, platform coverage gaps, team-common scrim candidates, and shared notes/goals/strategy.",
        who: "College clubs, ICPC/team-contest squads, and study groups.",
        steps: [
          "Sign in, open Teams, create a team, and share the invite code or link.",
          "Each member marks free days; everyone sees common dates and suggested rounds on those days.",
          "Use the agent room to record roles and strategy notes before a scrim or contest.",
        ],
        limit:
          "Team notes and availability are visible to team members. Role and scrim suggestions are deterministic heuristics based on stored ratings, contests, and availability.",
      },
      {
        id: "community",
        name: "Community Contests",
        href: "/community",
        hrefLabel: "Browse community",
        what: "A board for community, college, and club contests with submission, regions, modes, eligibility, and moderation, plus public JSON and .ics feeds. Moderators approve submissions before they appear.",
        who: "Clubs and organisers who want to list a contest alongside the major platforms.",
        steps: [
          "Browse Community to find local or themed contests; filter by region or mode.",
          "Submit a contest with its official link, dates, region, and eligibility for moderation.",
          "Subscribe to the community calendar feed if you want those rounds in your calendar.",
        ],
        limit:
          "Community contests are community-submitted; verify details with the organiser before travelling or paying.",
      },
      {
        id: "leaderboard",
        name: "Leaderboard & Streaks",
        href: "/leaderboard",
        hrefLabel: "View leaderboard",
        what: "An opt-in leaderboard showing linked Codeforces handles, ratings, and weekly contest streaks. Your profile also tracks stored rated contests and current/longest weekly streaks.",
        who: "People motivated by friendly accountability.",
        steps: [
          "Link and verify your Codeforces handle on Profile.",
          "Opt in to the leaderboard if you want to appear publicly.",
          "Keep your handle linked so the six-hourly ratings refresh keeps your rating and streak current.",
        ],
        limit:
          "Leaderboard participation is opt-in; your email is never shown. Ratings are Codeforces ratings, updated on refresh.",
      },
    ],
  },
  {
    id: "account",
    title: "Your account, skill graph, and data",
    intro: "Own your identity and take your reputation with you.",
    features: [
      {
        id: "skill-graph",
        name: "Unified Skill Graph & Signed Credential",
        href: "/profile",
        hrefLabel: "Open Profile",
        what: "Combines linked platform handles and ratings into one heuristic tier graph. Codeforces ownership can be verified by adding a temporary CR-XXXXXX code to your Codeforces first/last name. Signed credentials are available and verifiable publicly at /credentials.",
        who: "Competitive programmers who want a portable, verifiable skill summary.",
        steps: [
          "Link platform handles on Profile; Codeforces is the only platform with proof-of-control verification.",
          "Click Verify handle next to Codeforces, put the code in your name, and confirm.",
          "Download the signed credential JSON from the skill graph panel and verify it at /credentials.",
        ],
        limit:
          "Tiers are heuristic, not official ratings. Changing your Codeforces handle resets verification until you verify the new one.",
      },
      {
        id: "passport-network",
        name: "Verified Skill Passport Network",
        href: "/verify",
        hrefLabel: "Open Skill Passport Network",
        what: "Publishes immutable Ed25519-signed credentials from your skill graph, completed Daily Radar days, Radar Arena results, and active Integrity attestations. Each credential gets a stable public verification page at /verify/[id], a JSON API at /api/verify/[id], and an SVG badge API at /api/verify/[id]/badge that flips to Revoked or Expired automatically.",
        who: "Candidates who want portable proof, and recruiters, coaches, colleges, and clubs who need to verify it or request a scoped share.",
        steps: [
          "Open Profile → Published credentials and publish any eligible source (skill, Daily Radar, Arena result, or Integrity attestation).",
          "Share the verification link or badge; verifiers can check signature, issuer, expiry, and revocation without an account.",
          "To request proof, sign in at /verify, create a verification request with chosen fields and an expiry, and send the one-time link to the candidate. The candidate responds with only the fields they approve.",
          "Scoped agents with the passport:share scope can call MCP share_passport and revoke_passport_share; my_credentials lists published and eligible credentials.",
        ],
        limit:
          "Publishing never exposes your email or account id. Skill credentials expire after 90 days; Arena, Daily Radar, and integrity credentials stay valid until revoked. Revoking an integrity attestation also revokes its published credentials, and revoking a verification request revokes linked response shares.",
      },
      {
        id: "passport",
        name: "Portable Skill & Reputation Passport",
        href: "/profile",
        hrefLabel: "Create a passport share",
        what: "A signed credential that aggregates your handles, achievements, recent activity, teams, and active integrity attestations. Create selective-disclosure share links choosing exactly which fields to reveal, with an optional expiry and revocation. Anyone can view the signed share at /passport/[token].",
        who: "Coaches, recruiters, teammates, and anyone who wants a shareable reputation snapshot.",
        steps: [
          "Open Profile and find Portable skill & reputation passport.",
          "Choose the fields to disclose, add a private label, set an expiry, and create the signed share link.",
          "Copy the link immediately — the raw token is shown once. Revoke the share anytime from the same panel.",
        ],
        limit:
          "Only a hash of each share token is stored. Revoked and expired links return 404, and undisclosed fields are omitted from the signed credential.",
      },
      {
        id: "data",
        name: "Data Export, Privacy, and Account Deletion",
        href: "/profile",
        hrefLabel: "Manage account",
        what: "Download a JSON export of your account data (including handles, alerts, favorites, upsolve, teams, agent data, attestations, mandates, registrations, and share metadata), read the privacy page, or permanently delete your account from Profile.",
        who: "Everyone. Your account and data belong to you.",
        steps: [
          "While signed in, open Profile and click Export data for a JSON download.",
          "Review Privacy for how data is stored and shared with integrations.",
          "To delete permanently, open Profile → Delete account, type DELETE to confirm, and sign out.",
        ],
        limit:
          "Account deletion is immediate and cascades to user-owned rows; it cannot be undone. Public signed credentials already downloaded by others cannot be recalled.",
      },
    ],
  },
];

export const GUIDE_PLAYBOOK: GuidePlaybookStage[] = [
  {
    when: "7 days before",
    title: "Choose your rounds and set guardrails",
    tools: [
      { label: "Schedule", href: "/contests" },
      { label: "Timefold", href: "/timefold" },
      { label: "Autopilot", href: "/autopilot" },
    ],
    checklist: [
      "Filter the schedule to the platforms you are competing on this week.",
      "Set your weekly cap, daily minutes, sleep window, and rest day.",
      "Approve or import one clash-free plan; export the .ics to your calendar.",
      "Check the recorded AI policy for each selected contest on its detail page.",
    ],
  },
  {
    when: "The day before",
    title: "Prepare practice and materials",
    tools: [
      { label: "Daily Curriculum", href: "/curriculum" },
      { label: "Practice", href: "/practice" },
      { label: "Agent Core", href: "/agent" },
    ],
    checklist: [
      "Do the scheduled Day 5 or Day 6 block from Daily Curriculum.",
      "Skim your upsolve focus tags and re-solve one problem from memory.",
      "Prepare your local templates, editor, and a clean workspace.",
      "Confirm the start time in your timezone and that alerts are on.",
    ],
  },
  {
    when: "30 minutes before",
    title: "Warm up and lock in",
    tools: [
      { label: "Companion", href: "/companion" },
      { label: "Copilot", href: "/copilot" },
    ],
    checklist: [
      "Run the Companion pre-contest checklist and confirm the countdown.",
      "Open Copilot guardrails for the round; note which help is allowed or blocked.",
      "If you will use allowed AI help, remember to record an integrity attestation after the round.",
      "Turn on Ambient mode if you want quiet, no-spoiler countdown reminders.",
    ],
  },
  {
    when: "During the round",
    title: "Execute calmly, protect your pace",
    tools: [
      { label: "Companion", href: "/companion" },
      { label: "Copilot", href: "/copilot" },
    ],
    checklist: [
      "Read all problems first, then start with the cheapest solve.",
      "Rotate away after 15–20 minutes without progress.",
      "Test samples and one edge case before every submission.",
      "Follow the contest's AI rules and the guardrails shown in Copilot.",
    ],
  },
  {
    when: "After the round",
    title: "Turn the round into an advantage",
    tools: [
      { label: "Post-Mortem", href: "/postmortem" },
      { label: "Upsolve", href: "/upsolve" },
      { label: "Integrity Passport", href: "/integrity" },
      { label: "Ghost Coach", href: "/postmortem" },
    ],
    checklist: [
      "Issue an Integrity & AI-Use attestation (no AI / limited / assisted / agent) under the contest policy.",
      "Run Post-Mortem + Ghost Coach to see time sinks, counterfactuals, and drills.",
      "Queue 1–2 upsolve items — not everything you missed.",
      "Update your weekly plan or clear your rest day as needed.",
    ],
  },
];

export const GUIDE_LIMITS = [
  "ContestRadar does not register you for contests, charge entry fees, submit code, or act as a judge. Registration drafts and fee mandates are local planning tools; you still use the official platform to enter and pay.",
  "AI-use rules vary by contest and change over time. The policy registry is a snapshot with source links; always read the official rules. Human-only rounds block AI-use claims and Copilot solution help.",
  "Ratings, tiers, readiness scores, and ghost-score upside are heuristics from public data — not official ratings or performance predictions.",
  "Schedules depend on public platform APIs and can change. Source health is shown on /status, and schedule-change alerts help, but confirm on the official platform before a round.",
  "Signed credentials and passports prove ContestRadar issued a claim; they do not prove contest performance beyond the data included. Verify signatures before trusting a shared credential.",
  "Plan limits and rate limits exist to keep the service free and reliable. If a request fails, wait briefly and retry.",
];

export const GUIDE_FAQ: GuideFaqItem[] = [
  {
    question: "Do I need an account to use ContestRadar?",
    answer:
      "No for the public tools: the schedule, Timefold, Calendar Studio .ics feeds, Companion, Copilot plan, Post-Mortem, Practice, Performance lookup, and public credential verification work without an account. An account is needed for synced favorites, alerts management, linked handles, Upsolve, Agent Core, Daily Curriculum, Integrity Passport, Registrations, Teams, Watch Rooms, and the portable Passport.",
  },
  {
    question: "Why does linking my Codeforces handle not show up everywhere?",
    answer:
      "ContestRadar uses one unified handle store and now mirrors Codeforces links into the older account fields automatically. Link or refresh your handle on Profile — Codeforces identity and Linked platform handles stay in sync. Existing legacy links are backfilled by migration. If a sync fails because Codeforces is unreachable, the handle is saved with a warning and you can click Sync later.",
  },
  {
    question: "Is ContestRadar free?",
    answer:
      "Yes. Contest discovery, alerts, calendar tools, practice sets, post-mortems, agent tools, and passports are free. There are no paywalls or sponsored rankings; optional donations cover infrastructure only.",
  },
  {
    question: "How does ContestRadar handle AI rules in contests?",
    answer:
      "Each contest detail page shows the recorded AI policy (human-only, limited AI, AI-allowed, AI disclosure required, or unknown) with a source link. Copilot blocks solution help and other AI features that violate the recorded policy, and Integrity Passport validates your AI-use attestation against that policy. Policies are snapshots — verify the official rules yourself.",
  },
  {
    question: "What happens when I approve an Agent Core plan?",
    answer:
      "Approving only saves the selected rounds to your favorites and marks the run approved. Rejecting leaves your account untouched. Nothing changes until you decide. Autopilot has a separate Apply button that saves favorites and records the applied run.",
  },
  {
    question: "Does the Registration & Entry-Fee Agent pay for contests?",
    answer:
      "No. You create scoped mandates with a fee ceiling and allowed platforms, and ContestRadar checks whether a draft's fee fits. It prepares a checklist and status tracker, but you always open the official page to register and pay yourself. Marking an entry registered is your own confirmation.",
  },
  {
    question: "How do I share my skills with a coach or recruiter?",
    answer:
      "Open Profile → Published credentials to publish signed skill, Daily Radar, Arena, or integrity credentials with stable /verify/[id] links, or use Portable skill & reputation passport to create a selective-disclosure share at /passport/[token]. You can also answer a verifier request at /verify/request/[token]. Raw share and request links are shown once; revoke or let them expire anytime.",
  },
  {
    question: "How do I export or delete my data?",
    answer:
      "Signed-in users can download a JSON export from /api/user/export or Profile → Export data. Profile → Delete account permanently removes your account and user-owned rows after typing DELETE to confirm.",
  },
];

export const GUIDE_ADVANCED_ENDPOINTS = [
  {
    label: "MCP JSON-RPC server",
    value: "POST /api/mcp",
    note: "Anonymous read tools: upcoming_contests, find_clashes, timefold_plan, platform_status, contest_changes. Personal tools need a scoped cr_agent_… bearer token.",
  },
  {
    label: "A2A agent card",
    value: "GET /.well-known/agent-card.json",
    note: "Agent discovery + JSON-RPC message/send at POST /api/a2a.",
  },
  {
    label: "Signed change feed",
    value: "GET /api/agent/changes?since=0",
    note: "Cursor pagination over recent schedule changes, Ed25519-signed when SIGNING_PRIVATE_KEY is configured.",
  },
  {
    label: "Public OpenAPI",
    value: "GET /api/v1/openapi.json",
    note: "Versioned v1 endpoints for contests, stats, calendar, and machine-readable schemas.",
  },
  {
    label: "Integrity verification",
    value: "GET /api/integrity/verify?id=…",
    note: "Public lookup; POST the same path with { credential, signature, publicKey } to verify any Ed25519 credential signature.",
  },
  {
    label: "Published credential verification",
    value: "GET /api/verify/[id]",
    note: "Public live status, signed payload, proof, and badge URL; the SVG badge is at /api/verify/[id]/badge. Verifier requests use /api/passport/requests.",
  },
  {
    label: "Agent Arena",
    value: "GET /api/agent-arena/tasks",
    note: "Public task ladder and /api/agent-arena/leaderboard; bearer cr_arena_ tokens unlock /api/agent-arena/me and POST /api/agent-arena/submissions. MCP tools agent_arena_* and A2A skill agent-arena expose the same ladder.",
  },
];

export function buildGuideMarkdown(): string {
  const lines: string[] = [];
  lines.push("# ContestRadar Guide", "");
  lines.push(
    "ContestRadar brings Codeforces, LeetCode, CodeChef, AtCoder, and HackerRank into one live schedule, then adds planning, contest-day, practice, agent, integrity, team, and passport tools — free forever.",
    "",
  );
  lines.push("## Quick start", "");
  GUIDE_QUICK_START.forEach((step, index) => {
    lines.push(`${index + 1}. **${step.title}** — ${step.body} (${step.href})`);
  });
  lines.push("", "## Cheat sheet", "");
  lines.push("| I want to… | Start here | Link |", "| :--- | :--- | :--- |");
  for (const row of GUIDE_CHEAT_SHEET) {
    lines.push(`| ${row.goal} | ${row.start} | ${row.href} |`);
  }
  lines.push("", "## Feature guide", "");
  for (const group of GUIDE_GROUPS) {
    lines.push(`### ${group.title}`, "", group.intro, "");
    for (const feature of group.features) {
      lines.push(`#### ${feature.name}`, "");
      lines.push(`- **What it is:** ${feature.what}`);
      lines.push(`- **Who it is for:** ${feature.who}`);
      lines.push(`- **Where:** ${feature.href}`);
      lines.push("- **How to use it:**");
      feature.steps.forEach((step, index) => {
        lines.push(`  ${index + 1}. ${step}`);
      });
      lines.push(`- **Good to know:** ${feature.limit}`, "");
    }
  }
  lines.push("## Contest week playbook", "");
  for (const stage of GUIDE_PLAYBOOK) {
    lines.push(`### ${stage.when} — ${stage.title}`, "");
    lines.push(`Tools: ${stage.tools.map((tool) => `[${tool.label}](${tool.href})`).join(", ")}`, "");
    for (const item of stage.checklist) lines.push(`- [ ] ${item}`);
    lines.push("");
  }
  lines.push("## What ContestRadar does not do", "");
  for (const limit of GUIDE_LIMITS) lines.push(`- ${limit}`);
  lines.push("", "## Advanced agent endpoints", "");
  for (const endpoint of GUIDE_ADVANCED_ENDPOINTS) {
    lines.push(`- **${endpoint.label}:** \`${endpoint.value}\` — ${endpoint.note}`);
  }
  lines.push("", "## FAQ", "");
  for (const item of GUIDE_FAQ) {
    lines.push(`### ${item.question}`, "", item.answer, "");
  }
  lines.push("---", "", "Live guide: https://contestradar.vercel.app/guide", "");
  return lines.join("\n");
}
