import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// cliErrorCode.ts 是纯函数模块：只有一句类型注解，去掉后可直接当 ESM 加载，
// 这样测试零依赖（不需要安装 esbuild / tsc）。
const source = fs.readFileSync(path.join(desktopDir, 'src/cliErrorCode.ts'), 'utf8')
    .replace('(message: string): string', '(message)');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const {desktopCliErrorCode} = await import(moduleUrl);

test('passes through real CLI error codes from the Rust bridge message', () => {
    // 这些是 Rust cli.rs / hub 会真实返回的错误码，必须原样透传，
    // 不能被压成 E_NO_DEVICE_HUB（那会把来源校验失败误报成网络问题）。
    for (const code of ['E_ORIGIN', 'E_AUTH', 'E_HOST', 'E_ARGS', 'E_ROUTE',
        'E_DEVICE_AUTH_REQUIRED', 'E_DEVICE_RESPONSE', 'E_NO_DEVICE_HUB']) {
        assert.equal(desktopCliErrorCode(code), code, code);
    }
});

test('extracts the code from a message that carries a human-readable suffix', () => {
    assert.equal(desktopCliErrorCode('E_NO_DEVICE_HUB: missing CLI pairing code'), 'E_NO_DEVICE_HUB');
    assert.equal(desktopCliErrorCode('E_ORIGIN: An exact desktop or loopback editorOrigin is required'), 'E_ORIGIN');
    assert.equal(desktopCliErrorCode('E_AUTH: Local desktop CLI bearer authorization required'), 'E_AUTH');
});

test('falls back to E_NO_DEVICE_HUB when no error code is present', () => {
    assert.equal(desktopCliErrorCode(''), 'E_NO_DEVICE_HUB');
    assert.equal(desktopCliErrorCode('connection refused'), 'E_NO_DEVICE_HUB');
    assert.equal(desktopCliErrorCode('spawn ENOENT'), 'E_NO_DEVICE_HUB');
});

test('does not mistake lowercase or partial tokens for error codes', () => {
    assert.equal(desktopCliErrorCode('e_origin'), 'E_NO_DEVICE_HUB');
    assert.equal(desktopCliErrorCode('ORIGIN'), 'E_NO_DEVICE_HUB');
});
