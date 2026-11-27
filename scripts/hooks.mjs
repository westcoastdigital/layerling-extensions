#!/usr/bin/env node
// Adds the extension host's hooks to a layerling checkout: a few lines in nine of its files.
//
//   node scripts/hooks.mjs <path-to-layerling>
//
// Each hook finds its place by what is written there (a tag, a line, a signature), not by line numbers, so
// layerling can move code, add imports and change the lines around a hook without breaking it. Running it twice
// changes nothing. If a hook's place is gone from layerling, it says which hook and which file, and changes nothing.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "core");
const SRC = "apps/web/src";

class Missing extends Error {}

/** Inserts text after (or before) the first match of a pattern. `$indent` becomes the matched line's indentation. */
function insert(source, pattern, text, { before = false } = {}) {
  const match = pattern.exec(source);
  if (!match) throw new Missing(String(pattern));
  const lineStart = source.lastIndexOf("\n", match.index) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart))[0];
  const lines = text.replace(/\$indent/g, indent);
  if (before) return `${source.slice(0, lineStart)}${lines}\n${source.slice(lineStart)}`;
  // After the end of the line the match ends on.
  const end = match.index + match[0].length;
  const newline = source[end - 1] === "\n" ? end - 1 : source.indexOf("\n", end);
  const lineEnd = newline === -1 ? source.length : newline + 1;
  return `${source.slice(0, lineEnd)}${lines}\n${source.slice(lineEnd)}`;
}

function replace(source, pattern, replacement) {
  if (!pattern.test(source)) throw new Missing(String(pattern));
  return source.replace(pattern, replacement);
}

/** An import above the file's first import. */
function addImport(source, line) {
  if (source.includes(line)) return source;
  return insert(source, /^import /m, line, { before: true });
}

