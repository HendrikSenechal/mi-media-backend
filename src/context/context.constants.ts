// Where context comes from: three AI agents that search the web, and the
// team's own items. The fixed calendar (holidays...) isn't stored
export const AGENT_SOURCES = ['news', 'events', 'platforms'] as const;
export type AgentSource = (typeof AGENT_SOURCES)[number];
export const SOURCES = [...AGENT_SOURCES, 'manual'] as const;
export type ContextSource = (typeof SOURCES)[number];

// Which part of the business it's about
export const NICHES = [
  'event',
  'corporate',
  'nightlife',
  'wedding',
  'general',
] as const;
export type Niche = (typeof NICHES)[number];

// The social media planner's channels (social.constants)
export { PLATFORMS } from '../social/social.constants';

// How often each agent looks again, and after a failure, in hours
export const EVERY_HOURS: Record<AgentSource, number> = {
  news: 24,
  events: 72,
  platforms: 168,
};
export const RETRY_HOURS = 3;

// From here on a find counts as useful for the planning
export const USEFUL = 40;
