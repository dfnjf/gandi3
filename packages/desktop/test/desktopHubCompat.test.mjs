import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const cliSrc = fs.readFileSync(path.join(repoRoot, 'packages/cli/lib/device-hub.mjs'), 'utf8');
const rustSrc = fs.readFileSync(path.join(desktopDir, 'src-tauri/src/cli.rs'), 'utf8');

/**
 * 背景：桌面版点「连接 CLI」时，17396 上可能已有网页版用的全局 CLI 起的 hub。
 * 它同样应答 /info，但没有 /desktop/connect 路由（返回 404 E_ROUTE），导致桌面连接失败。
 * 修复：Rust 侧收到 E_ROUTE 时停掉旧 hub、用内置 CLI 重启、重试一次。
 *
 * 本测试锁定这个修复依赖的两个契约，防止后续改动悄悄破坏它。
 */

test('the bundled CLI hub exposes /desktop/connect; an incompatible hub returns E_ROUTE', () => {
    // 仓库 CLI（桌面版内置）必须有桌面路由。
    assert.ok(cliSrc.includes("req.url === '/desktop/connect'"), 'bundled CLI must expose /desktop/connect');
    // 路由不存在时 hub 统一返回 E_ROUTE（这是 Rust 侧判定"hub 不兼容"的信号）。
    assert.ok(cliSrc.includes("failure('E_ROUTE', 'Unknown hub route'") ||
        cliSrc.includes("failure('E_ROUTE', 'Unsupported service method'"),
        'hub must answer unknown routes with E_ROUTE');
});

test('Rust retries desktop connect with a bundled hub when it sees E_ROUTE', () => {
    assert.ok(rustSrc.includes('err_code == "E_ROUTE"'), 'must detect E_ROUTE');
    assert.ok(rustSrc.includes('replace_hub_with_bundled_cli(app)'), 'must replace hub on E_ROUTE');
    // 重启后再发一次请求（重试），而不是直接报错。
    assert.ok(rustSrc.includes('post_desktop_connect(&code, &body)?'), 'must retry the connect');
    assert.ok(rustSrc.includes('fn stop_running_hub()'), 'must stop the incompatible hub first');
});

test('stop request uses an empty body (service/stop rejects a body)', () => {
    // service/stop 要求空 body，Rust 用原始 TCP 写 Content-Length: 0，不能带 "{}"。
    assert.ok(rustSrc.includes('Content-Length: 0'), 'stop must send an empty body');
});

test('launch_bundled_hub is shared by both the initial start and the retry path', () => {
    // 首次启动和 E_ROUTE 重启都走同一个内置 CLI 入口，避免两条逻辑漂移。
    assert.equal((rustSrc.match(/fn launch_bundled_hub\(/g) ?? []).length, 1);
    assert.ok(rustSrc.includes('launch_bundled_hub(app)'));
});
