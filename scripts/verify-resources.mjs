#!/usr/bin/env node
/**
 * Verify candidate learning resources before they enter the catalogue.
 * Fetches each external candidate URL once (no account, no API, generic client name), keeps
 * only pages that answer 200 on the expected host, and stamps them with today's date.
 * Run manually: node scripts/verify-resources.mjs   (it never runs automatically)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const CANDIDATES = new URL('../content/resources.candidates.json', import.meta.url);
const CATALOGUE = new URL('../content/resources.json', import.meta.url);
const ALLOWED_HOSTS = new Set(['lichess.org']);
const today = new Date().toISOString().slice(0, 10);

const candidates = JSON.parse(readFileSync(CANDIDATES, 'utf8'));
const catalogue = JSON.parse(readFileSync(CATALOGUE, 'utf8'));
const internal = catalogue.filter((r) => r.source === 'chesslab');
const verified = [];

for (const c of candidates) {
  const url = new URL(c.url);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    console.log(`SKIP  ${c.id}: host not allowed (${url.hostname})`);
    continue;
  }
  try {
    const res = await fetch(c.url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'ChessLab resource check (self-hosted, open source)' },
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.text();
    const title = /<title>([^<]*)<\/title>/i.exec(body)?.[1]?.trim() ?? '';
    const finalHost = new URL(res.url).hostname;
    if (res.status === 200 && ALLOWED_HOSTS.has(finalHost)) {
      verified.push({ ...c, lastVerified: today });
      console.log(`OK    ${c.id}: ${res.status} "${title}"`);
    } else {
      console.log(`FAIL  ${c.id}: ${res.status} at ${res.url} "${title}"`);
    }
  } catch (e) {
    console.log(`FAIL  ${c.id}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 1000)); // be gentle: one request per second
}

writeFileSync(CATALOGUE, JSON.stringify([...internal, ...verified], null, 2) + '\n');
console.log(
  `\n${verified.length}/${candidates.length} external resources verified; catalogue written.`,
);
