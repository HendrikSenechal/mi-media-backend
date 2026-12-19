import { SetMetadata } from '@nestjs/common';

export const ALLOW_PLANNER_KEY = 'allowPlanner';

/**
 * Opens a route to the content planner: the photo pipeline on the NAS, which
 * signs in with the service key (header X-Api-Key, PLANNER_API_KEY) instead
 * of an account. Every other route refuses that key.
 */
export const AllowPlanner = () => SetMetadata(ALLOW_PLANNER_KEY, true);

/** The planner's "account": no user, only the right to the routes above. */
export const PLANNER_ROLE = 'PLANNER';
