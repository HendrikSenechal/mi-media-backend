// CORS_ORIGINS as a JSON list (["https://a.be","https://b.be"]) or, since
// hosting panels often strip the quotes, a plain comma-separated list
// (https://a.be,https://b.be; brackets and quotes are ignored)
export function parseOrigins(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON: a plain list below
  }
  return value
    .replace(/[[\]"']/g, '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export default () => ({
  env: process.env.NODE_ENV,
  port: parseInt(process.env.PORT || '3000'),
  // The webapp's address, for links in the calendar feeds (optional)
  webappUrl: process.env.WEBAPP_URL,
  cors: {
    origins: parseOrigins(process.env.CORS_ORIGINS),
    maxAge: parseInt(process.env.CORS_MAX_AGE || String(3 * 60 * 60)),
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  storage: {
    endpoint:
      process.env.R2_ENDPOINT ||
      `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucket: process.env.R2_BUCKET || '',
    publicUrl: process.env.R2_PUBLIC_URL || undefined,
    signedUrlTtl: parseInt(process.env.R2_SIGNED_URL_TTL || '3600'),
  },
  auth: {
    maxDelay: parseInt(process.env.AUTH_MAX_DELAY || '5000'),
    hashLength: parseInt(process.env.AUTH_HASH_LENGTH || '32'),
    timeCost: parseInt(process.env.AUTH_HASH_TIME_COST || '6'),
    memoryCost: parseInt(process.env.AUTH_HASH_MEMORY_COST || '65536'),
    jwt: {
      expirationInterval:
        Number(process.env.AUTH_JWT_EXPIRATION_INTERVAL) || 3600,
      // "Stay signed in on this device": 30 days
      rememberInterval:
        Number(process.env.AUTH_JWT_REMEMBER_INTERVAL) || 30 * 24 * 3600,
      secret: process.env.AUTH_JWT_SECRET || '',
      audience: process.env.AUTH_JWT_AUDIENCE || 'mimedia.be',
      issuer: process.env.AUTH_JWT_ISSUER || 'mimedia.be',
    },
  },
  // Push notifications (Web Push): a VAPID key pair, made once with
  // npx web-push generate-vapid-keys; without it nothing is pushed
  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:info@mimedia.be',
  },
  // Emails (notifications for who has no push on); without a host they're
  // only written to the log
  mail: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '465'),
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.MAIL_FROM || 'Mi Media <no-reply@mimedia.be>',
  },
  // Alt text helper in the webapp (free tiers). One key is enough; without
  // either the buttons say the helper isn't set up.
  ai: {
    // Google Gemini: sees the photo, writes new alt texts. Tried in order:
    // the newest is often too busy on the free tier.
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    visionModels: (
      process.env.AI_VISION_MODELS || 'gemini-3.5-flash,gemini-3.8-flash'
    )
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean),
    // Groq: translates, and writes (from the notes) when Gemini fails
    groqApiKey: process.env.GROQ_API_KEY || '',
    textModel: process.env.AI_TEXT_MODEL || 'openai/gpt-oss-120b',
    // Claude: with a key it reads the requests from the website, the free
    // ones only when it can't. Paid per request.
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    claudeModel: process.env.AI_CLAUDE_MODEL || 'claude-opus-5-6',
  },
  // The content planner: the photo pipeline on the NAS (bachelor's project)
  // reads the planning context and puts suggested posts in the planner. It
  // sends this key in the X-Api-Key header; without a key it has no access.
  planner: {
    apiKey: process.env.PLANNER_API_KEY || '',
  },
  // Context for the social media planner: AI agents look up news, events and
  // the platforms' algorithms on a schedule (with the AI keys above)
  context: {
    // Off with CONTEXT_AUTO_REFRESH=false; the button in the webapp still works
    autoRefresh: process.env.CONTEXT_AUTO_REFRESH !== 'false',
    // Who searches the web: Groq's models with their browser search first (on
    // the free tier, each with its own daily limit), then Gemini with Google
    // Search (needs a key with grounding: not on the free tier)
    groqSearchModels: (
      process.env.CONTEXT_GROQ_SEARCH_MODELS ||
      'openai/gpt-oss-120b,openai/gpt-oss-20b'
    )
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean),
    searchModels: (process.env.CONTEXT_SEARCH_MODELS || 'gemini-flash-latest')
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean),
    // Who scores the finds: these first, then Groq's text model (AI_TEXT_MODEL)
    reviewModels: (
      process.env.CONTEXT_REVIEW_MODELS || 'gemini-flash-lite-latest'
    )
      .split(',')
      .map((model) => model.trim())
      .filter(Boolean),
  },
});

export interface ServerConfig {
  env: string;
  port: number;
  webappUrl?: string;
  cors: CorsConfig;
  database: DatabaseConfig;
  storage: StorageConfig;
  auth: AuthConfig;
  push: PushConfig;
  mail: MailConfig;
  ai: AiConfig;
  context: ContextConfig;
  planner: PlannerConfig;
}

export interface PlannerConfig {
  apiKey: string;
}

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

export interface AiConfig {
  geminiApiKey: string;
  groqApiKey: string;
  visionModels: string[];
  textModel: string;
  anthropicApiKey: string;
  claudeModel: string;
}

export interface ContextConfig {
  autoRefresh: boolean;
  groqSearchModels: string[];
  searchModels: string[];
  reviewModels: string[];
}

export interface CorsConfig {
  origins: string[];
  maxAge: number;
}

export interface DatabaseConfig {
  url: string;
}

export interface StorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicUrl?: string;
  signedUrlTtl: number;
}

export interface JwtConfig {
  expirationInterval: number;
  rememberInterval: number;
  secret: string;
  audience: string;
  issuer: string;
}

export interface AuthConfig {
  maxDelay: number;
  hashLength: number;
  timeCost: number;
  memoryCost: number;
  jwt: JwtConfig;
}
