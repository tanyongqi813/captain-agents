import { chmod, lstat, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from './fsx.ts';
import { paths } from './paths.ts';

export type ClaudeCredentials = {
  schema: 1;
  mode: 'relay' | 'api_key' | 'subscription';
  baseUrl?: string;
  token: string;
};

export const claudeCredentialsDir = () => join(paths().home, 'claude');
export const claudeCredentialsFile = () => join(claudeCredentialsDir(), 'credentials.json');
const loginMessage = '请先运行 xagents login claude。';

function checked(value: unknown): ClaudeCredentials {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(loginMessage);
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some(key => !['schema', 'mode', 'baseUrl', 'token'].includes(key)) || row.schema !== 1
    || !['relay', 'api_key', 'subscription'].includes(String(row.mode))
    || typeof row.token !== 'string' || !row.token || row.token.length > 4096 || /\s|[\u0000-\u001f\u007f]/u.test(row.token)
    || (row.baseUrl !== undefined && typeof row.baseUrl !== 'string')) throw new Error(loginMessage);
  let baseUrl: string | undefined;
  if (row.baseUrl !== undefined) {
    try {
      const url = new URL(row.baseUrl);
      if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) throw new Error();
      baseUrl = url.toString();
    } catch { throw new Error(loginMessage); }
  }
  if (row.mode === 'relay' && !baseUrl) throw new Error(loginMessage);
  if (row.mode !== 'relay' && baseUrl !== undefined) throw new Error(loginMessage);
  return { schema: 1, mode: row.mode as ClaudeCredentials['mode'], ...(baseUrl ? { baseUrl } : {}), token: row.token };
}

export async function writeClaudeCredentials(value: unknown): Promise<ClaudeCredentials> {
  const credentials = checked(value);
  const dir = claudeCredentialsDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(loginMessage);
  await chmod(dir, 0o700);
  await writeAtomic(claudeCredentialsFile(), JSON.stringify(credentials, null, 2) + '\n');
  await chmod(claudeCredentialsFile(), 0o600);
  return credentials;
}

export async function readClaudeCredentials(): Promise<ClaudeCredentials> {
  try {
    const dir = await lstat(claudeCredentialsDir()), file = await lstat(claudeCredentialsFile());
    if (!dir.isDirectory() || dir.isSymbolicLink() || (dir.mode & 0o777) !== 0o700
      || !file.isFile() || file.isSymbolicLink() || (file.mode & 0o777) !== 0o600 || file.size > 16 * 1024) throw new Error();
    return checked(JSON.parse(await readFile(claudeCredentialsFile(), 'utf8')));
  } catch (error) {
    if (error instanceof Error && error.message === loginMessage) throw error;
    throw new Error(loginMessage);
  }
}

export function claudeCredentialEnvironment(credentials: ClaudeCredentials): Record<string, string> {
  if (credentials.mode === 'subscription') throw new Error('订阅方式要先能查到用量才开放。');
  return credentials.mode === 'relay'
    ? { ANTHROPIC_BASE_URL: credentials.baseUrl!, ANTHROPIC_AUTH_TOKEN: credentials.token }
    : { ANTHROPIC_API_KEY: credentials.token };
}

export async function claudeEnvironment(): Promise<Record<string, string>> {
  return claudeCredentialEnvironment(await readClaudeCredentials());
}

export async function claudeEndpointHost(): Promise<string> {
  const credentials = await readClaudeCredentials();
  return credentials.baseUrl ? new URL(credentials.baseUrl).hostname : 'api.anthropic.com';
}
