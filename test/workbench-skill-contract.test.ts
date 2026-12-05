import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { exec, root } from './helpers.ts';
import { readHandoffReport } from '../src/core/task-plan.ts';

type SharedCase = {
  name: string;
  authority: 'shared' | 'workbench';
  files: Record<string, string>;
  expectedDispatchable: string[];
  expectedCodes: string[];
};

const catalog = JSON.parse(readFileSync(join(root, 'skills/architect-pm-handoff/tests/fixtures/workbench/shared.json'), 'utf8')) as {
  cases: SharedCase[];
};

function codesOf(codes: { code: string }[]): string[] {
  return codes.map(item => item.code).sort();
}

async function stagedRepo(files: Record<string, string>): Promise<string> {
  const repo = await realpath(await mkdtemp(join(tmpdir(), 'handoff-shared-')));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: '测试',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: '测试',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const git = async (args: string[]) => {
    const result = await exec('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], repo, env);
    assert.equal(result.code, 0, result.stderr);
    return result.stdout;
  };
  await git(['init', '-q', '-b', 'main']);
  for (const [rel, content] of Object.entries(files)) {
    const parts = rel.split('/');
    assert.equal(parts.some(part => part === '' || part === '.' || part === '..'), false, rel);
    const target = join(repo, ...parts);
    assert.equal(relative(repo, target).startsWith('..'), false, rel);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  await git(['add', '--', ...Object.keys(files)]);
  const staged = (await git(['diff', '--cached', '--name-only', '-z'])).split('\0').filter(Boolean).sort();
  assert.deepEqual(staged, Object.keys(files).sort());
  return repo;
}

for (const item of catalog.cases) {
  test(`共用夹具 ${item.name}`, async () => {
    assert.ok(item.authority === 'shared' || item.authority === 'workbench');
    assert.ok(Array.isArray(item.expectedCodes));
    const repo = await stagedRepo(item.files);
    try {
      const report = await readHandoffReport(repo);
      assert.deepEqual(report.dispatchable, item.expectedDispatchable);
      assert.deepEqual(codesOf(report.diagnostics), [...item.expectedCodes].sort());
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });
}
