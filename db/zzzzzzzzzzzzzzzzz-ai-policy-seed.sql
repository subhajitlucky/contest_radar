-- Allow a "limited AI" classification and seed official platform-default AI
-- policies. Contest-specific overrides still win. HackerRank is intentionally
-- not seeded because each contest organizer sets their own rules.

ALTER TABLE contest_ai_policies
  DROP CONSTRAINT IF EXISTS contest_ai_policies_policy_check;

ALTER TABLE contest_ai_policies
  ADD CONSTRAINT contest_ai_policies_policy_check
  CHECK (policy IN ('unknown', 'human-only', 'limited-ai', 'ai-allowed', 'ai-assisted-disclosure'));

INSERT INTO contest_ai_policies (platform, contest_id, policy, source_url, notes, updated_at)
VALUES
  (
    'codeforces',
    '*',
    'limited-ai',
    'https://codeforces.com/blog/entry/133941',
    'Limited AI use is allowed (problem-statement translation and syntax/boilerplate completion). Using AI for solution logic, algorithms, or debugging is prohibited in rated rounds.',
    NOW()
  ),
  (
    'leetcode',
    '*',
    'human-only',
    'https://leetcode.com/discuss/post/951105',
    'Code generation tools and any external assistance for solving problems are strictly prohibited during contests.',
    NOW()
  ),
  (
    'codechef',
    '*',
    'limited-ai',
    'https://www.codechef.com/codeofconduct',
    'Generative AI must not derive problem logic or solutions. Standard functions (for example sorting or math helpers) are allowed; contest-specific rules may be stricter.',
    NOW()
  ),
  (
    'atcoder',
    '*',
    'limited-ai',
    'https://info.atcoder.jp/entry/llm-rules-en',
    'Generative AI is generally prohibited in ABC/ARC/AGC. Limited statement translation and pre-published AI-written code with source citation are allowed; contest-specific rules may differ.',
    NOW()
  )
ON CONFLICT (platform, contest_id) DO NOTHING;
