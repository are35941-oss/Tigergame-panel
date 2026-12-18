import test from 'node:test';
import assert from 'node:assert/strict';
import { getJavaVersionForMinecraft, JAVA_VERSION_OPTIONS } from './minecraftJava';

test('getJavaVersionForMinecraft detects modern and legacy versions', () => {
  assert.equal(getJavaVersionForMinecraft('1.21.4', 'PAPER'), '21');
  assert.equal(getJavaVersionForMinecraft('1.20.5', 'PAPER'), '21');
  assert.equal(getJavaVersionForMinecraft('1.20.4', 'PAPER'), '17');
  assert.equal(getJavaVersionForMinecraft('1.16.5', 'PAPER'), '11');
  assert.equal(getJavaVersionForMinecraft('1.12.2', 'PAPER'), '8');
  assert.equal(getJavaVersionForMinecraft('26.1', 'PAPER'), '25');
});

test('getJavaVersionForMinecraft handles non-Java runtimes and proxies', () => {
  assert.equal(getJavaVersionForMinecraft('20', 'NODEJS'), '');
  assert.equal(getJavaVersionForMinecraft('3.11', 'PYTHON'), '');
  assert.equal(getJavaVersionForMinecraft('3.3.0', 'VELOCITY'), '21');
  assert.equal(getJavaVersionForMinecraft('1.20', 'BUNGEECORD'), '17');
});

test('JAVA_VERSION_OPTIONS exposes auto-detect and supported JDKs', () => {
  assert.ok(JAVA_VERSION_OPTIONS.some((opt) => opt.value === ''));
  assert.ok(JAVA_VERSION_OPTIONS.some((opt) => opt.value === '21'));
  assert.ok(JAVA_VERSION_OPTIONS.some((opt) => opt.value === '8'));
});
