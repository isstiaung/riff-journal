import { AwsClient } from 'aws4fetch';

interface Env {
  AUTH_PASSWORD: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_REGION: string;
  S3_BUCKET_NAME: string;
}

const COOKIE_NAME = 'riff-auth';
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days

function isAuthenticated(request: Request, env: Env): boolean {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp(`${COOKIE_NAME}=([^;]+)`));
  return match?.[1] === env.AUTH_PASSWORD;
}

function authResponse(env: Env): Response {
  return new Response(
    JSON.stringify({ error: 'Unauthorized' }),
    { status: 401, headers: { 'Content-Type': 'application/json' } }
  );
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function getS3Client(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    region: env.AWS_REGION,
    service: 's3',
  });
}

function getS3Url(env: Env, key: string): string {
  return `https://${env.S3_BUCKET_NAME}.s3.${env.AWS_REGION}.amazonaws.com/${key}`;
}

async function generatePresignedUrl(env: Env, key: string): Promise<string> {
  const client = getS3Client(env);
  const url = new URL(getS3Url(env, key));
  // Use aws4fetch to sign a GET request with query params
  const expiry = 3600; // 1 hour
  url.searchParams.set('X-Amz-Expires', String(expiry));
  const signed = await client.sign(url.toString(), { method: 'GET', aws: { signQuery: true } });
  return signed.url;
}

async function handleAuth(request: Request, env: Env): Promise<Response> {
  const body = await request.json() as { password?: string };

  if (body.password === env.AUTH_PASSWORD) {
    return new Response(
      JSON.stringify({ ok: true }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': `${COOKIE_NAME}=${env.AUTH_PASSWORD}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE}`,
          ...corsHeaders(),
        },
      }
    );
  }

  return new Response(
    JSON.stringify({ error: 'Invalid password' }),
    { status: 403, headers: { 'Content-Type': 'application/json', ...corsHeaders() } }
  );
}

async function handleMetadata(env: Env): Promise<Response> {
  const client = getS3Client(env);
  const url = getS3Url(env, 'metadata.json');

  try {
    const s3Response = await client.fetch(url);
    if (!s3Response.ok) {
      // Return empty metadata if file doesn't exist yet
      if (s3Response.status === 404) {
        return new Response(
          JSON.stringify({ riffs: [], streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' }, digests: [] }),
          { headers: { 'Content-Type': 'application/json', ...corsHeaders() } }
        );
      }
      throw new Error(`S3 error: ${s3Response.status}`);
    }

    const data = await s3Response.text();
    return new Response(data, {
      headers: { 'Content-Type': 'application/json', ...corsHeaders() },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } }
    );
  }
}

async function handlePresignedUrl(env: Env, prefix: string, key: string): Promise<Response> {
  try {
    const s3Key = `${prefix}/${key}`;
    const url = await generatePresignedUrl(env, s3Key);
    return new Response(
      JSON.stringify({ url }),
      { headers: { 'Content-Type': 'application/json', ...corsHeaders() } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders() } }
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    // Auth endpoint — no auth check needed
    if (path === '/api/auth' && request.method === 'POST') {
      return handleAuth(request, env);
    }

    // All other API routes require auth
    if (path.startsWith('/api/')) {
      if (!isAuthenticated(request, env)) {
        return authResponse(env);
      }

      if (path === '/api/metadata' && request.method === 'GET') {
        return handleMetadata(env);
      }

      const riffMatch = path.match(/^\/api\/riff\/(.+)$/);
      if (riffMatch && request.method === 'GET') {
        return handlePresignedUrl(env, 'riffs', riffMatch[1]);
      }

      const digestMatch = path.match(/^\/api\/digest\/(.+)$/);
      if (digestMatch && request.method === 'GET') {
        return handlePresignedUrl(env, 'digests', digestMatch[1]);
      }
    }

    return new Response('Not found', { status: 404 });
  },
};
