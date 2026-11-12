// ============================================================================
// DeepSeek Harness — Bell plugin (HOST half)
// ============================================================================
// A real DSH plugin (installed with `dsh plugin --profile web add <pkg>` and
// mounted in a composition). It listens to agent/approval events and plays a
// local notification sound, with durable settings via DSH plugin Config, plus a
// custom-audio upload route (browser `fetch` -> `webServer` route -> copy to
// ~/.dsh/dynamic-plugin-sounds/).
//
// macOS uses afplay; Windows uses ffplay; Linux falls back to paplay/aplay.
// ============================================================================
import z from '@deepseek-ai/schemastery'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const NAMESPACE = 'bell'

// The plugin's own bundled sound files (the macOS system sounds copied here).
const BUNDLED_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'sounds')

// Plugin-owned directory for copied custom audio files. Writing here uses
// Node's fs directly (a trusted host-plane write), not the sandboxed shell.
const SOUND_DIR = join(homedir(), '.dsh', 'dynamic-plugin-sounds')

// Sound palette — bundled macOS sounds. Keys are what the settings UI exposes
// and what the settings document stores. A sound value may also be an
// arbitrary file path (set by the custom-upload flow).
const SOUNDS = {
  Ping: join(BUNDLED_DIR, 'Ping.aiff'),
  Glass: join(BUNDLED_DIR, 'Glass.aiff'),
  Submarine: join(BUNDLED_DIR, 'Submarine.aiff'),
  Pop: join(BUNDLED_DIR, 'Pop.aiff'),
  Purr: join(BUNDLED_DIR, 'Purr.aiff'),
  Tink: join(BUNDLED_DIR, 'Tink.aiff'),
  Hero: join(BUNDLED_DIR, 'Hero.aiff'),
  Sosumi: join(BUNDLED_DIR, 'Sosumi.aiff'),
  Basso: join(BUNDLED_DIR, 'Basso.aiff'),
  Blow: join(BUNDLED_DIR, 'Blow.aiff'),
  Bottle: join(BUNDLED_DIR, 'Bottle.aiff'),
  Frog: join(BUNDLED_DIR, 'Frog.aiff'),
  Funk: join(BUNDLED_DIR, 'Funk.aiff'),
  Morse: join(BUNDLED_DIR, 'Morse.aiff')
}

const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  volume: z.number().min(0).max(1).default(1).volatile(),
  complete: z.string().default('Funk').volatile(),
  error: z.string().default('Sosumi').volatile(),
  approval: z.string().default('Submarine').volatile()
})

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
// A value is a system-sound KEY or an arbitrary file PATH.
const soundFile = (key) => SOUNDS[key] || key
// Cap custom-audio uploads (base64) at ~9 MB decoded to bound disk/memory use.
const MAX_UPLOAD_BASE64 = 12 * 1024 * 1024

// Linux has no per-file player on this path: the fallback plays one stock
// system sound, so the selected key, custom files and volume do not apply.
const LINUX_FREEDESKTOP_SOUND = '/usr/share/sounds/freedesktop/stereo/complete.oga'
const LINUX_ALSA_SOUND = '/usr/share/sounds/alsa/Front_Center.wav'

function sanitizeFileName(name) {
  const raw = String(name || 'sound')
  const dot = raw.lastIndexOf('.')
  const stem = (dot > 0 ? raw.slice(0, dot) : raw).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'sound'
  const ext = (dot > 0 ? raw.slice(dot) : '').replace(/[^a-zA-Z0-9.]/g, '')
  const stamp = Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36)
  return stem + '-' + stamp + (ext || '.audio')
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let data = ''
    let size = 0
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      size += chunk.length
      if (maxBytes !== undefined && size > maxBytes) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      data += chunk
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

/**
 * Ordered local players for this platform, as `[command, args]`. macOS
 * `afplay` and Windows `ffplay` play the given file at the configured volume;
 * on Linux this path only offers one stock system sound.
 */
