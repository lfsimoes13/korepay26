import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROQ_MODEL,
  isAssistantAllowedUsername,
  filterBrandsCatalog,
  stripGroqCitations,
} from '../api/_ai-assistant.ts';
import { parseInlineTokens, parseMarkdownBlocks } from '../src/utils/markdownParser.ts';

test('AI Assistant uses Groq openai/gpt-oss-120b model', () => {
  assert.equal(GROQ_MODEL, 'openai/gpt-oss-120b');
});

test('AI Assistant access gate allows only @lucas and blocks all other users', () => {
  assert.equal(isAssistantAllowedUsername('lucas'), true);
  assert.equal(isAssistantAllowedUsername('@lucas'), true);
  assert.equal(isAssistantAllowedUsername('  @LUCAS  '), true);
  assert.equal(isAssistantAllowedUsername('mauricio'), false);
  assert.equal(isAssistantAllowedUsername('lucas2'), false);
  assert.equal(isAssistantAllowedUsername(''), false);
  assert.equal(isAssistantAllowedUsername(null), false);
  assert.equal(isAssistantAllowedUsername(undefined), false);
});

test('filterBrandsCatalog isolates explicitly named brand ("Ross Orlando" / "lojas da Ross em orlando?")', () => {
  const res1 = filterBrandsCatalog('Ross Orlando');
  assert.equal(res1.length, 1);
  assert.equal(res1[0].name, 'Ross Dress for Less');

  const res2 = filterBrandsCatalog('lojas da Ross em orlando?');
  assert.equal(res2.length, 1);
  assert.equal(res2[0].name, 'Ross Dress for Less');

  const categoryRes = filterBrandsCatalog('outlets em orlando');
  assert.ok(categoryRes.length >= 2);
  assert.ok(categoryRes.some((b) => b.name === 'Ross Dress for Less'));
});

test('stripGroqCitations removes Groq browser_search citation brackets cleanly', () => {
  const raw = 'A unidade da Ross fica na International Drive 【0†L12-L16】 , aberta até 23h 【1†source】.';
  const cleaned = stripGroqCitations(raw);
  assert.equal(cleaned, 'A unidade da Ross fica na International Drive, aberta até 23h.');
});

test('parseMarkdownBlocks parses headings, lists, bold, code, tables, autolinks, and safe links', () => {
  const md = [
    '### Resumo Financeiro',
    '',
    'Seu saldo atual é **$964.53** (`USDT`). Veja [Suporte](https://t.me/supp_korepaybot), <https://www.rossstores.com/store-locator> ou [bad](javascript:alert(1)).',
    '',
    '- Best Buy: **$60.58**',
    '- Ross: *$389.27*',
    '',
    '| Loja | Valor |',
    '| :--- | ---: |',
    '| Wal-Mart | $146.99 |',
    '| IHOP | $25.00 |',
    '',
    '```json',
    '{"ok":true}',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'ul');
  assert.equal(blocks[2].items.length, 2);
  assert.equal(blocks[3].type, 'table');
  assert.equal(blocks[3].rows.length, 2);
  assert.deepEqual(blocks[3].aligns, ['left', 'right']);
  assert.equal(blocks[4].type, 'codeblock');

  // Safe https link and <https://...> autolink become link tokens; javascript: URI stays plain text (zero XSS)
  const inline = parseInlineTokens(
    '[Safe](https://lcweb3.vercel.app) e <https://www.bestbuy.com/site> e [Unsafe](javascript:alert(1))'
  );
  assert.ok(inline.some((t) => t.type === 'link' && t.href === 'https://lcweb3.vercel.app'));
  assert.ok(inline.some((t) => t.type === 'link' && t.href === 'https://www.bestbuy.com/site'));
  assert.ok(!inline.some((t) => t.type === 'link' && t.href.startsWith('javascript:')));
});