const HOOKS = [
  {
    file: "app/layout.tsx",
    what: "<ExtensionHost /> after <NewVersionNotice />",
    marker: "<ExtensionHost />",
    apply: (s) => insert(addImport(s, 'import { ExtensionHost } from "@/components/extensions/ExtensionHost";'), /<NewVersionNotice \/>/, "$indent<ExtensionHost />"),
  },
  {
    file: "app/page.tsx",
    what: "<UpdatesButton /> before <ThemeSwitch /> on the start page",
    marker: "<UpdatesButton />",
    apply: (s) => insert(addImport(s, 'import { UpdatesButton } from "@/components/extensions/UpdatesButton";'), /<ThemeSwitch \/>/, "$indent<UpdatesButton />", { before: true }),
  },
  {
    file: "app/page.tsx",
    what: "<ExtensionProjectMenuItems /> at the top of a design's ⋮ menu",
    marker: "<ExtensionProjectMenuItems ",
    apply: (s) => insert(
      addImport(s, 'import { ExtensionProjectMenuItems } from "@/components/extensions/ExtensionSlots";'),
      /<div className="project-card-menu" role="menu" aria-label=\{t\("dashboard\.optionsFor", \{ name: project\.name \}\)\}>/,
      "$indent  <ExtensionProjectMenuItems projectId={project.id} projectName={project.name} onDone={() => setOpenProjectMenuId(null)} />",
    ),
  },
  {
    file: "components/LayerlingEditor.tsx",
    what: "useExtensionEditorBridge() after the effect that sets executeMcpCommandRef",
    marker: "useExtensionEditorBridge({",
    apply: (s) => insert(
      addImport(s, 'import { useExtensionEditorBridge } from "@/lib/extensions/useExtensionEditorBridge";'),
      /executeMcpCommandRef\.current = executeMcpCommand;\s*\n\s*\}, \[executeMcpCommand\]\);/,
      "  useExtensionEditorBridge({ executeMcpCommandRef, shapesRef, selectedIdsRef, commitShapes, setNotice, shapes, selectedIds });",
    ),
  },
  {
    file: "components/workplane/CommandPalette.tsx",
    what: "useExtensionPaletteCommands() at the top of CommandPalette",
    marker: "useExtensionPaletteCommands(coreCommands)",
    apply: (s) => replace(
      addImport(s, 'import { useExtensionPaletteCommands } from "@/components/extensions/ExtensionSlots";'),
      /export function CommandPalette\(\{ commands, onClose \}([^\n]*)\) \{\n/,
      "export function CommandPalette({ commands: coreCommands, onClose }$1) {\n  const commands = useExtensionPaletteCommands(coreCommands);\n",
    ),
  },
  {
    file: "components/workplane/ShapeContextMenu.tsx",
    what: "useExtensionContextMenuItems() at the top of ShapeContextMenu",
    marker: "useExtensionContextMenuItems(coreItems)",
    apply: (s) => replace(
      addImport(s, 'import { useExtensionContextMenuItems } from "@/components/extensions/ExtensionSlots";'),
      /export function ShapeContextMenu\(\{ x, y, label, items, onClose \}(: \{[\s\S]*?\n\})\) \{\n/,
      "export function ShapeContextMenu({ x, y, label, items: coreItems, onClose }$1) {\n  const items = useExtensionContextMenuItems(coreItems);\n",
    ),
  },
  {
    file: "components/workplane/SecondaryToolbar.tsx",
    what: "<ExtensionToolbarSection /> after the ribbon's shapes section",
    marker: "<ExtensionToolbarSection ",
    apply: (s) => insert(
      addImport(s, 'import { ExtensionToolbarSection } from "@/components/extensions/ExtensionSlots";'),
      /<\/ShapeMenuPanel>,\n\s*\) : null\}\n\s*<\/div>\n/,
      "        {simpleMode ? null : <ExtensionToolbarSection disabled={historyViewActive} />}",
    ),
  },
  {
    file: "components/workplane/ShapeInspector.tsx",
    what: "<ExtensionShapeOptions /> at the top of the inspector's cards",
    marker: "<ExtensionShapeOptions ",
    apply: (s) => insert(
      addImport(s, 'import { ExtensionShapeOptions } from "@/components/extensions/ExtensionSlots";'),
      /\{!minimized \? \(\n\s*<>\n/,
      "      <ExtensionShapeOptions key={`extension-options-${shape.id}`} shape={shape} disabled={frozen} />",
    ),
  },
  {
    file: "components/workplane/ShapeLibraryList.tsx",
    what: "<ExtensionShapeSection /> after the custom shapes (search results and full list)",
    marker: "<ExtensionShapeSection ",
    apply: (s) => {
      let next = addImport(s, 'import { ExtensionShapeSection } from "@/components/extensions/ExtensionSlots";');
      next = insert(next, /\{customMatchCount > 0 \? customNode : null\}/, "$indent<ExtensionShapeSection query={query} />");
      return insert(next, /^[ \t]*\{customNode\}$/m, "$indent<ExtensionShapeSection />");
    },
  },
  {
    file: "components/workplane/WorkspaceSettingsModal.tsx",
    what: "the Extensions tab in Settings (section name, help link, nav button, content)",
    marker: "<ExtensionSettingsSection />",
    apply: (s) => {
      let next = addImport(s, 'import { ExtensionSettingsNavButton, ExtensionSettingsSection } from "@/components/extensions/ExtensionSlots";');
      next = replace(next, /type WorkspaceSettingsSection = ([^;]+);/, 'type WorkspaceSettingsSection = $1 | "extensions";');
      next = replace(next, /(const SETTINGS_HELP_SECTION[^=]*= \{[\s\S]*?)\n\};/, '$1\n  extensions: "settingsAppearance",\n};');
      next = insert(
        next,
        /^[ \t]*<\/nav>$/m,
        '$indent  <ExtensionSettingsNavButton active={activeSection === "extensions" && !query} onSelect={() => { setQuery(""); setActiveSection("extensions"); }} />',
        { before: true },
      );
      // After the backups tab's content.
      return insert(
        next,
        /\{showsSection\("backups"\) \? \([\s\S]*?\n[ \t]*\) : null\}\n/,
        '$indent{!query && activeSection === "extensions" ? (\n$indent  <section className="workspace-settings-section" data-settings-section="extensions">\n$indent    <ExtensionSettingsSection />\n$indent  </section>\n$indent) : null}',
      );
    },
  },
];

let failed = 0;
const pending = new Map();
for (const hook of HOOKS) {
  const file = path.join(root, SRC, hook.file);
  if (!existsSync(file)) {
    console.error(`  ✗ ${hook.file}: file not found (${hook.what})`);
    failed += 1;
    continue;
  }
  const source = pending.get(file) ?? readFileSync(file, "utf8");
  if (source.includes(hook.marker)) {
    console.log(`  = ${hook.file}: ${hook.what} (already there)`);
    continue;
  }
  try {
    pending.set(file, hook.apply(source));
    console.log(`  ✓ ${hook.file}: ${hook.what}`);
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    console.error(`  ✗ ${hook.file}: can't find the place for ${hook.what} (looked for ${error.message})`);
    failed += 1;
  }
}

if (failed) {
  console.error(`\n${failed} hook${failed === 1 ? "" : "s"} couldn't be placed: layerling changed there. Nothing was changed.`);
  console.error("Pin the last layerling that worked (LAYERLING_REF=v1.x.y scripts/update.sh), and open an issue on");
  console.error("layerling-extensions with the layerling version and the lines above.");
  process.exit(1);
}
for (const [file, source] of pending) writeFileSync(file, source);