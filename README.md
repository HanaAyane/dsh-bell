# dsh-bell

> 中文摘要：一个可安装的 DeepSeek Harness 插件，在「任务完成 / 任务出错 / 需要确认」三种状态分别播放不同的提示音，支持自定义音频文件（弹窗选择并复制到插件目录），持久化配置，并排除子代理完成、取消任务和自动放行的误报。

An installable [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that plays a distinct notification sound when a conversation task **completes**, **errors**, or **needs your confirmation** — so you can step away and hear when the agent is done or needs you.

## Features

- **Three independent sounds**, one per state, with durable settings:
  | State | Trigger | Default |
  |---|---|---|
  | Task complete | root agent turns `idle` after a normal completion | `Funk` |
  | Task error | root agent `agent/error` | `Sosumi` |
  | Needs confirmation | `approval/request` (actual prompt only) | `Submarine` |
- **Settings page** (Settings → 提示音): enable switch, volume slider, and a per-state sound picker. Settings persist in the user settings document.
- **Custom audio files**: pick any audio file from a native file dialog; it is copied into `~/.dsh/dynamic-plugin-sounds/` so the original can move or be deleted without breaking playback.
- **Preview**: changing a sound plays it immediately.
- **Sensibly silent for** subagent completions, cancelled tasks, and auto-approved/auto-rejected actions.

## Install

No npm publish required — install straight from GitHub:

```sh
dsh plugin --profile web add github:HanaAyane/dsh-bell
```

Then mount it in the host patch layer. Save the provided [`cordis.patch.yml`](cordis.patch.yml) as `$DSH_HOME/cordis.patch.yml` (or merge its `insert` block into your existing one):

```yaml
- insert:
    - id: bell
      name: 'dsh-bell'
```

Restart the profile (`dsh web`). The plugin registers a "提示音" section in **Settings**.

## Configure

Open **Settings → 提示音**. Changes are saved immediately to the durable user settings (`$DSH_HOME/settings.yaml` under the `bell:` section):

```yaml
bell:
  enabled: true
  volume: 1
  complete: Funk          # a system-sound key…
  error: Sosumi
  approval: /Users/you/.dsh/dynamic-plugin-sounds/my-sound-abc.mp3   # …or a custom file path
```

You can also edit that file directly; the plugin hot-reloads it.

## Custom audio files

For any state, choose **Custom file…** in its sound picker, then **选择文件…** to open a native file dialog. The file is read in the browser, POSTed to the host route `/dsh-bell/import`, decoded, and written to:

```
~/.dsh/dynamic-plugin-sounds/<sanitized-name>-<timestamp>.<ext>
```

Playback then uses that copy, so the original file can be moved or deleted freely.

## How it works

- **`lib/index.js`** (host): registers the `bell` settings namespace, listens to `agent/status` / `agent/error` / `agent/turn-stopping` / `approval/request`, plays the sound through the `shell` service (`afplay` on macOS), and serves the `/dsh-bell/import` upload route through `webServer`.
- **`lib/client.js`** (browser): renders the settings page, reads/writes the namespace via `settingsScope`, and uploads custom files with `fetch`.

Turn-outcome detection: `agent/error` marks an errored turn, `agent/turn-stopping` marks a normal completion, and `agent/status → idle` emits exactly one sound (or none — a cancelled turn fires *neither* of the first two). Only **root** agents chime, so subagent completions never do.

## Sound palette

System keys map to the **bundled** copy of the macOS system sounds (`sounds/*.aiff`, shipped with the plugin): `Ping`, `Glass`, `Submarine`, `Pop`, `Purr`, `Tink`, `Hero`, `Sosumi`, `Basso`, `Blow`, `Bottle`, `Frog`, `Funk`, `Morse`. The plugin plays its own copies, so it does not depend on the macOS system sounds existing.

## Platform notes

- **macOS**: `afplay` (plays the bundled `.aiff` and any audio file).
- **Linux**: falls back to `paplay` / `aplay`.
- **Windows**: not handled (terminal-bell fallback).

## Repository layout

```
lib/index.js        Host half (ESM plugin: exports `apply`)
lib/client.js       Client half (module-loader bundle: exports `apply` + `inject`)
sounds/             Bundled macOS system sounds (.aiff), copied from /System/Library/Sounds
cordis.patch.yml    Host-composition mount snippet
package.json        Package metadata (`main`, `dsh.client`, peer deps)
README.md           This file
LICENSE             MIT
```

## License

[MIT](LICENSE)
