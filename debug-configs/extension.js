// SPDX-License-Identifier: Apache-2.0
// Debug Configs: a centered list of the project's launch.json configurations.
// It opens in navigate (normal) mode, where the keys in package.json apply:
// j/k move, l/Enter run, a add, e edit, dd delete, i or / search, Esc close.
//
// Adding and deleting are "steps" shown in the same picker: a list to choose
// from (j/k, l/Enter) or a text prompt (type, Enter). Esc cancels a step and
// returns to the list. Configurations are saved through the settings API,
// which rewrites .vscode/launch.json (comments in it are not kept).
const vscode = require("vscode");

const VISIBLE = "debugConfigs.visible";
const NAVIGATING = "debugConfigs.navigating";
const IN_STEP = "debugConfigs.inStep";

const PICK_PROCESS = "${command:taskManager.pickProcess}";

// Each template asks for these fields, then builds the configuration.
const TEMPLATES = [
	{
		label: "C/C++: launch executable",
		description: "cppvsdbg",
		fields: [
			["program", "Program to run", "${workspaceFolder}/build/"],
			["args", "Arguments (space separated, optional)", ""],
		],
		build: (name, f) => ({
			name,
			type: "cppvsdbg",
			request: "launch",
			program: f.program,
			args: f.args ? f.args.split(/\s+/) : [],
			cwd: "${workspaceFolder}",
			console: "integratedTerminal",
		}),
	},
	{
		label: "C/C++: attach to process",
		description: "cppvsdbg · asks for the process each time",
		fields: [],
		build: (name) => ({ name, type: "cppvsdbg", request: "attach", processId: PICK_PROCESS }),
	},
	{
		label: "Python: attach to process",
		description: "debugpy · asks for the process each time",
		fields: [],
		build: (name) => ({ name, type: "debugpy", request: "attach", processId: PICK_PROCESS }),
	},
	{
		label: "Node: attach to process",
		description: "node · asks for the process each time",
		fields: [],
		build: (name) => ({ name, type: "node", request: "attach", processId: PICK_PROCESS }),
	},
];

