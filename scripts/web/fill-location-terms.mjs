#!/usr/bin/env node
/**
 * fill-location-terms — 웹 빌드 산출물의 위치 약관(dist/location-terms.html)에 사업자 정보를 채운다.
 *
 * 저장소가 공개라 상호·주소·전화는 `.env` 에만 둔다(이름은 .env.example). 위치정보법은 약관에 이 값을 적게 하므로
 * 하나라도 비면 빌드를 멈춘다 — 빈칸인 약관이 조용히 올라가지 않게.
 *
 * 사용: node scripts/web/fill-location-terms.mjs [dist 경로]   (기본 ./dist)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FILE = path.join(path.resolve(process.argv[2] ?? 'dist'), 'location-terms.html');
if (existsSync('.env')) process.loadEnvFile('.env');

const html = readFileSync(FILE, 'utf8');
const keys = [...new Set([...html.matchAll(/\{\{(BIZ_[A-Z]+)\}\}/g)].map((m) => m[1]))];
const missing = keys.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
  console.error(`fill-location-terms: .env 에 ${missing.join(', ')} 를 넣어야 웹을 빌드할 수 있습니다.`);
  process.exit(1);
}
/** HTML 본문에 그대로 넣기 위한 최소 이스케이프. */
const text = (s) => s.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;');
writeFileSync(FILE, html.replace(/\{\{(BIZ_[A-Z]+)\}\}/g, (_, key) => text(process.env[key])));
console.log(`fill-location-terms: ${keys.length}개 값을 채웠습니다 ✅`);
