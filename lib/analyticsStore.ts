import { getPool, isDatabaseConfigured } from "./db";

export async function recordAnalyticsEvent(input: {
  eventType: string;
  path: string;
  sessionId: string | null;
  userId: string | null;
  referrerHost: string | null;
  country: string | null;
  device: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await getPool().query(
      `INSERT INTO analytics_events
         (event_type, path, session_id, user_id, referrer_host, country, device)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.eventType,
        input.path.slice(0, 180),
        input.sessionId,
        input.userId,
        input.referrerHost,
        input.country,
        input.device,
      ]
    );
  } catch (error) {
    console.error(
      "[analytics] record failed:",
      error instanceof Error ? error.message : error
    );
  }
}

export interface AnalyticsSummary {
  timezone: "Asia/Kolkata";
  days: number;
  generatedAt: string;
  today: {
    pageViews: number;
    uniqueSessions: number;
    signedInViews: number;
    liveSessions: number;
  };
  period: {
    pageViews: number;
    uniqueSessions: number;
    botViews: number;
  };
  allTime: {
    pageViews: number;
    uniqueSessions: number;
    users: number;
  };
  topPages: Array<{ path: string; views: number; uniqueSessions: number }>;
  topReferrers: Array<{ host: string; visits: number }>;
  countries: Array<{ country: string; visits: number }>;
  devices: Array<{ device: string; visits: number }>;
  funnel: {
    visitors: number;
    signups: number;
    linkedHandles: number;
    gymParticipants: number;
    arenaParticipants: number;
    codeSolvers: number;
    credentialPublishers: number;
    agentOwners: number;
  };
}

export async function getAnalyticsSummary(input: { days?: number } = {}): Promise<AnalyticsSummary> {
  const days = Math.min(90, Math.max(1, Math.floor(input.days ?? 7)));
  if (!isDatabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const pool = getPool();
  const bounds = `
    WITH bounds AS (
      SELECT
        (date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS today_start,
        (date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
          - make_interval(days => $1 - 1) AS period_start,
        NOW() - INTERVAL '5 minutes' AS live_start
    )`;
  const [overviewResult, pagesResult, referrerResult, countryResult, deviceResult, funnelResult, allTimeResult] =
    await Promise.all([
      pool.query<{
        today_views: number;
        today_sessions: number;
        today_signed_in: number;
        period_views: number;
        period_sessions: number;
        live_sessions: number;
        bot_views: number;
      }>(
        `${bounds}
         SELECT
           COUNT(*) FILTER (WHERE e.created_at >= b.today_start AND e.device <> 'bot')::int AS today_views,
           COUNT(DISTINCT e.session_id) FILTER (WHERE e.created_at >= b.today_start AND e.device <> 'bot')::int AS today_sessions,
           COUNT(*) FILTER (WHERE e.created_at >= b.today_start AND e.device <> 'bot' AND e.user_id IS NOT NULL)::int AS today_signed_in,
           COUNT(*) FILTER (WHERE e.created_at >= b.period_start AND e.device <> 'bot')::int AS period_views,
           COUNT(DISTINCT e.session_id) FILTER (WHERE e.created_at >= b.period_start AND e.device <> 'bot')::int AS period_sessions,
           COUNT(DISTINCT e.session_id) FILTER (WHERE e.created_at >= b.live_start AND e.device <> 'bot')::int AS live_sessions,
           COUNT(*) FILTER (WHERE e.created_at >= b.period_start AND e.device = 'bot')::int AS bot_views
         FROM analytics_events e CROSS JOIN bounds b
         WHERE e.event_type = 'page_view'`,
        [days]
      ),
      pool.query<{ path: string; views: number; unique_sessions: number }>(
        `${bounds}
         SELECT e.path, COUNT(*)::int AS views, COUNT(DISTINCT e.session_id)::int AS unique_sessions
           FROM analytics_events e CROSS JOIN bounds b
          WHERE e.event_type = 'page_view' AND e.device <> 'bot' AND e.created_at >= b.period_start
          GROUP BY e.path
          ORDER BY views DESC, e.path ASC
          LIMIT 12`,
        [days]
      ),
      pool.query<{ referrer_host: string; visits: number }>(
        `${bounds}
         SELECT e.referrer_host, COUNT(*)::int AS visits
           FROM analytics_events e CROSS JOIN bounds b
          WHERE e.event_type = 'page_view' AND e.device <> 'bot'
            AND e.created_at >= b.period_start AND e.referrer_host IS NOT NULL
          GROUP BY e.referrer_host
          ORDER BY visits DESC
          LIMIT 10`,
        [days]
      ),
      pool.query<{ country: string; visits: number }>(
        `${bounds}
         SELECT e.country, COUNT(*)::int AS visits
           FROM analytics_events e CROSS JOIN bounds b
          WHERE e.event_type = 'page_view' AND e.device <> 'bot'
            AND e.created_at >= b.period_start AND e.country IS NOT NULL
          GROUP BY e.country
          ORDER BY visits DESC
          LIMIT 12`,
        [days]
      ),
      pool.query<{ device: string; visits: number }>(
        `${bounds}
         SELECT e.device, COUNT(*)::int AS visits
           FROM analytics_events e CROSS JOIN bounds b
          WHERE e.event_type = 'page_view' AND e.created_at >= b.period_start
          GROUP BY e.device
          ORDER BY visits DESC`,
        [days]
      ),
      pool.query<{
        signups: number;
        linked_handles: number;
        gym_participants: number;
        arena_participants: number;
        code_solvers: number;
        credential_publishers: number;
        agent_owners: number;
      }>(
        `${bounds}
         SELECT
           (SELECT COUNT(*)::int FROM users u CROSS JOIN bounds b2 WHERE u.created_at >= b2.period_start) AS signups,
           (SELECT COUNT(DISTINCT h.user_id)::int FROM user_platform_handles h CROSS JOIN bounds b2 WHERE h.created_at >= b2.period_start) AS linked_handles,
           (SELECT COUNT(DISTINCT g.user_id)::int FROM gym_attempts g CROSS JOIN bounds b2 WHERE g.created_at >= b2.period_start) AS gym_participants,
           (SELECT COUNT(DISTINCT p.user_id)::int FROM arena_participants p CROSS JOIN bounds b2 WHERE p.joined_at >= b2.period_start) AS arena_participants,
           (SELECT COUNT(DISTINCT s.user_id)::int FROM arena_code_submissions s CROSS JOIN bounds b2 WHERE s.status = 'completed' AND s.verdict = 'accepted' AND s.created_at >= b2.period_start) AS code_solvers,
           (SELECT COUNT(DISTINCT c.user_id)::int FROM verifiable_credentials c CROSS JOIN bounds b2 WHERE c.created_at >= b2.period_start) AS credential_publishers,
           (SELECT COUNT(DISTINCT a.owner_user_id)::int FROM agent_arena_agents a CROSS JOIN bounds b2 WHERE a.created_at >= b2.period_start) AS agent_owners`,
        [days]
      ),
      pool.query<{ page_views: number; unique_sessions: number; users: number }>(
        `SELECT
           (SELECT COUNT(*)::int FROM analytics_events WHERE event_type = 'page_view' AND device <> 'bot') AS page_views,
           (SELECT COUNT(DISTINCT session_id)::int FROM analytics_events WHERE event_type = 'page_view' AND device <> 'bot') AS unique_sessions,
           (SELECT COUNT(*)::int FROM users) AS users`
      ),
    ]);
  const overview = overviewResult.rows[0];
  const funnel = funnelResult.rows[0];
  const all = allTimeResult.rows[0];
  return {
    timezone: "Asia/Kolkata",
    days,
    generatedAt: new Date().toISOString(),
    today: {
      pageViews: Number(overview?.today_views ?? 0),
      uniqueSessions: Number(overview?.today_sessions ?? 0),
      signedInViews: Number(overview?.today_signed_in ?? 0),
      liveSessions: Number(overview?.live_sessions ?? 0),
    },
    period: {
      pageViews: Number(overview?.period_views ?? 0),
      uniqueSessions: Number(overview?.period_sessions ?? 0),
      botViews: Number(overview?.bot_views ?? 0),
    },
    allTime: {
      pageViews: Number(all?.page_views ?? 0),
      uniqueSessions: Number(all?.unique_sessions ?? 0),
      users: Number(all?.users ?? 0),
    },
    topPages: pagesResult.rows.map((row) => ({
      path: String(row.path),
      views: Number(row.views),
      uniqueSessions: Number(row.unique_sessions),
    })),
    topReferrers: referrerResult.rows.map((row) => ({
      host: String(row.referrer_host),
      visits: Number(row.visits),
    })),
    countries: countryResult.rows.map((row) => ({
      country: String(row.country),
      visits: Number(row.visits),
    })),
    devices: deviceResult.rows.map((row) => ({
      device: String(row.device),
      visits: Number(row.visits),
    })),
    funnel: {
      visitors: Number(overview?.period_sessions ?? 0),
      signups: Number(funnel?.signups ?? 0),
      linkedHandles: Number(funnel?.linked_handles ?? 0),
      gymParticipants: Number(funnel?.gym_participants ?? 0),
      arenaParticipants: Number(funnel?.arena_participants ?? 0),
      codeSolvers: Number(funnel?.code_solvers ?? 0),
      credentialPublishers: Number(funnel?.credential_publishers ?? 0),
      agentOwners: Number(funnel?.agent_owners ?? 0),
    },
  };
}