function activate(context) {
	let qp = null;
	let step = null; // { resolve } while a choose/ask step is showing

	const setContext = (key, value) => vscode.commands.executeCommand("setContext", key, value);
	const folder = () => vscode.workspace.workspaceFolders?.[0];
	const launchConfig = () => vscode.workspace.getConfiguration("launch", folder()?.uri);
	// Only the project's own configurations (not ones from user settings) are edited.
	const projectConfigs = () => launchConfig().inspect("configurations")?.workspaceFolderValue ?? [];
	const save = (configs) =>
		launchConfig().update("configurations", configs, vscode.ConfigurationTarget.WorkspaceFolder);

	const setMode = async (navigating) => {
		await setContext(NAVIGATING, navigating);
		if (!qp || step) return;
		qp.title = navigating
			? "Debug configurations · NAVIGATE  j/k move · l run · a add · e edit · dd delete · i search · Esc close"
			: "Debug configurations · SEARCH  type to filter · Enter run · Esc to navigate";
	};

	const showList = async (select) => {
		const configs = launchConfig().get("configurations") ?? [];
		const compounds = launchConfig().get("compounds") ?? [];
		qp.placeholder = configs.length || compounds.length ? "Search configurations" : "No configurations yet: press a to add one";
		qp.value = "";
		qp.items = [
			...configs.map((c) => ({
				label: c.name,
				description: [c.type, c.request].filter(Boolean).join(" · "),
				detail: [c.program ?? c.module ?? "", ...(c.args ?? [])].join(" ").trim() || undefined,
				name: c.name,
			})),
			...compounds.map((c) => ({ label: c.name, description: "compound", name: c.name })),
		];
		const active = select && qp.items.find((i) => i.name === select);
		if (active) qp.activeItems = [active];
		await setMode(true);
	};

	// --- steps: the picker temporarily becomes a choice list or a text prompt ---

	const beginStep = async (title, navigating) => {
		await setContext(IN_STEP, true);
		await setContext(NAVIGATING, navigating);
		qp.title = title;
	};

	const endStep = async (result) => {
		const current = step;
		step = null;
		await setContext(IN_STEP, false);
		current?.resolve(result);
	};

	const choose = (title, items) =>
		new Promise(async (resolve) => {
			step = { resolve, kind: "choose" };
			await beginStep(`${title}  ·  j/k move · l/Enter choose · Esc cancel`, true);
			qp.placeholder = "";
			qp.value = "";
			qp.items = items;
		});

	const ask = (title, initial = "") =>
		new Promise(async (resolve) => {
			step = { resolve, kind: "ask" };
			await beginStep(`${title}  ·  Enter confirm · Esc cancel`, false);
			qp.items = [];
			qp.placeholder = "";
			qp.value = initial;
		});

	const onAccept = () => {
		if (step?.kind === "choose") return endStep(qp.activeItems[0]);
		if (step?.kind === "ask") return endStep(qp.value.trim());
		const item = qp.activeItems[0];
		if (!item) return;
		qp.hide();
		vscode.debug.startDebugging(folder(), item.name).then((ok) => {
			if (!ok) vscode.window.showErrorMessage(`Could not start "${item.name}"`);
		});
	};

	// --- actions ---

	const add = async () => {
		if (!qp || step) return;
		if (!folder()) {
			vscode.window.showErrorMessage("Debug Configs: open a folder to add configurations");
			return;
		}
		const template = await choose("New configuration", TEMPLATES);
		if (!template) return showList();
		const fields = {};
		for (const [key, prompt, initial] of template.fields) {
			const value = await ask(prompt, initial);
			if (value === undefined) return showList();
			fields[key] = value;
		}
		const name = await ask("Name", template.label.replace(/^.*?: /, ""));
		if (!name) return showList();
		await save([...projectConfigs(), template.build(name, fields)]);
		vscode.window.setStatusBarMessage(`Added debug configuration "${name}"`, 2000);
		await showList(name);
	};

	const remove = async () => {
		const item = qp?.activeItems[0];
		if (!item || step) return;
		const configs = projectConfigs();
		if (!configs.some((c) => c.name === item.name)) {
			vscode.window.setStatusBarMessage(`"${item.name}" isn't in this project's launch.json`, 3000);
			return;
		}
		const answer = await ask(`Delete "${item.name}"? y/n`);
		if (answer?.toLowerCase() === "y") {
			await save(configs.filter((c) => c.name !== item.name));
			vscode.window.setStatusBarMessage(`Deleted debug configuration "${item.name}"`, 2000);
			await showList();
		} else {
			await showList(item.name);
		}
	};

	const edit = async () => {
		const item = qp?.activeItems[0];
		if (!item || step || !folder()) return;
		qp.hide();
		const uri = vscode.Uri.joinPath(folder().uri, ".vscode", "launch.json");
		try {
			const doc = await vscode.workspace.openTextDocument(uri);
			const escaped = JSON.stringify(item.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const match = new RegExp(`"name"\\s*:\\s*${escaped}`).exec(doc.getText());
			const pos = match ? doc.positionAt(match.index) : new vscode.Position(0, 0);
			await vscode.window.showTextDocument(doc, { selection: new vscode.Range(pos, pos) });
		} catch {
			vscode.window.showErrorMessage("Debug Configs: this configuration isn't in .vscode/launch.json");
		}
	};

	const show = async () => {
		if (qp) return;
		qp = vscode.window.createQuickPick();
		qp.matchOnDescription = true;
		qp.matchOnDetail = true;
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

	context.subscriptions.push(
		vscode.commands.registerCommand("debugConfigs.show", show),
		vscode.commands.registerCommand("debugConfigs.navigate", () => setMode(true)),
		vscode.commands.registerCommand("debugConfigs.search", () => setMode(false)),
		vscode.commands.registerCommand("debugConfigs.add", add),
		vscode.commands.registerCommand("debugConfigs.edit", edit),
		vscode.commands.registerCommand("debugConfigs.delete", remove),
		vscode.commands.registerCommand("debugConfigs.cancel", () => endStep(undefined))
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
