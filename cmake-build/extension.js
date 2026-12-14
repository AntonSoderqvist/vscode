// SPDX-License-Identifier: Apache-2.0
// CMake Build: a centered picker of the build configurations in the current
// project, building the chosen one as a VS Code task (output in the terminal
// panel, errors in Problems). Configurations come from:
//   - CMakePresets.json / CMakeUserPresets.json build presets
//   - existing build directories (any folder with a CMakeCache.txt), one
//     entry per config for multi-config generators (e.g. Visual Studio)
//   - "+ New build directory": choose a build type and folder name, then
//     configure and build
// The picker opens in navigate (normal) mode: j/k move, l/Enter build,
// i or / search, Esc close. The last configuration built is preselected.
const vscode = require("vscode");
const fs = require("fs/promises");
const path = require("path");

const VISIBLE = "cmakeBuild.visible";
const NAVIGATING = "cmakeBuild.navigating";
const IN_STEP = "cmakeBuild.inStep";
const LAST_KEY = "cmakeBuild.last";
const BUILD_TYPES = ["Debug", "Release", "RelWithDebInfo", "MinSizeRel"];

const readJson = async (file) => {
	try {
		return JSON.parse(await fs.readFile(file, "utf8"));
	} catch {
		return null;
	}
};

const exists = (p) => fs.access(p).then(() => true, () => false);

// --- presets ---

async function loadPresets(root) {
	const files = [await readJson(path.join(root, "CMakePresets.json")), await readJson(path.join(root, "CMakeUserPresets.json"))];
	const configure = {};
	const build = [];
	for (const f of files.filter(Boolean)) {
		for (const p of f.configurePresets ?? []) configure[p.name] = p;
		for (const p of f.buildPresets ?? []) build.push(p);
	}
	return { configure, build };
}

// Follow "inherits" to find a configure preset's binaryDir, expanding the
// common macros. Returns null when it can't be worked out.
function binaryDirOf(root, configure, name, seen = new Set(), presetName = name) {
	const preset = configure[name];
	if (!preset || seen.has(name)) return null;
	seen.add(name);
	let dir = preset.binaryDir;
	if (!dir) {
		for (const parent of [].concat(preset.inherits ?? [])) {
			const found = binaryDirOf(root, configure, parent, seen, presetName);
			if (found) return found;
		}
		return null;
	}
	if (/\$(env|penv)\{|\$vendor\{/.test(dir)) return null;
	dir = dir
		.replace(/\$\{sourceDir\}/g, root)
		.replace(/\$\{sourceParentDir\}/g, path.dirname(root))
		.replace(/\$\{sourceDirName\}/g, path.basename(root))
		.replace(/\$\{presetName\}/g, presetName);
	return path.resolve(root, dir);
}

// --- build directories ---

async function findBuildDirs(root) {
	const dirs = [];
	const visit = async (dir, depth) => {
		if (await exists(path.join(dir, "CMakeCache.txt"))) {
			dirs.push(dir);
			return;
		}
		if (depth === 0) return;
		let entries = [];
		try {
			entries = await fs.readdir(dir, { withFileTypes: true });
		} catch {}
		for (const e of entries) {
			if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") {
				await visit(path.join(dir, e.name), depth - 1);
			}
		}
	};
	await visit(root, 3);
	return dirs.filter((d) => d !== root);
}

async function readCache(dir) {
	const cache = {};
	try {
		const text = await fs.readFile(path.join(dir, "CMakeCache.txt"), "utf8");
		for (const m of text.matchAll(/^([A-Za-z_][\w-]*):[A-Z]+=(.*)$/gm)) cache[m[1]] = m[2].trim();
	} catch {}
	return cache;
}

// --- picker items ---

async function collectItems(root) {
	const items = [];
	const { configure, build } = await loadPresets(root);
	for (const p of build) {
		if (p.hidden) continue;
		const binaryDir = p.configurePreset ? binaryDirOf(root, configure, p.configurePreset) : null;
		items.push({
			label: `$(gear) ${p.displayName ?? p.name}`,
			description: `build preset${p.configurePreset ? ` · configure: ${p.configurePreset}` : ""}`,
			key: `preset:${p.name}`,
			preset: p.name,
			configurePreset: p.configurePreset,
			binaryDir,
		});
	}
	for (const dir of await findBuildDirs(root)) {
		const cache = await readCache(dir);
		const rel = path.relative(root, dir);
		const generator = cache.CMAKE_GENERATOR ?? "";
		const configs = cache.CMAKE_CONFIGURATION_TYPES?.split(";").filter(Boolean);
		if (configs?.length) {
			for (const config of configs) {
				items.push({ label: `$(folder) ${rel} · ${config}`, description: generator, key: `dir:${rel}:${config}`, dir, config });
			}
		} else {
			const type = cache.CMAKE_BUILD_TYPE || "default";
			items.push({ label: `$(folder) ${rel}`, description: [type, generator].filter(Boolean).join(" · "), key: `dir:${rel}`, dir });
		}
	}
	items.push({ label: "$(add) New build directory", description: "configure + build", key: "new", isNew: true });
	return items;
}

// --- running cmake as tasks ---

function runTask(root, name, args) {
	const folder = vscode.workspace.workspaceFolders?.find((f) => f.uri.fsPath === root) ?? vscode.TaskScope.Workspace;
	const task = new vscode.Task(
		{ type: "cmake-build", task: name },
		folder,
		name,
		"cmake",
		new vscode.ProcessExecution("cmake", args, { cwd: root }),
		["$gcc", "$msCompile"]
	);
	task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, clear: true, panel: vscode.TaskPanelKind.Shared };
	return new Promise(async (resolve) => {
		const execution = await vscode.tasks.executeTask(task);
		const sub = vscode.tasks.onDidEndTaskProcess((e) => {
			if (e.execution === execution) {
				sub.dispose();
				resolve(e.exitCode ?? 1);
			}
		});
	});
}