function playerCandidates(file, vol) {
  if (process.platform === 'win32') {
    // ffplay (FFmpeg) handles the bundled .aiff files and any custom audio file.
    return [['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(Math.round(vol * 100)), file]]]
  }
  if (process.platform === 'darwin') return [['afplay', ['-v', vol.toFixed(2), file]]]
  return [
    ['paplay', [LINUX_FREEDESKTOP_SOUND]],
    ['aplay', [LINUX_ALSA_SOUND]]
  ]
}

// Play one sound locally. The player is spawned directly instead of through
// `ctx.shell`: a notification must not depend on the shell seam's API, and a
// confined session sandbox would otherwise mute it. A player that cannot run
// reports asynchronously (missing executable), so the list falls through to
// the next candidate and finally to the terminal bell.
function playSound(file, vol) {
  const candidates = playerCandidates(file, vol)
  const attempt = (index) => {
    const candidate = candidates[index]
    if (candidate === undefined) {
      process.stdout.write('\u0007')
      console.error('[bell] play failed: no local audio player found')
      return
    }
    let player
    try {
      player = spawn(candidate[0], candidate[1], { detached: true, stdio: 'ignore', windowsHide: true })
    } catch (err) {
      console.error('[bell] play failed:', err)
      return
    }
    player.on('error', (err) => {
      console.error('[bell] play failed:', candidate[0], err.code || err.message)
      attempt(index + 1)
    })
    player.unref()
  }
  attempt(0)
}

/**
 * Whether an agent is a top-level agent (the root of its runtime tree) rather
 * than a subagent. Only root turns get a chime; subagents stay silent.
 *
 * DSH 0.2.x removed `ctx.agents.roots()`, which this plugin originally used.
 * Current hosts classify a subagent Session through its header `origin`, so
 * that is the primary check. Hosts that still expose `roots()` keep the legacy
 * behavior, and a missing or throwing legacy helper falls back to the header
 * instead of failing the turn that triggered the notification.
 *
 * @param agent - the live agent emitted with the host event.
 * @param legacyRoots - optional legacy `agents.roots` implementation.
 * @returns whether the agent is a root agent; false when no agent is given.
 */
export function isRootAgent(agent, legacyRoots) {
  if (!agent) return false
  if (typeof legacyRoots === 'function') {
    try {
      return legacyRoots().some((root) => root === agent || (root && agent && root.id === agent.id))
    } catch (_e) {
      // The legacy helper is gone or unusable; classify by Session header below.
    }
  }
  try {
    return agent.session?.header?.origin !== 'subagent'
  } catch (_e) {
    // A notification listener must never fail the turn that triggered it.
    return false
  }
}

function apply(ctx, config) {
  const readSettings = () => ({
    enabled: config.enabled.get(),
    volume: config.volume.get(),
    complete: config.complete.get(),
    error: config.error.get(),
    approval: config.approval.get()
  })

  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })

  ctx.inject(['settings', 'agents', 'webServer'], (c) => {

    const play = (key, force) => {
      const cfg = readSettings()
      if (force !== true && !cfg.enabled) return
      playSound(soundFile(key), clamp(Number(cfg.volume) || 0, 0, 1))
    }

    // Only top-level (root) agents matter — subagents are owned children.
    const isRoot = (agent) => {
      let legacyRoots
      try {
        if (typeof c.agents.roots === 'function') legacyRoots = c.agents.roots.bind(c.agents)
      } catch (_e) {
        // Reading the service must never fail a turn; classify by Session header.
      }
      return isRootAgent(agent, legacyRoots)
    }

    // Per-agent turn-outcome flags: an errored turn fires `agent/error`, a
    // normal completion fires `agent/turn-stopping`, an aborted/cancelled turn
    // fires NEITHER. On `agent/status` -> idle we emit exactly one sound.
    const errored = new Set()
    const completed = new Set()

    c.on('agent/error', (payload) => {
      if (!payload || !isRoot(payload.agent)) return
      errored.add(payload.agent.id)
      completed.delete(payload.agent.id)
    })

    c.on('agent/turn-stopping', (payload) => {
      if (!payload || !isRoot(payload.agent)) return
      completed.add(payload.agent.id)
    }, { prepend: true })

    c.on('agent/disposed', (payload) => {
      if (!payload || !payload.agent) return
      errored.delete(payload.agent.id)
      completed.delete(payload.agent.id)
    })

    c.on('agent/status', (payload) => {
      if (!payload || payload.status !== 'idle') return
      if (!isRoot(payload.agent)) return
      const id = payload.agent.id
      const cfg = readSettings()
      if (errored.has(id)) {
        errored.delete(id)
        completed.delete(id)
        play(cfg.error, false)
      } else if (completed.has(id)) {
        completed.delete(id)
        play(cfg.complete, false)
      }
    })

    // Prepend so this runs BEFORE the interactive answerer, which claims the
    // request (does not call next()) and would otherwise swallow this listener.
    c.on('approval/request', (req, next) => {
      play(readSettings().approval, false)
      return next()
    }, { prepend: true })

    // Preview a successful settings write once.
    let lastPreview = 0
    const preview = (next, prev) => {
      if (!next || !next.enabled) return
      const now = Date.now()
      if (now - lastPreview < 300) return
      const soundChanged = ['complete', 'error', 'approval'].find((k) => next[k] !== prev[k])
      if (soundChanged !== undefined) {
        lastPreview = now
        play(next[soundChanged], true)
      } else if (next.volume !== prev.volume) {
        lastPreview = now
        play(next.complete, true)
      }
    }

    // Custom-audio upload route: browser POSTs { name, base64 }; we decode to a
    // binary file under ~/.dsh/dynamic-plugin-sounds/ and return its path.
    const webServer = c.webServer
    if (webServer !== undefined) {
      webServer.register({
        kind: 'exact',
        path: '/dsh-bell/import',
        handler: async (req, res) => {
          const json = (status, body) => {
            res.writeHead(status, { 'content-type': 'application/json' })
            res.end(JSON.stringify(body))
          }
          if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, { error: 'forbidden' })
          if (req.method !== 'POST') return json(405, { error: 'method-not-allowed' })

          let payload = null
          try { payload = JSON.parse(await readBody(req, MAX_UPLOAD_BASE64)) } catch (_e) { /* fall through */ }
          if (!payload || typeof payload.base64 !== 'string' || payload.base64 === '' || typeof payload.name !== 'string' || payload.base64.length > MAX_UPLOAD_BASE64) {
            return json(400, { error: 'invalid-request' })
          }

          const safeName = sanitizeFileName(payload.name)
          const filePath = join(SOUND_DIR, safeName)
          try {
            mkdirSync(SOUND_DIR, { recursive: true })
            writeFileSync(filePath, Buffer.from(payload.base64, 'base64'))
            return json(200, { path: filePath })
          } catch (err) {
            console.error('[bell] import failed:', err)
            return json(500, { error: 'write-failed' })
          }
        }
      })

      // Settings read/write route. The `bell` namespace is NOT in the
      // api-proxy's WEB_SETTINGS_NAMESPACES allowlist, so the client cannot use
      // settingsScope; expose read/write here instead.
      webServer.register({
        kind: 'exact',
        path: '/dsh-bell/settings',
        handler: async (req, res) => {
          const json = (status, body) => {
            res.writeHead(status, { 'content-type': 'application/json' })
            res.end(JSON.stringify(body))
          }
          if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, { error: 'forbidden' })
          if (req.method === 'GET') return json(200, readSettings())
          if (req.method === 'POST') {
            let patch = null
            try { patch = JSON.parse(await readBody(req, 64 * 1024)) } catch (_e) { /* fall through */ }
            if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return json(400, { error: 'invalid-request' })
            try {
              const previous = readSettings()
              await c.settings.update(NAMESPACE, patch)
              const next = readSettings()
              preview(next, previous)
              return json(200, next)
            } catch (err) {
              console.error('[bell] settings write failed:', err)
              return json(500, { error: 'write-failed' })
            }
          }
          return json(405, { error: 'method-not-allowed' })
        }
      })
    }
  })
}

export { Config, apply }
