/** Wire-level assembly tests for fact-vault: the real apply() against a mock
 * context, with the fact_save agent tool exercised against a real temp file.
 * @module test/plugin.test */

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { apply } from '../src/plugin.ts';

interface CapturedCommand {
  name: string;
  handler: (args: { rawInput?: string }) => { kind: string; text: string };
}
interface CapturedTool {
  name: string;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

const tempDirs: string[] = [];
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

async function mounted(config: Record<string, unknown> = {}) {
  const commands: CapturedCommand[] = [];
  const tools: CapturedTool[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'fact-vault-wire-'));
  tempDirs.push(dir);
  const libraryPath = join(dir, 'facts.jsonl');
  const ctx = {
    logger() {
      return { info() {}, warn() {}, error() {}, debug() {} } as never;
    },
    commands: { register(definition: CapturedCommand) { commands.push(definition); } },
    tools: { register(definition: CapturedTool) { tools.push(definition); } } as never,
  };
  apply(ctx as never, { enabled: true, libraryPath, limit: 10, ...config } as never);
  const command = (name: string): CapturedCommand => {
    const found = commands.find((c) => c.name === name);
    assert.ok(found, `command ${name} never registered`);
    return found!;
  };
  const tool = (name: string): CapturedTool => {
    const found = tools.find((c) => c.name === name);
    assert.ok(found, `tool ${name} never registered`);
    return found!;
  };
  return { commands, tools, command, tool, libraryPath };
}

test('agents get fact_save alongside fact_find', async () => {
  const h = await mounted();
  assert.deepEqual(h.tools.map((t) => t.name).sort(), ['fact_find', 'fact_save']);
});

test('fact_save writes the library and fact_find recalls it', async () => {
  const h = await mounted();
  const out = await h.tool('fact_save').execute({ text: 'CHAIN-PROBE-1 is a probe-green fact', tags: ['probe'] });
  assert.match(out, /#1.*CHAIN-PROBE-1/);
  assert.ok(out.includes('不注入'));
  assert.ok(existsSync(h.libraryPath));
  const recalled = await h.tool('fact_find').execute({ query: 'probe' });
  assert.ok(recalled.includes('CHAIN-PROBE-1'));
});

test('fact_save normalizes and refuses empty bodies', async () => {
  const h = await mounted();
  const empty = await h.tool('fact_save').execute({ text: '   ' });
  assert.ok(empty.includes('未入库'));
  assert.ok(!existsSync(h.libraryPath), 'nothing written for an empty body');

  await h.tool('fact_save').execute({ text: 'role A needs\n\nthree tokens' });
  assert.ok(readFileSync(h.libraryPath, 'utf8').includes('role A needs three tokens'), 'collapsed to one line');
});

test('ids continue across the command face and the tool face', async () => {
  const h = await mounted();
  h.command('fact').handler({ rawInput: 'save probe-green via command #cmd' });
  const tool = await h.tool('fact_save').execute({ text: 'probe-green via tool', tags: ['tool'] });
  assert.match(tool, /#2/);
  h.command('fact').handler({ rawInput: 'save probe-green third' });
  const list = h.command('fact').handler({ rawInput: 'list' }).text;
  assert.match(list, /#1.*via command/)
  assert.match(list, /#3.*third/);
});

test('/fact rm removes through the same locked store', async () => {
  const h = await mounted();
  h.command('fact').handler({ rawInput: 'save rm probe' });
  assert.ok(h.command('fact').handler({ rawInput: 'rm 1' }).text.includes('已删除'));
  assert.equal(h.command('fact').handler({ rawInput: 'rm 1' }).kind, 'error');
  assert.ok(!readFileSync(h.libraryPath, 'utf8').includes('rm probe'));
});

test('malformed lines are reported on read and preserved verbatim by rm', async () => {
  const h = await mounted();
  const valid1 = '{"v":1,"id":"1","text":"事实甲","tags":["项目"],"at":"2026-12-20T00:00:00.000Z"}';
  const bad = 'not-json-line';
  const valid2 = '{"v":1,"id":"2","text":"事实乙","tags":["发布"],"at":"2026-12-20T00:01:00.000Z"}';
  const future = '{"v":2,"future":true}';
  const seed = `${valid1}\n${bad}\n${valid2}\n${future}\n`;
  writeFileSync(h.libraryPath, seed, 'utf8');

  const listed = h.command('fact').handler({ rawInput: 'list' });
  assert.equal(listed.kind, 'success');
  assert.ok(listed.text.includes('[#2]') && listed.text.includes('[#1]'));
  assert.ok(listed.text.includes('另跳过 2 行无法解析的记录'), listed.text);

  const found = h.command('fact').handler({ rawInput: 'find 事实' });
  assert.ok(found.text.includes('另跳过 2 行无法解析的记录'), found.text);
  const recall = await h.tool('fact_find').execute({ query: '事实' });
  assert.ok(recall.includes('另跳过 2 行无法解析的记录'), recall);

  const missed = h.command('fact').handler({ rawInput: 'rm 999' });
  assert.equal(missed.kind, 'error');
  assert.ok(missed.text.includes('没有 #999'));
  assert.equal(readFileSync(h.libraryPath, 'utf8'), seed, 'a failed rm must not rewrite or drop corrupted lines');

  const removed = h.command('fact').handler({ rawInput: 'rm 1' });
  assert.equal(removed.kind, 'success');
  assert.ok(removed.text.includes('已删除 #1'));
  assert.ok(removed.text.includes('另跳过 2 行无法解析的记录'), removed.text);
  const after = readFileSync(h.libraryPath, 'utf8');
  assert.ok(after.includes(bad) && after.includes(future), 'malformed lines survive rm byte-for-byte');
  assert.ok(!after.includes('事实甲'));
  assert.ok(after.includes(valid2));
});

test('a blocked library path returns readable errors from commands and tools', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fact-vault-blocked-'));
  tempDirs.push(dir);
  const h = await mounted({ libraryPath: dir });
  for (const input of ['list', 'find 测试', 'save 测试正文#标签', 'rm 1']) {
    const result = h.command('fact').handler({ rawInput: input });
    assert.equal(result.kind, 'error', `${input}: ${result.text}`);
    assert.ok(result.text.includes('事实库不可用'), `${input}: ${result.text}`);
    assert.ok(result.text.includes('目标路径是目录'), `${input}: ${result.text}`);
    assert.ok(!result.text.includes('内部出错'), `${input}: ${result.text}`);
  }
  await assert.rejects(() => h.tool('fact_find').execute({ query: '测试' }), /事实库不可用.*目标路径是目录/);
  await assert.rejects(() => h.tool('fact_save').execute({ text: '测试正文' }), /事实库不可用.*目标路径是目录/);
});

test('/fact save and /fact rm without arguments return usage errors', async () => {
  const h = await mounted();
  const save = h.command('fact').handler({ rawInput: 'save' });
  assert.equal(save.kind, 'error');
  assert.ok(save.text.includes('没有正文'), save.text);
  const rm = h.command('fact').handler({ rawInput: 'rm' });
  assert.equal(rm.kind, 'error');
  assert.ok(rm.text.includes('用法'), rm.text);
});