async function build(root, item) {
	if (item.preset) {
		if (item.configurePreset && (!item.binaryDir || !(await exists(path.join(item.binaryDir, "CMakeCache.txt"))))) {
			if ((await runTask(root, `configure ${item.configurePreset}`, ["--preset", item.configurePreset])) !== 0) return;
		}
		await runTask(root, `build ${item.preset}`, ["--build", "--preset", item.preset]);
	} else {
		const args = ["--build", item.dir];
		if (item.config) args.push("--config", item.config);
		await runTask(root, `build ${path.relative(root, item.dir)}${item.config ? ` (${item.config})` : ""}`, args);
	}
}

function activate(context) {
	let qp = null;
	let step = null; // { kind, resolve } while a choose/ask step is showing

	const setContext = (key, value) => vscode.commands.executeCommand("setContext", key, value);
	const root = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

	const setMode = async (navigating) => {
		await setContext(NAVIGATING, navigating);
		if (!qp || step) return;
		qp.title = navigating
			? "CMake build · NAVIGATE  j/k move · l/Enter build · i search · Esc close"
			: "CMake build · SEARCH  type to filter · Enter build · Esc to navigate";
	};

	const endStep = async (result) => {
		const current = step;
		step = null;
		await setContext(IN_STEP, false);
		current?.resolve(result);
	};

	const startStep = (kind, title, navigating, setup) =>
		new Promise(async (resolve) => {
			step = { kind, resolve };
			await setContext(IN_STEP, true);
			await setContext(NAVIGATING, navigating);
			qp.title = title;
			setup();
		});

	const choose = (title, items) =>
		startStep("choose", `${title}  ·  j/k move · l/Enter choose · Esc cancel`, true, () => {
			qp.value = "";
			qp.items = items;
		});

	const ask = (title, initial) =>
		startStep("ask", `${title}  ·  Enter confirm · Esc cancel`, false, () => {
			qp.items = [];
			qp.value = initial;
		});

	const remember = (item) => context.workspaceState.update(LAST_KEY, item.key);

	const newBuildDir = async (dir) => {
		const type = await choose("Build type", BUILD_TYPES.map((t) => ({ label: t })));
		if (!type) return null;
		const name = await ask("Build directory", `build/${type.label.toLowerCase()}`);
		if (!name) return null;
		return { dir: path.resolve(dir, name), type: type.label };
	};

	const onAccept = async () => {
		if (step?.kind === "choose") return endStep(qp.activeItems[0]);
		if (step?.kind === "ask") return endStep(qp.value.trim());
		const item = qp.activeItems[0];
		const dir = root();
		if (!item || !dir) return;
		if (item.isNew) {
			const created = await newBuildDir(dir);
			if (!created) return showList();
			qp.hide();
			const rel = path.relative(dir, created.dir);
			const ok = await runTask(dir, `configure ${rel}`, ["-S", dir, "-B", created.dir, `-DCMAKE_BUILD_TYPE=${created.type}`]);
			if (ok !== 0) return;
			await context.workspaceState.update(LAST_KEY, `dir:${rel}`);
			await runTask(dir, `build ${rel}`, ["--build", created.dir]);
			return;
		}
		qp.hide();
		await remember(item);
		await build(dir, item);
	};

	const showList = async () => {
		qp.busy = true;
		qp.value = "";
		qp.items = await collectItems(root());
		const last = context.workspaceState.get(LAST_KEY);
		const active = qp.items.find((i) => i.key === last);
		if (active) qp.activeItems = [active];
		qp.busy = false;
		await setMode(true);
	};

	const pick = async () => {
		if (qp) return;
		if (!root()) {
			vscode.window.showErrorMessage("CMake Build: open a folder with a CMake project first");
			return;
		}
		qp = vscode.window.createQuickPick();
		qp.placeholder = "Search build configurations";
		qp.matchOnDescription = true;
		qp.onDidAccept(onAccept);
		qp.onDidHide(() => {
			if (step) endStep(undefined);
			setContext(VISIBLE, false);
			setContext(NAVIGATING, false);
			setContext(IN_STEP, false);
			qp.dispose();
			qp = null;
		});
		await vscode.commands.executeCommand("workbench.action.alignQuickInputCenter").then(undefined, () => {});
		await setContext(VISIBLE, true);
		qp.show();
		await showList();
	};

	// Build the last configuration without asking (falls back to the picker).
	const buildLast = async () => {
		const dir = root();
		const last = context.workspaceState.get(LAST_KEY);
		const item = dir && last && (await collectItems(dir)).find((i) => i.key === last);
		if (item) await build(dir, item);
		else await pick();
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("cmakeBuild.pick", pick),
		vscode.commands.registerCommand("cmakeBuild.buildLast", buildLast),
		vscode.commands.registerCommand("cmakeBuild.navigate", () => setMode(true)),
		vscode.commands.registerCommand("cmakeBuild.search", () => setMode(false)),
		vscode.commands.registerCommand("cmakeBuild.cancel", async () => {
			await endStep(undefined);
		})
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
