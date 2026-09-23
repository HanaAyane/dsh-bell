<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="dsh-bell：给 DeepSeek Harness 加一声提醒。任务完成用 Funk，任务出错用 Sosumi，需要确认用 Submarine。">
</p>

<p align="center">
  <strong>让任务继续，把注意力留给别处。</strong><br>
  为 DeepSeek Harness 的完成、出错与待确认状态，配上不同的提示音。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#设置你的声音">设置声音</a> ·
  <a href="#平台支持">平台支持</a> ·
  <a href="./LICENSE">MIT License</a>
</p>

---

## 三种状态，听声就知道

**dsh-bell** 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Web 插件。安装后，在 **Settings → 提示音** 中分别设置三种声音，无需一直盯着对话窗口。

| 提醒状态 | 默认声音 · 原始音频 |
| --- | --- |
| ✓ 任务完成 | [Funk](./sounds/Funk.aiff) |
| ! 任务出错 | [Sosumi](./sounds/Sosumi.aiff) |
| ? 需要确认 | [Submarine](./sounds/Submarine.aiff) |

完成与出错提醒在主代理回到空闲状态时播放；确认提醒在出现人工审批请求时播放。

子代理完成、取消任务，以及由宿主自动批准或拒绝、未进入人工确认流程的操作，保持安静。

**独立选音** · **音量调节** · **修改即试听** · **自定义音频** · **持久保存**

## 快速开始

需要先安装支持动态插件的 DeepSeek Harness，并使用 **Web profile**。音频由运行 DSH 的主机播放；远程访问时，声音不会自动转到浏览器所在设备。使用前可查看下方[平台支持](#平台支持)。

### 1. 安装插件

直接从 GitHub 安装：

```sh
dsh plugin --profile web add github:HanaAyane/dsh-bell
```

私有仓库需要安装环境具备相应的 GitHub 访问权限。

### 2. 挂载到宿主

推荐让插件自挂载：把 `dsh-bell` 加进 Web profile 的 `dsh.profile.bundles`（`$DSH_HOME/profiles/web/package.json`）：

```json
{
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-bell"]
    }
  }
}
```

插件通过 `package.json` 里的 `dsh.bundle.patch` 指向自带的 [cordis.patch.yml](./cordis.patch.yml)，无需再手写挂载条目。已有列表时保留原有 bundle，只追加 `dsh-bell`。

也可以手动挂载：把下面这段合并进 **profile patch** `$DSH_HOME/profiles/<profile>/cordis.patch.yml`：

```yaml
- insert:
    - id: bell
      name: 'dsh-bell'
```

> **不要挂到 `$DSH_HOME/cordis.patch.yml`。** home 层在 profile 层之后应用，会整体覆盖同 id 条目的 `config`，于是 Settings → 提示音 的任何修改都会被拒绝保存（`Configuration for "bell" is overridden by a home patch or command-line overlay`）。`--patch` 命令行覆盖层同理。

挂载位置是宿主 composition 层，不是 agent preset。

### 3. 听到第一声

重启 Web profile：

```sh
dsh web
```

打开 **Settings → 提示音**，确认已启用、音量大于 0，再切换一次“任务完成”的音色，即可试听。

## 设置你的声音

三个状态可以各选一个音色，也可以使用自己的音频。在启用状态下，切换音色会试听对应声音；调节音量会试听“任务完成”的声音。

### 内置 14 种音色

`Ping` · `Glass` · `Submarine` · `Pop` · `Purr` · `Tink` · `Hero`<br>
`Sosumi` · `Basso` · `Blow` · `Bottle` · `Frog` · `Funk` · `Morse`

音频随插件保存在 [sounds/](./sounds/)，来源为 macOS 系统提示音。实际选音与音量支持取决于[平台播放器](#平台支持)。

### 换成自己的音频

1. 在任意状态的下拉菜单中选择 **自定义文件…**。
2. 点击 **选择文件…**，选取一段音频。
3. 插件将文件复制到 DSH 主机的 `~/.dsh/dynamic-plugin-sounds/`，并保存新路径。

之后移动或删除原文件，都不会影响已导入的副本。建议使用短音频；单次上传上限约为 **9 MiB**（解码后），可播放格式取决于主机播放器。

<details>
<summary><strong>手动配置与默认值</strong></summary>

设置是这个 Loader 入口（id `bell`）的配置。界面修改会立即持久保存到 profile patch（`$DSH_HOME/profiles/<profile>/cordis.patch.yml`）：

```yaml
- id: bell
  name: dsh-bell
  config:
    enabled: true
    volume: 1              # 0–1，对应 0%–100%
    complete: Funk
    error: Sosumi
    approval: Submarine
```

也可以直接编辑 profile patch，插件会跟随配置变化。三个声音字段接受内置音色名称或 DSH 主机上的音频文件路径；导入自定义音频后，界面会自动保存副本的路径。

DSH 0.1.7 起不再使用 `$DSH_HOME/settings.yaml` 存放设置：该文件只会在启动时导入一次并改名为 `settings.yaml.imported`。导入走的是同一条入口配置通路，因此用 home 层挂载时其中的 `bell` 字段会被拒绝导入（宿主日志记录 `settings: section bell of ... was not imported`）。

</details>

## 平台支持

声音由宿主上的本地播放器输出，各平台支持如下。

| 平台 | 播放方式 | 当前能力 |
| --- | --- | --- |
| macOS | `afplay` | 内置音色、自定义音频与音量控制；格式需由播放器支持 |
| Linux | `paplay` → `aplay` → `tput bel` | 降级提示；当前使用固定系统音频，不应用所选音色、自定义文件或音量 |
| Windows | `ffplay`（FFmpeg） | 内置音色、自定义音频与音量控制；需将 `ffplay` 加入 DSH 进程的 `PATH` |

Linux 的降级路径依赖相应播放器及系统音频文件存在。配置界面中的选项不代表每个平台都已完整实现。

**Windows 准备：** 安装包含 `ffplay.exe` 的 FFmpeg 发行包，将其 `bin` 目录加入 `PATH`，然后在用于启动 DSH 的终端中确认：

```powershell
ffplay -version
```

修改 `PATH` 后重新打开终端并重启 DSH。播放时不显示视频窗口；如果找不到播放器，宿主日志会记录 `[bell] play failed`。

<details>
<summary><strong>工作原理与源码入口</strong></summary>

主代理的完成与错误事件先记录结果，待 `agent/status` 变为 `idle` 时播放一次；错误优先于完成。取消任务没有正常完成或错误标记时不播放。人工审批通过 `approval/request` 触发提醒。

| 文件 | 职责 |
| --- | --- |
| [lib/index.js](./lib/index.js) | 注册 `bell` 配置、监听事件、调用播放器、提供设置与音频导入接口 |
| [lib/client.js](./lib/client.js) | 渲染“提示音”设置页，通过 HTTP 读取和更新配置、上传音频 |
| [sounds/](./sounds/) | 随插件分发的 `.aiff` 音频 |
| [cordis.patch.yml](./cordis.patch.yml) | 自挂载 bundle patch（由 `dsh.bundle.patch` 引用） |
| [package.json](./package.json) | 插件入口、bundle 自挂载、Web 客户端声明与依赖范围 |

设置接口为 `/dsh-bell/settings`，音频导入接口为 `/dsh-bell/import`。

</details>

---

**A little sound, a little less waiting.**<br>
Notification sounds for DeepSeek Harness — task complete, task error, and approval needed.

代码采用 [MIT License](./LICENSE)。内置音频来源见上文说明。
