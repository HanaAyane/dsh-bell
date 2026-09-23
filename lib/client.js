// ============================================================================
// DeepSeek Harness — Bell plugin (CLIENT half)
// ============================================================================
// Browser half. Registers a settings page under `settings.section`, reads/writes
// the durable `bell` namespace via `settingsScope`, and uploads custom
// audio files by POSTing them to the host `/dsh-bell/import` route.
// ============================================================================
window.__ModuleLoader__.load({
  id: "dsh-bell",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    let react = require("react");

    const inject = ["slots"];

    // Must match the keys in lib/index.js (host SOUNDS map).
    const SOUND_KEYS = [
      "Ping", "Glass", "Submarine", "Pop", "Purr", "Tink", "Hero", "Sosumi",
      "Basso", "Blow", "Bottle", "Frog", "Funk", "Morse"
    ];

    function SoundRow(props) {
      const value = props.value || "";
      const isCustom = SOUND_KEYS.indexOf(value) < 0;
      const selectValue = isCustom ? "__custom__" : value;
      const displayName = isCustom && value ? String(value).split("/").pop() : "未选择文件";

      const onSelect = (e) => {
        const v = e.target.value;
        if (v === "__custom__") props.onChange("");
        else props.onChange(v);
      };

      const onFile = (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result);
          const idx = dataUrl.indexOf("base64,");
          const base64 = idx >= 0 ? dataUrl.slice(idx + 7) : "";
          if (!base64) return;
          fetch("/dsh-bell/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: file.name, base64: base64 })
          }).then((r) => r.json()).then((res) => {
            if (res && res.path) props.onChange(res.path);
          }).catch(() => {});
        };
        reader.onerror = () => {};
        reader.readAsDataURL(file);
      };

      return react.createElement("div", null,
        react.createElement("div", { className: "tsd-row" },
          react.createElement("span", { className: "tsd-label" }, props.title),
          react.createElement("select", { className: "tsd-select", value: selectValue, disabled: props.disabled, onChange: onSelect },
            SOUND_KEYS.map((k) => react.createElement("option", { key: k, value: k }, k)),
            react.createElement("option", { value: "__custom__" }, "自定义文件…")
          )
        ),
        isCustom ? react.createElement("div", { className: "tsd-row" },
          react.createElement("span", { className: "tsd-label" }, "文件"),
          react.createElement("span", { className: "tsd-file" }, displayName),
          react.createElement("label", { className: "tsd-file-btn" },
            react.createElement("input", { type: "file", accept: "audio/*", style: { display: "none" }, disabled: props.disabled, onChange: onFile }),
            "选择文件…"
          )
        ) : null
      );
    }

    // One settings write rewrites the profile patch and reconciles the Loader on
    // the Host (~200 ms), so a range drag must not post a write per input event.
    // The thumb follows the local draft; the write coalesces to the newest value
    // once the interaction rests.
    const WRITE_SETTLE_MS = 250;

    function TaskSoundSettings() {
      const [state, setState] = react.useState(null);
      const [draft, setDraft] = react.useState(null);
      const queueRef = react.useRef(null);
      const timerRef = react.useRef(null);
      const sentRef = react.useRef(0);
      const appliedRef = react.useRef(0);
      const inFlightRef = react.useRef(0);
      react.useEffect(() => {
        let alive = true;
        fetch("/dsh-bell/settings").then((r) => r.json()).then((s) => {
          if (alive) setState(s || {});
        }).catch((e) => console.error("[bell] read failed:", e));
        return () => {
          alive = false;
          if (timerRef.current !== null) clearTimeout(timerRef.current);
        };
      }, []);
      const base = state || {};
      const v = draft ? Object.assign({}, base, draft) : base;

      const flush = () => {
        const patch = queueRef.current;
        queueRef.current = null;
        if (patch === null) return;
        const id = ++sentRef.current;
        inFlightRef.current += 1;
        fetch("/dsh-bell/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch)
        }).then((r) => r.json()).then((next) => {
          if (!next || typeof next !== "object") return;
          // A reply older than one already applied must not roll the UI back.
          if (id < appliedRef.current) return;
          appliedRef.current = id;
          setState(next);
        }).catch((e) => {
          console.error("[bell] write failed:", patch, e);
        }).then(() => {
          inFlightRef.current -= 1;
          // Keep the optimistic draft while a newer value is queued or still in
          // flight, so the thumb never snaps back under the pointer.
          if (inFlightRef.current === 0 && queueRef.current === null) setDraft(null);
        });
      };

      const stage = (patch) => {
        setDraft((d) => Object.assign({}, d || {}, patch));
        queueRef.current = Object.assign({}, queueRef.current, patch);
      };

      // Discrete controls (the switch and the sound pickers) persist at once.
      const write = (field, val) => {
        const patch = {};
        patch[field] = val;
        stage(patch);
        if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
        flush();
      };

      // A range drag persists once the value rests instead of per input event.
      const writeOnSettle = (field, val) => {
        const patch = {};
        patch[field] = val;
        stage(patch);
        if (timerRef.current !== null) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => { timerRef.current = null; flush(); }, WRITE_SETTLE_MS);
      };
      const pct = Math.round((typeof v.volume === "number" ? v.volume : 1) * 100);

      return react.createElement("div", { className: "tsd-page" },
        react.createElement("div", { className: "tsd-head" },
          react.createElement("h2", { className: "tsd-title" }, "提示音"),
          react.createElement("p", { className: "tsd-sub" }, "任务完成、任务出错、需要确认时分别播放提示音；取消任务、自动放行、子代理完成不触发。")
        ),
        react.createElement("div", { className: "tsd-row" },
          react.createElement("span", { className: "tsd-label" }, "启用"),
          react.createElement("label", { className: "tsd-switch" },
            react.createElement("input", { type: "checkbox", checked: !!v.enabled, onChange: (e) => write("enabled", e.target.checked) }),
            react.createElement("span", { className: "tsd-knob" })
          )
        ),
        react.createElement("div", { className: "tsd-row" },
          react.createElement("span", { className: "tsd-label" }, "音量"),
          react.createElement("input", { className: "tsd-range", type: "range", min: 0, max: 100, step: 1, value: pct, disabled: !v.enabled, onChange: (e) => writeOnSettle("volume", Number(e.target.value) / 100) }),
          react.createElement("span", { className: "tsd-val" }, pct + "%")
        ),
        react.createElement(SoundRow, { title: "任务完成", value: v.complete, disabled: !v.enabled, onChange: (val) => write("complete", val) }),
        react.createElement(SoundRow, { title: "任务出错", value: v.error, disabled: !v.enabled, onChange: (val) => write("error", val) }),
        react.createElement(SoundRow, { title: "需要确认", value: v.approval, disabled: !v.enabled, onChange: (val) => write("approval", val) })
      );
    }

    const CSS = ".tsd-page{display:flex;flex-direction:column;gap:2px;padding:2px 0;color:var(--dsw-alias-label-primary);font-size:14px}" +
      ".tsd-head{margin-bottom:10px}" +
      ".tsd-title{margin:0 0 4px;font-size:16px;font-weight:600}" +
      ".tsd-sub{margin:0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.5}" +
      ".tsd-row{display:flex;align-items:center;gap:12px;min-height:36px;padding:5px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}" +
      ".tsd-label{flex:0 0 auto;min-width:96px}" +
      ".tsd-switch{position:relative;display:inline-block;width:46px;height:26px;flex:0 0 auto;vertical-align:middle}" +
      ".tsd-switch input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;z-index:2;appearance:none;-webkit-appearance:none}" +
      ".tsd-knob{position:absolute;top:0;left:0;right:0;bottom:0;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:26px;transition:background-color .15s ease,border-color .15s ease;pointer-events:none}" +
      ".tsd-knob::before{content:'';position:absolute;height:20px;width:20px;left:3px;top:3px;background:#fff;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .15s ease}" +
      ".tsd-switch input:checked+.tsd-knob{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}" +
      ".tsd-switch input:checked+.tsd-knob::before{transform:translateX(20px)}" +
      ".tsd-range{flex:1 1 auto;accent-color:var(--dsw-alias-brand-primary)}" +
      ".tsd-range:disabled{opacity:.5;cursor:not-allowed}" +
      ".tsd-val{flex:0 0 auto;min-width:40px;text-align:right;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}" +
      ".tsd-select{font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:5px 8px}" +
      ".tsd-select:disabled{opacity:.5;cursor:not-allowed}" +
      ".tsd-file{flex:1 1 auto;color:var(--dsw-alias-label-secondary);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".tsd-file-btn{font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 10px;cursor:pointer}";

    function apply(ctx) {
      console.log("[bell] client apply");
      ctx.effect(() => {
        const tag = document.createElement("style");
        tag.dataset.plugin = "dsh-bell";
        tag.textContent = CSS;
        document.head.append(tag);
        return () => tag.remove();
      });
      ctx.slots.inject("settings.section", () => ctx.slots.register(
        { name: "settings.section", id: "bell", order: 30, label: "提示音" },
        () => react.createElement(TaskSoundSettings)
      ));
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
